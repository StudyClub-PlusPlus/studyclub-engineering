package com.studyclub.api.webnotification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;

import com.studyclub.api.discord.DiscordAttendanceRequest;
import com.studyclub.api.discord.DiscordAttendanceService;
import com.studyclub.api.meeting.StudyMeetingRequests;
import com.studyclub.api.meeting.StudyMeetingService;
import com.studyclub.api.study.StudyService;
import com.studyclub.api.study.StudyUpdateRequest;
import com.studyclub.common.error.BusinessException;
import com.studyclub.domain.discord.StudyDiscordLink;
import com.studyclub.domain.discord.StudyDiscordLinkRepository;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyCategory;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyKind;
import com.studyclub.domain.study.StudyMeeting;
import com.studyclub.domain.study.StudyMeetingRepository;
import com.studyclub.domain.study.StudyProgram;
import com.studyclub.domain.study.StudyProgramRepository;
import com.studyclub.domain.study.StudyRepository;
import com.studyclub.domain.study.StudyStatus;
import com.studyclub.domain.webnotification.StoredPayload;
import com.studyclub.domain.webnotification.WebNotificationDispatch;
import com.studyclub.domain.webnotification.WebNotificationDispatchRepository;
import com.studyclub.domain.webnotification.WebNotificationReadAllRepository;
import com.studyclub.domain.webnotification.WebNotificationRepository;
import com.studyclub.domain.webnotification.WebNotificationType;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 실제 회차 서비스 호출 → 발생 건 (specs/web-notification 「N08 ~ N12」, A10 ~ A17). 이벤트를 직접 던지지 않고 서비스를 불러 결과로
 * 본다.
 */
@SpringBootTest(
        properties = {
            "spring.datasource.url=jdbc:h2:mem:web-notification-meeting-wiring;MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000",
            "web-notification.enabled=true",
            "web-notification.poller.enabled=false",
            "web-notification.reconcile.enabled=false"
        })
class MeetingServiceWiringIntegrationTest {
    private static final Long ACTOR = 9_001L;

    private static final Long CAPTAIN = 7801L;
    private static final Long A = 7802L;
    private static final Long B = 7803L;
    private static final Long LEFT = 7804L;
    private static final Long C = 7805L;

    @Autowired StudyMeetingService service;
    @Autowired StudyService studyService;
    @Autowired DiscordAttendanceService discord;
    @Autowired StudyDiscordLinkRepository discordLinks;
    @Autowired TransactionTemplate transactions;
    @Autowired WebNotificationDeliveryService delivery;
    @Autowired StudyMeetingRepository meetings;
    @Autowired StudyProgramRepository programs;
    @Autowired StudyRepository studies;
    @Autowired StudyGroupRepository groups;
    @Autowired StudyParticipantRepository participants;
    @Autowired WebNotificationDispatchRepository dispatches;
    @Autowired WebNotificationRepository notifications;
    @Autowired WebNotificationReadAllRepository readAlls;
    @Autowired JdbcTemplate jdbc;

    @MockitoBean WebNotificationDispatchNudger nudger;

    private Study study;
    private StudyGroup group;
    private StudyParticipant pa;
    private StudyParticipant pb;

    @BeforeEach
    void setUp() {
        readAlls.deleteAll();
        notifications.deleteAll();
        dispatches.deleteAll();
        jdbc.update("DELETE FROM STUDY_ATTENDANCE");
        meetings.deleteAll();
        for (Long id : List.of(CAPTAIN, A, B, LEFT, C)) {
            if (jdbc.queryForObject("SELECT COUNT(*) FROM ACCOUNT WHERE ID = ?", Integer.class, id)
                    == 0) {
                Timestamp ts = Timestamp.from(Instant.now());
                jdbc.update(
                        "INSERT INTO ACCOUNT (ID, EMAIL, NICKNAME, SYSTEM_ROLE, TIME_ZONE,"
                                + " ONBOARDING_COMPLETED_AT, CREATED_AT, UPDATED_AT)"
                                + " VALUES (?, ?, ?, 'MEMBER', 'Asia/Seoul', ?, ?, ?)",
                        id,
                        "m" + id + "@wn-meeting.com",
                        "닉" + id,
                        ts,
                        ts,
                        ts);
            }
        }
        StudyProgram program =
                programs.save(
                        StudyProgram.builder().title("회차 연결").studyKind(StudyKind.STUDY).build());
        study =
                studies.save(
                        Study.builder()
                                .programId(program.getId())
                                .title("회차 스터디")
                                .oneLineSummary("테스트용")
                                .category(StudyCategory.ALGORITHM)
                                .description("설명")
                                .status(StudyStatus.ONGOING)
                                .startAt(Instant.now().minus(7, ChronoUnit.DAYS))
                                .createdBy(CAPTAIN)
                                .ownerCaptainId(CAPTAIN)
                                .build());
        group = groups.save(new StudyGroup(study.getId(), "수요일반", null, null, 10));
        pa = participant(A, ParticipantStatus.ACTIVE);
        pb = participant(B, ParticipantStatus.ACTIVE);
        participant(LEFT, ParticipantStatus.WITHDRAWN);
    }

    @Test
    @DisplayName("A10 회차 3개를 한 번에 등록하면 지금 ACTIVE 명부에 한 건(count 3)이 가고 나간 사람은 받지 않는다")
    void createSeveralMeetingsNotifiesOnce() {
        service.adminCreate(study.getId(), group.getId(), create(days(3), days(4), days(5)), ACTOR);

        WebNotificationDispatch dispatch = only(WebNotificationType.MEETINGS_ADDED);
        assertThat(recipients(dispatch)).containsExactlyInAnyOrder(A, B);
        assertThat(dispatch.getPayload().toString()).contains("count=3");
    }

    @Test
    @DisplayName("A11 같은 날짜로 다시 등록하면 409 로 막히고 알림도 늘지 않으며, 다른 날짜면 새 알림이다")
    void duplicateDayCreatesNothingNewButOtherDayDoes() {
        service.adminCreate(study.getId(), group.getId(), create(days(3)), ACTOR);
        assertThat(addedCount()).isEqualTo(1);

        assertThatThrownBy(
                        () ->
                                service.adminCreate(
                                        study.getId(), group.getId(), create(days(3)), ACTOR))
                .isInstanceOf(BusinessException.class);
        assertThat(addedCount()).isEqualTo(1);

        service.adminCreate(study.getId(), group.getId(), create(days(6)), ACTOR);
        assertThat(addedCount()).isEqualTo(2);
    }

    @Test
    @DisplayName("A10 과거 시각 등 검증에 실패한 등록은 회차도 알림도 남기지 않는다")
    void invalidCreateLeavesNothing() {
        assertThatThrownBy(
                        () ->
                                service.adminCreate(
                                        study.getId(),
                                        group.getId(),
                                        create(Instant.now().minus(1, ChronoUnit.DAYS)),
                                        ACTOR))
                .isInstanceOf(BusinessException.class);

        assertThat(dispatches.count()).isZero();
        assertThat(meetings.count()).isZero();
    }

    @Test
    @DisplayName("A13 예정 시각이 바뀌어야 일시 변경 알림이 가고, 제목만 바꾸거나 같은 시각이면 없다")
    void onlyRealRescheduleNotifies() {
        Instant at = days(3);
        service.adminCreate(study.getId(), group.getId(), create(at), ACTOR);
        dispatches.deleteAll();
        Long meetingId = meetings.findAll().get(0).getId();

        service.adminUpdate(study.getId(), group.getId(), meetingId, update(at, "제목만 변경"), ACTOR);
        service.adminUpdate(study.getId(), group.getId(), meetingId, update(at, null), ACTOR);
        assertThat(dispatches.count()).isZero();

        service.adminUpdate(study.getId(), group.getId(), meetingId, update(days(4), null), ACTOR);
        WebNotificationDispatch dispatch = only(WebNotificationType.MEETINGS_RESCHEDULED);
        assertThat(recipients(dispatch)).containsExactlyInAnyOrder(A, B);
    }

    @Test
    @DisplayName("A15 회차를 지우면 삭제 직전 명부에 한 건 가고, 이미 지워진 뒤에는 읽을 수 없는 회차 번호를 이벤트가 들고 있다")
    void deleteNotifiesPreDeletionRoster() {
        service.adminCreate(study.getId(), group.getId(), create(days(3), days(4)), ACTOR);
        dispatches.deleteAll();
        List<Long> ids = meetings.findAll().stream().map(StudyMeeting::getId).toList();

        service.adminDeleteAll(study.getId(), group.getId(), ids, ACTOR);

        WebNotificationDispatch dispatch = only(WebNotificationType.MEETINGS_CANCELLED);
        assertThat(recipients(dispatch)).containsExactlyInAnyOrder(A, B);
        assertThat(dispatch.getPayload().toString()).contains("meetingNumber");
        assertThat(meetings.count()).isZero();
    }

    @Test
    @DisplayName("A16 발표자를 바꾸면 추가된 사람에게 N11, 빠진 사람에게 N12 가 가고 그대로인 사람은 받지 않는다")
    void presenterChangeNotifiesAddedAndRemoved() {
        service.adminCreate(study.getId(), group.getId(), create(days(3)), ACTOR);
        dispatches.deleteAll();
        Long meetingId = meetings.findAll().get(0).getId();
        Instant at = meetings.findById(meetingId).orElseThrow().getScheduledAt();

        StudyMeetingRequests.Update first = update(at, null);
        first.setPresenter1ParticipantId(pa.getId());
        service.adminUpdate(study.getId(), group.getId(), meetingId, first, ACTOR);
        assertThat(recipients(only(WebNotificationType.PRESENTER_ASSIGNED))).containsExactly(A);

        dispatches.deleteAll();
        StudyMeetingRequests.Update second = update(at, null);
        second.setPresenter1ParticipantId(pb.getId());
        service.adminUpdate(study.getId(), group.getId(), meetingId, second, ACTOR);
        assertThat(recipients(only(WebNotificationType.PRESENTER_ASSIGNED))).containsExactly(B);
        assertThat(recipients(only(WebNotificationType.PRESENTER_UNASSIGNED))).containsExactly(A);
    }

    @Test
    @DisplayName("A17 운영자 본인이 발표자가 되면 인자로 받은 행위자라서 알림이 없다 — SecurityContext 없이도 (리뷰 #608 R08)")
    void actorIsExcludedWithoutSecurityContext() {
        service.adminCreate(study.getId(), group.getId(), create(days(3)), ACTOR);
        dispatches.deleteAll();
        Long meetingId = meetings.findAll().get(0).getId();
        Instant at = meetings.findById(meetingId).orElseThrow().getScheduledAt();

        StudyMeetingRequests.Update request = update(at, null);
        request.setPresenter1ParticipantId(pa.getId());
        // 행위자가 발표자 A 본인이다
        service.adminUpdate(study.getId(), group.getId(), meetingId, request, A);

        assertThat(dispatches.count()).isZero();
    }

    @Test
    @DisplayName("사이트 진입점(create·update·deleteAll)도 백오피스와 같은 알림을 낸다 (리뷰 #608 R23)")
    void siteEntryPointsNotifyLikeAdmin() {
        service.create(
                CAPTAIN,
                study.getId(),
                new StudyMeetingRequests.Create(group.getId(), List.of(days(3), days(4)), null));
        assertThat(recipients(only(WebNotificationType.MEETINGS_ADDED)))
                .containsExactlyInAnyOrder(A, B);
        Long meetingId = meetings.findAll().get(0).getId();

        dispatches.deleteAll();
        service.update(CAPTAIN, study.getId(), meetingId, update(days(7), "옮김"));
        assertThat(recipients(only(WebNotificationType.MEETINGS_RESCHEDULED)))
                .containsExactlyInAnyOrder(A, B);

        dispatches.deleteAll();
        service.deleteAll(
                CAPTAIN,
                study.getId(),
                group.getId(),
                new java.util.ArrayList<>(List.of(meetingId)));
        assertThat(recipients(only(WebNotificationType.MEETINGS_CANCELLED)))
                .containsExactlyInAnyOrder(A, B);
        assertThat(meetings.count()).isEqualTo(1);
    }

    @Test
    @DisplayName("미공개 킥오프 등록·수정은 공개 후 소급하지 않고, 공개 후 실제 일시가 바뀌어야 알린다")
    void draftKickoffAndNoOpAreSilent() {
        prepareKickoff(StudyStatus.DRAFT);
        Instant at = days(3);
        updateKickoff(days(2));
        updateKickoff(at);
        jdbc.update("UPDATE STUDY SET STATUS = 'OPEN' WHERE ID = ?", study.getId());
        updateKickoff(at.plusMillis(700));

        assertThat(dispatches.count()).isZero();
        updateKickoff(days(4));
        assertThat(recipients(only(WebNotificationType.MEETINGS_RESCHEDULED)))
                .containsExactlyInAnyOrder(A, B);
        assertThat(dispatches.count()).isOne();
    }

    @Test
    @DisplayName("공통 킥오프는 반을 옮겨도 받고, 중단자는 빠지며 신규 참여자는 다음 변경부터 받는다")
    void kickoffUsesActiveStudyRosterAtSaveAndDelivery() {
        prepareKickoff(StudyStatus.OPEN);
        StudyGroup next = groups.save(new StudyGroup(study.getId(), "목요일반", null, null, 10));
        pb.changeGroup(next.getId());
        participants.save(pb);

        updateKickoff(days(2));
        WebNotificationDispatch added = only(WebNotificationType.MEETINGS_ADDED);
        assertThat(added.getSourceKey()).endsWith(":study:" + study.getId());
        assertThat(StoredPayload.subjectOf(added.getPayload()))
                .containsEntry("studyGroupId", null)
                .containsEntry("groupName", null);
        assertThat(added.getPayload().get("meetings").toString()).contains("KICKOFF");
        assertThat(recipients(added)).containsExactlyInAnyOrder(A, B);

        pa.changeGroup(next.getId());
        participants.save(pa);
        pb.markWithdrawn(Instant.now());
        participants.save(pb);
        StudyParticipant pc = participant(C, ParticipantStatus.ACTIVE);
        delivery.deliver(added.getId());
        delivery.deliver(added.getId());
        assertThat(notifications.findAll()).extracting(n -> n.getAccountId()).containsExactly(A);

        updateKickoff(days(3));
        WebNotificationDispatch moved = only(WebNotificationType.MEETINGS_RESCHEDULED);
        assertThat(recipients(moved)).containsExactlyInAnyOrder(A, C);
        pc.changeGroup(next.getId());
        participants.save(pc);
        delivery.deliver(moved.getId());
        assertThat(notifications.findAll())
                .filteredOn(n -> n.getType() == WebNotificationType.MEETINGS_RESCHEDULED)
                .extracting(n -> n.getAccountId())
                .containsExactlyInAnyOrder(A, C);

        pa.changeGroup(group.getId());
        participants.save(pa);
        service.adminCreate(study.getId(), group.getId(), create(days(9)), ACTOR);
        assertThat(dispatches.findAll())
                .filteredOn(d -> d.getType() == WebNotificationType.MEETINGS_ADDED)
                .filteredOn(d -> !d.getId().equals(added.getId()))
                .singleElement()
                .satisfies(d -> assertThat(recipients(d)).containsExactly(A));
    }

    @Test
    @DisplayName("지난 킥오프를 보정하거나 미래로 옮겨도 등록·변경 알림을 만들지 않는다")
    void pastKickoffDoesNotNotify() {
        prepareKickoff(StudyStatus.OPEN);
        updateKickoff(days(-2));
        updateKickoff(days(-1));
        updateKickoff(days(2));
        assertThat(dispatches.count()).isZero();
    }

    @Test
    @DisplayName("운영을 종료한 스터디에서는 미래 킥오프를 저장·수정해도 알리지 않는다")
    void closedKickoffDoesNotNotify() {
        prepareKickoff(StudyStatus.CLOSED);
        updateKickoff(days(2));
        updateKickoff(days(3));
        assertThat(dispatches.count()).isZero();
    }

    @Test
    @DisplayName("예정 시각이 남아 있어도 실제 시작한 킥오프는 일시 변경을 알리지 않는다")
    void alreadyStartedKickoffDoesNotNotify() {
        prepareKickoff(StudyStatus.OPEN);
        updateKickoff(days(2));
        StudyMeeting kickoff = meetings.findAll().getFirst();
        kickoff.start(Instant.now());
        meetings.save(kickoff);
        dispatches.deleteAll();

        updateKickoff(days(3));

        assertThat(dispatches.count()).isZero();
    }

    @Test
    @DisplayName("디스코드 출석이 킥오프를 여는 동안 일시를 고쳐도 실제 시작 시각을 보존하고 변경 알림을 보내지 않는다")
    void kickoffEditWaitsForDiscordAttendance() throws Exception {
        prepareKickoff(StudyStatus.OPEN);
        updateKickoff(Instant.now().plusSeconds(300));
        dispatches.deleteAll();
        String caller = "123456789012345678";
        StudyDiscordLink link =
                discordLinks.save(
                        new StudyDiscordLink(
                                study.getProgramId(), "223456789012345678", "323456789012345678"));
        jdbc.update("UPDATE ACCOUNT SET DISCORD_ID = ? WHERE ID = ?", caller, A);
        jdbc.update(
                "UPDATE STUDY_PARTICIPANT SET PARTICIPANT_ROLE = 'LEADER' WHERE ID = ?",
                pa.getId());
        Instant moved = days(2);

        try (var executor = Executors.newSingleThreadExecutor()) {
            Future<?> edit =
                    transactions.execute(
                            status -> {
                                discord.mark(
                                        link.getDiscordStudyId(),
                                        new DiscordAttendanceRequest(caller, List.of(caller)));
                                Future<?> pending = executor.submit(() -> updateKickoff(moved));
                                // 출석을 커밋하기 전 수정 요청이 이 트랜잭션의 행 잠금을 기다리는지 확인한다.
                                await().pollInSameThread()
                                        .atMost(5, TimeUnit.SECONDS)
                                        .until(this::hasBlockedEditor);
                                return pending;
                            });
            edit.get(10, TimeUnit.SECONDS);
        } finally {
            discordLinks.delete(link);
            jdbc.update("UPDATE ACCOUNT SET DISCORD_ID = NULL WHERE ID = ?", A);
        }

        StudyMeeting kickoff = meetings.findAll().getFirst();
        assertThat(kickoff.getScheduledAt()).isEqualTo(moved);
        assertThat(kickoff.getStartAt()).isNotNull();
        assertThat(dispatches.count()).isZero();
    }

    private boolean hasBlockedEditor() {
        return jdbc.queryForObject(
                        "SELECT COUNT(*) FROM INFORMATION_SCHEMA.SESSIONS WHERE BLOCKER_ID ="
                                + " SESSION_ID()",
                        Integer.class)
                > 0;
    }

    private void prepareKickoff(StudyStatus status) {
        jdbc.update(
                "UPDATE STUDY SET START_AT = ?, STATUS = ? WHERE ID = ?",
                Timestamp.from(days(8)),
                status.name(),
                study.getId());
        groups.save(StudyGroup.createKickoff(study.getId()));
    }

    private void updateKickoff(Instant at) {
        StudyUpdateRequest request = new StudyUpdateRequest();
        request.setKickoffAt(at);
        studyService.updateFromBackOffice(ACTOR, study.getId(), request, "Asia/Seoul");
    }

    @Test
    @DisplayName("A17 크루 본인이 발표를 신청·취소하면 알림이 없다")
    void selfSignUpCreatesNothing() {
        service.adminCreate(study.getId(), group.getId(), create(days(3)), ACTOR);
        dispatches.deleteAll();
        Long meetingId = meetings.findAll().get(0).getId();

        service.signUpPresenter(A, study.getId(), meetingId, 1);
        service.cancelPresenter(A, study.getId(), meetingId, 1);

        assertThat(dispatches.count()).isZero();
    }

    // ── 도우미 ───────────────────────────────────────────────────────────────

    private Instant days(int n) {
        return Instant.now().plus(n, ChronoUnit.DAYS).truncatedTo(ChronoUnit.MINUTES);
    }

    private StudyMeetingRequests.AdminCreate create(Instant... at) {
        return new StudyMeetingRequests.AdminCreate(List.of(at), null);
    }

    private StudyMeetingRequests.Update update(Instant at, String title) {
        StudyMeetingRequests.Update request = new StudyMeetingRequests.Update();
        request.setScheduledAt(at);
        request.setTitle(title);
        return request;
    }

    /** 회차 추가 안내만 센다 — 회차마다 N14 회고 예약이 함께 생기므로 전체 건수로는 비교할 수 없다. */
    private long addedCount() {
        return dispatches.findAll().stream()
                .filter(d -> d.getType() == WebNotificationType.MEETINGS_ADDED)
                .count();
    }

    private WebNotificationDispatch only(WebNotificationType type) {
        List<WebNotificationDispatch> list =
                dispatches.findAll().stream().filter(d -> d.getType() == type).toList();
        assertThat(list).as("%s 발생 건", type).hasSize(1);
        return list.get(0);
    }

    private List<Long> recipients(WebNotificationDispatch dispatch) {
        return jdbc.queryForList(
                "SELECT ACCOUNT_ID FROM WEB_NOTIFICATION_DISPATCH_RECIPIENT WHERE DISPATCH_ID = ?",
                Long.class,
                dispatch.getId());
    }

    private StudyParticipant participant(Long accountId, ParticipantStatus status) {
        return participants.save(
                StudyParticipant.builder()
                        .accountId(accountId)
                        .studyGroupId(group.getId())
                        .studyId(study.getId())
                        .status(status)
                        .participantRole(ParticipantRole.MEMBER)
                        .joinedAt(Instant.now().minus(30, ChronoUnit.DAYS))
                        .build());
    }
}
