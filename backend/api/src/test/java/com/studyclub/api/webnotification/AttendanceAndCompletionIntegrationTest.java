package com.studyclub.api.webnotification;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.api.attendance.AttendanceUpsertRequest;
import com.studyclub.api.attendance.AttendanceUpsertRequest.AttendanceUpsertItem;
import com.studyclub.api.attendance.AttendanceUpsertService;
import com.studyclub.api.participant.StudyParticipantCompletionService;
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
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/** N13 출석 수정 · N06 스터디 완료 → 발생 건 (specs/web-notification A08 · A09 · A12 · A18 ~ A20). */
@SpringBootTest(
        properties = {
            "spring.datasource.url=jdbc:h2:mem:web-notification-att;MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000",
            "web-notification.enabled=true",
            "web-notification.poller.enabled=false",
            "web-notification.reconcile.enabled=false"
        })
class AttendanceAndCompletionIntegrationTest {

    private static final Long CAPTAIN = 8001L;
    private static final Long A = 8002L;
    private static final Long B = 8003L;

    @Autowired AttendanceUpsertService attendance;
    @Autowired StudyParticipantCompletionService completion;
    @Autowired StudyMeetingRepository meetings;
    @Autowired StudyProgramRepository programs;
    @Autowired StudyRepository studies;
    @Autowired StudyGroupRepository groups;
    @Autowired StudyParticipantRepository participants;
    @Autowired WebNotificationDispatchRepository dispatches;
    @Autowired WebNotificationRepository notifications;
    @Autowired WebNotificationDeliveryService delivery;
    @Autowired WebNotificationReadAllRepository readAlls;
    @Autowired JdbcTemplate jdbc;

    @MockitoBean WebNotificationDispatchNudger nudger;

    private Study study;
    private StudyGroup group;
    private StudyParticipant pa;
    private StudyParticipant pb;
    private StudyMeeting m1;
    private StudyMeeting m2;

    @BeforeEach
    void setUp() {
        readAlls.deleteAll();
        notifications.deleteAll();
        dispatches.deleteAll();
        jdbc.update("DELETE FROM STUDY_ATTENDANCE");
        meetings.deleteAll();
        for (Long id : List.of(CAPTAIN, A, B)) {
            if (jdbc.queryForObject("SELECT COUNT(*) FROM ACCOUNT WHERE ID = ?", Integer.class, id)
                    == 0) {
                Timestamp ts = Timestamp.from(Instant.now());
                jdbc.update(
                        "INSERT INTO ACCOUNT (ID, EMAIL, NICKNAME, SYSTEM_ROLE, TIME_ZONE,"
                                + " ONBOARDING_COMPLETED_AT, CREATED_AT, UPDATED_AT)"
                                + " VALUES (?, ?, ?, 'MEMBER', 'Asia/Seoul', ?, ?, ?)",
                        id,
                        "m" + id + "@wn-att.com",
                        "닉" + id,
                        ts,
                        ts,
                        ts);
            }
        }
        StudyProgram program =
                programs.save(
                        StudyProgram.builder().title("출석 연결").studyKind(StudyKind.STUDY).build());
        study =
                studies.save(
                        Study.builder()
                                .programId(program.getId())
                                .title("출석 스터디")
                                .oneLineSummary("테스트용")
                                .category(StudyCategory.ALGORITHM)
                                .description("설명")
                                .status(StudyStatus.ONGOING)
                                .startAt(Instant.now().minus(30, ChronoUnit.DAYS))
                                .endAt(Instant.now().minus(1, ChronoUnit.DAYS))
                                .createdBy(CAPTAIN)
                                .ownerCaptainId(CAPTAIN)
                                .build());
        group = groups.save(new StudyGroup(study.getId(), "출석반", null, null, 10));
        pa = participant(A);
        pb = participant(B);
        m1 = meetings.save(StudyMeeting.schedule(group.getId(), ago(14), null));
        m2 = meetings.save(StudyMeeting.schedule(group.getId(), ago(7), null));
    }

    @Test
    @DisplayName("A18 출석이 실제로 바뀐 칸만 회차마다 1건, 바뀐 본인에게 새 값 · 이전 값과 함께 간다")
    void changedCellsNotifyPerMeeting() {
        save(item(m1, pa, "PRESENT"), item(m1, pb, "ABSENT"), item(m2, pa, "LATE"));

        List<WebNotificationDispatch> list = ofType(WebNotificationType.ATTENDANCE_CHANGED);
        assertThat(list).hasSize(2); // 회차 2개 → 2건
        long m1Recipients =
                list.stream()
                        .filter(d -> d.getSourceKey().endsWith(":meeting:" + m1.getId()))
                        .mapToLong(d -> recipients(d).size())
                        .sum();
        assertThat(m1Recipients).isEqualTo(2);
    }

    @Test
    @DisplayName("A12 킥오프와 정규 회차를 함께 저장하면 본인 소속 반으로 두 회차를 구분해 알린다")
    void kickoffAttendanceUsesMemberGroup() {
        StudyGroup kickoff = groups.save(StudyGroup.createKickoff(study.getId()));
        StudyMeeting opening = meetings.save(StudyMeeting.schedule(kickoff.getId(), ago(21), null));

        save(item(opening, pa, "PRESENT"), item(m1, pb, "LATE"));

        List<WebNotificationDispatch> changes = ofType(WebNotificationType.ATTENDANCE_CHANGED);
        assertThat(changes).hasSize(2);
        for (WebNotificationDispatch change : changes) {
            Map<String, Object> subject = StoredPayload.subjectOf(change.getPayload());
            assertThat(StoredPayload.studyGroupIdOf(subject)).isEqualTo(group.getId());
            assertThat(subject).containsEntry("groupName", group.getName());
            Long meetingId = StoredPayload.meetingIdOf(change.getPayload());
            assertThat(meetingId).isIn(opening.getId(), m1.getId());
            boolean isKickoff = opening.getId().equals(meetingId);
            Map<?, ?> meeting = (Map<?, ?>) change.getPayload().get("meeting");
            assertThat(meeting.get("meetingKind")).isEqualTo(isKickoff ? "KICKOFF" : "REGULAR");
            assertThat(meeting.get("meetingNumber")).isEqualTo(isKickoff ? 0 : 1);
            assertThat(recipients(change)).containsExactly(isKickoff ? A : B);
        }
    }

    @Test
    @DisplayName("A57 클럽 일별 인증과 정정은 저장되지만 출결 알림은 만들지 않는다")
    void clubAttendanceDoesNotNotify() {
        jdbc.update(
                "UPDATE STUDY_PROGRAM SET STUDY_KIND = 'CLUB' WHERE ID = ?", study.getProgramId());

        save(item(m1, pa, "PRESENT"), item(m2, pb, "LATE"));
        save(item(m1, pa, "EXCUSED"));

        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM STUDY_ATTENDANCE", Integer.class))
                .isEqualTo(2);
        assertThat(ofType(WebNotificationType.ATTENDANCE_CHANGED)).isEmpty();
    }

    @Test
    @DisplayName("A19 같은 값으로 다시 저장하거나 미체크로 되돌리면 알림이 없다")
    void sameValueAndClearCreateNothing() {
        save(item(m1, pa, "PRESENT"));
        dispatches.deleteAll();

        save(item(m1, pa, "PRESENT")); // 같은 값
        save(item(m1, pa, null)); // 기록 해제

        assertThat(ofType(WebNotificationType.ATTENDANCE_CHANGED)).isEmpty();
    }

    @Test
    @DisplayName("A20 값을 바꾸면 이전 값이 서버의 직전 값으로 실린다")
    void previousStatusIsServerValue() {
        save(item(m1, pa, "PRESENT"));
        dispatches.deleteAll();

        save(item(m1, pa, "ABSENT"));

        WebNotificationDispatch dispatch = ofType(WebNotificationType.ATTENDANCE_CHANGED).get(0);
        assertThat(recipients(dispatch)).containsExactly(A);
        String facts =
                jdbc.queryForObject(
                        "SELECT PAYLOAD FROM WEB_NOTIFICATION_DISPATCH_RECIPIENT"
                                + " WHERE DISPATCH_ID = ?",
                        String.class,
                        dispatch.getId());
        assertThat(facts).contains("ABSENT").contains("PRESENT");
    }

    @Test
    @DisplayName("A08 스터디가 끝나 완료로 넘어가면 완료된 사람마다 1건, 다시 돌려도 늘지 않는다")
    void completionNotifiesOncePerParticipant() {
        assertThat(completion.complete(study.getId(), Instant.now())).isEqualTo(2);

        List<WebNotificationDispatch> list = ofType(WebNotificationType.STUDY_COMPLETED);
        assertThat(list).hasSize(2);

        dispatches.deleteAll();
        assertThat(completion.complete(study.getId(), Instant.now())).isZero();
        assertThat(ofType(WebNotificationType.STUDY_COMPLETED)).isEmpty();
    }

    @Test
    @DisplayName("A44 클럽 완주는 제목 대신 저장된 기수 연월을 고정한다")
    void completionKeepsCohortMonth() {
        jdbc.update(
                "UPDATE STUDY_PROGRAM SET STUDY_KIND = 'CLUB' WHERE ID = ?", study.getProgramId());
        jdbc.update("UPDATE STUDY SET COHORT_MONTH = '2026-08-01' WHERE ID = ?", study.getId());
        assertThat(completion.complete(study.getId(), Instant.now())).isEqualTo(2);
        assertThat(ofType(WebNotificationType.STUDY_COMPLETED))
                .hasSize(2)
                .allSatisfy(
                        dispatch -> {
                            assertThat(dispatch.getPayload())
                                    .containsEntry("cohortMonth", "2026-08")
                                    .doesNotContainKey("cohortName");
                            assertThat(
                                            StoredPayload.subjectOf(dispatch.getPayload())
                                                    .get("groupName"))
                                    .isNull();
                        });
    }

    @ParameterizedTest
    @ValueSource(strings = {"MEMBER", "ADMIN"})
    @DisplayName("A58 출결 정정과 참여 중단을 함께 저장하면 관리 권한과 무관하게 계속 참여하는 사람만 알림을 받는다")
    void attendanceCorrectionWithWithdrawalNotifiesOnlyActiveParticipant(String role) {
        jdbc.update("UPDATE STUDY SET END_AT = NULL WHERE ID = ?", study.getId());
        jdbc.update("UPDATE ACCOUNT SET SYSTEM_ROLE = 'ADMIN' WHERE ID = ?", CAPTAIN);
        jdbc.update("UPDATE ACCOUNT SET SYSTEM_ROLE = ? WHERE ID = ?", role, A);
        try {
            save(item(m1, pa, "ABSENT"), item(m1, pb, "ABSENT"));
            dispatches.deleteAll();

            attendance.saveFromBackOffice(
                    CAPTAIN,
                    study.getId(),
                    new AttendanceUpsertRequest(
                            group.getId(),
                            List.of(item(m1, pa, "PRESENT"), item(m1, pb, "LATE")),
                            List.of(pa.getId()),
                            List.of()));

            assertThat(participants.findById(pa.getId()).orElseThrow().getStatus())
                    .isEqualTo(ParticipantStatus.WITHDRAWN);
            assertThat(
                            jdbc.queryForObject(
                                    "SELECT STATUS FROM STUDY_ATTENDANCE WHERE STUDY_MEETING_ID = ? AND ACCOUNT_ID = ?",
                                    String.class,
                                    m1.getId(),
                                    A))
                    .isEqualTo("PRESENT");
            ofType(WebNotificationType.ATTENDANCE_CHANGED)
                    .forEach(dispatch -> delivery.deliver(dispatch.getId()));
            assertThat(notifications.findAll())
                    .extracting(n -> n.getAccountId())
                    .containsExactly(B);
        } finally {
            jdbc.update("UPDATE ACCOUNT SET SYSTEM_ROLE = 'MEMBER' WHERE ID IN (?, ?)", CAPTAIN, A);
        }
    }

    @Test
    @DisplayName("A58 출결 전달 전에 참여를 중단하면 캡틴도 제외하고 완주한 참여자는 받는다")
    void attendanceRechecksParticipationAtDelivery() {
        save(item(m1, pa, "PRESENT"), item(m1, pb, "LATE"));
        pa.markWithdrawn(Instant.now());
        participants.save(pa);
        jdbc.update("UPDATE ACCOUNT SET SYSTEM_ROLE = 'ADMIN' WHERE ID = ?", A);
        try {
            completion.complete(study.getId(), Instant.now());
            ofType(WebNotificationType.ATTENDANCE_CHANGED)
                    .forEach(dispatch -> delivery.deliver(dispatch.getId()));
            assertThat(notifications.findAll())
                    .extracting(n -> n.getAccountId())
                    .containsExactly(B);
        } finally {
            jdbc.update("UPDATE ACCOUNT SET SYSTEM_ROLE = 'MEMBER' WHERE ID = ?", A);
        }
    }

    @Test
    @DisplayName("A09 참여를 중단한 사람은 완료 알림을 받지 않는다")
    void withdrawnGetsNoCompletion() {
        pb.markWithdrawn(Instant.now());
        participants.save(pb);

        assertThat(completion.complete(study.getId(), Instant.now())).isEqualTo(1);

        List<Long> accounts =
                ofType(WebNotificationType.STUDY_COMPLETED).stream()
                        .flatMap(d -> recipients(d).stream())
                        .toList();
        assertThat(accounts).containsExactly(A);
    }

    // ── 도우미 ───────────────────────────────────────────────────────────────

    private void save(AttendanceUpsertItem... items) {
        attendance.upsert(
                study.getId(),
                group.getId(),
                new AttendanceUpsertRequest(group.getId(), List.of(items)));
    }

    private AttendanceUpsertItem item(StudyMeeting meeting, StudyParticipant p, String status) {
        return new AttendanceUpsertItem(meeting.getId(), p.getId(), status);
    }

    private List<WebNotificationDispatch> ofType(WebNotificationType type) {
        return dispatches.findAll().stream().filter(d -> d.getType() == type).toList();
    }

    private List<Long> recipients(WebNotificationDispatch dispatch) {
        return jdbc.queryForList(
                "SELECT ACCOUNT_ID FROM WEB_NOTIFICATION_DISPATCH_RECIPIENT WHERE DISPATCH_ID = ?",
                Long.class,
                dispatch.getId());
    }

    private Instant ago(int days) {
        return Instant.now().minus(days, ChronoUnit.DAYS).truncatedTo(ChronoUnit.MINUTES);
    }

    private StudyParticipant participant(Long accountId) {
        return participants.save(
                StudyParticipant.builder()
                        .accountId(accountId)
                        .studyGroupId(group.getId())
                        .studyId(study.getId())
                        .status(ParticipantStatus.ACTIVE)
                        .participantRole(ParticipantRole.MEMBER)
                        .joinedAt(Instant.now().minus(40, ChronoUnit.DAYS))
                        .build());
    }
}
