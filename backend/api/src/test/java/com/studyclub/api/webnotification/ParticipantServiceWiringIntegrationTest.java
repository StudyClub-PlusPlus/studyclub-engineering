package com.studyclub.api.webnotification;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.studyclub.api.meeting.StudyMeetingRequests;
import com.studyclub.api.meeting.StudyMeetingService;
import com.studyclub.api.studygroup.AdminStudyGroupService;
import com.studyclub.api.studygroup.AdminStudyParticipantService;
import com.studyclub.api.studygroup.BulkUpdateParticipantRequest;
import com.studyclub.api.studygroup.StudyGroupUpdateRequest;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyCategory;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyKind;
import com.studyclub.domain.study.StudyMeetingRepository;
import com.studyclub.domain.study.StudyProgram;
import com.studyclub.domain.study.StudyProgramRepository;
import com.studyclub.domain.study.StudyRepository;
import com.studyclub.domain.study.StudyStatus;
import com.studyclub.domain.webnotification.WebNotificationDispatch;
import com.studyclub.domain.webnotification.WebNotificationDispatchRepository;
import com.studyclub.domain.webnotification.WebNotificationReadAllRepository;
import com.studyclub.domain.webnotification.WebNotificationRepository;
import com.studyclub.domain.webnotification.WebNotificationType;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/**
 * 일정 이벤트(반 이동 · 회차 추가/삭제 · 발표자 변경) → 발생 건 (specs/web-notification 「생성 규칙」 N04 · N08~N12). 받는 사람 규칙과
 * 행위자 제외를 본다.
 */
/**
 * 실제 명부·반 서비스 호출 → 발생 건 (specs/web-notification 「N04 · N05 · N09」, A05 ~ A07 · A14). 이벤트를 직접 던지지 않고
 * 서비스를 불러 결과로 본다.
 */
@SpringBootTest(
        properties = {
            "spring.datasource.url=jdbc:h2:mem:web-notification-participant-wiring;MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000",
            "web-notification.launched-at=2020-01-01T00:00:00Z",
            "web-notification.poller.enabled=false",
            "web-notification.reconcile.enabled=false"
        })
class ParticipantServiceWiringIntegrationTest {
    private static final Long ACTOR = 9_001L;

    private static final Long CAPTAIN = 7901L;
    private static final Long A = 7902L;
    private static final Long B = 7903L;

    @Autowired AdminStudyParticipantService participantService;
    @Autowired AdminStudyGroupService groupService;
    @Autowired StudyMeetingService meetingService;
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
    private StudyGroup wednesday;
    private StudyGroup thursday;
    private StudyParticipant pa;
    private StudyParticipant pb;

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
                        "q" + id + "@wn-participant.com",
                        "닉" + id,
                        ts,
                        ts,
                        ts);
            }
        }
        StudyProgram program =
                programs.save(
                        StudyProgram.builder().title("명부 연결").studyKind(StudyKind.STUDY).build());
        study =
                studies.save(
                        Study.builder()
                                .programId(program.getId())
                                .title("명부 스터디")
                                .oneLineSummary("테스트용")
                                .category(StudyCategory.ALGORITHM)
                                .description("설명")
                                .status(StudyStatus.ONGOING)
                                .startAt(Instant.now().minus(7, ChronoUnit.DAYS))
                                .createdBy(CAPTAIN)
                                .ownerCaptainId(CAPTAIN)
                                .build());
        wednesday = groups.save(new StudyGroup(study.getId(), "수요일반", null, null, 10));
        thursday = groups.save(new StudyGroup(study.getId(), "목요일반", null, null, 10));
        pa = participant(A);
        pb = participant(B);
    }

    @Test
    @DisplayName("A05 반을 옮기면 본인에게 이전 반 이름과 함께 한 건 가고, 같은 요청을 다시 보내면 알림이 없다")
    void moveNotifiesOnceAndResaveNothing() {
        participantService.bulkUpdate(study.getId(), move(pa, null, thursday.getId()), CAPTAIN);

        WebNotificationDispatch dispatch = only(WebNotificationType.STUDY_GROUP_CHANGED);
        assertThat(recipients(dispatch)).containsExactly(A);
        assertThat(dispatch.getPayload().toString()).contains("수요일반");

        participantService.bulkUpdate(study.getId(), move(pa, null, thursday.getId()), CAPTAIN);
        assertThat(ofType(WebNotificationType.STUDY_GROUP_CHANGED)).hasSize(1);
    }

    @Test
    @DisplayName("A06 네비게이터로 지정하면 본인에게 한 건 가고, 같은 값 재저장과 해제는 알림이 없다")
    void leaderAssignmentNotifiesOnce() {
        participantService.bulkUpdate(
                study.getId(), move(pa, ParticipantRole.LEADER, null), CAPTAIN);
        assertThat(recipients(only(WebNotificationType.NAVIGATOR_ASSIGNED))).containsExactly(A);

        participantService.bulkUpdate(
                study.getId(), move(pa, ParticipantRole.LEADER, null), CAPTAIN);
        participantService.bulkUpdate(
                study.getId(), move(pa, ParticipantRole.MEMBER, null), CAPTAIN);
        assertThat(ofType(WebNotificationType.NAVIGATOR_ASSIGNED)).hasSize(1);
    }

    @Test
    @DisplayName("A07 한 저장에서 반 이동과 네비게이터 지정을 함께 하면 서로 다른 유형으로 각각 한 건씩이다")
    void moveAndLeaderTogetherAreTwoNotifications() {
        participantService.bulkUpdate(
                study.getId(), move(pa, ParticipantRole.LEADER, thursday.getId()), CAPTAIN);

        assertThat(recipients(only(WebNotificationType.STUDY_GROUP_CHANGED))).containsExactly(A);
        assertThat(recipients(only(WebNotificationType.NAVIGATOR_ASSIGNED))).containsExactly(A);
    }

    @Test
    @DisplayName("A14 반 시간을 옮기면서 미래 회차를 함께 옮기면 일시 변경 한 건이 가고, 같은 시각으로 다시 저장하면 없다")
    void groupTimeMoveNotifiesOnlyWhenTimesChange() throws Exception {
        Instant first = days(3);
        Instant second = days(4);
        meetingService.adminCreate(
                study.getId(),
                wednesday.getId(),
                new StudyMeetingRequests.AdminCreate(List.of(first, second), null),
                ACTOR);
        dispatches.deleteAll();

        groupService.update(study.getId(), wednesday.getId(), groupUpdate("23:30"), ACTOR);
        WebNotificationDispatch dispatch = only(WebNotificationType.MEETINGS_RESCHEDULED);
        assertThat(recipients(dispatch)).containsExactlyInAnyOrder(A, B);
        assertThat(dispatch.getPayload().toString()).contains("count=2");

        dispatches.deleteAll();
        groupService.update(study.getId(), wednesday.getId(), groupUpdate("23:30"), ACTOR);
        assertThat(dispatches.count()).isZero();
    }

    // ── 도우미 ───────────────────────────────────────────────────────────────

    private StudyGroupUpdateRequest groupUpdate(String startTime) throws Exception {
        return new ObjectMapper()
                .readValue(
                        "{\"startTime\":\"" + startTime + "\",\"moveUpcomingMeetings\":true}",
                        StudyGroupUpdateRequest.class);
    }

    private BulkUpdateParticipantRequest move(
            StudyParticipant participant, ParticipantRole role, Long groupId) {
        return new BulkUpdateParticipantRequest(
                List.of(
                        new BulkUpdateParticipantRequest.ParticipantChange(
                                participant.getId(), role, groupId)));
    }

    private Instant days(int n) {
        return Instant.now().plus(n, ChronoUnit.DAYS).truncatedTo(ChronoUnit.MINUTES);
    }

    private List<WebNotificationDispatch> ofType(WebNotificationType type) {
        return dispatches.findAll().stream().filter(d -> d.getType() == type).toList();
    }

    private WebNotificationDispatch only(WebNotificationType type) {
        assertThat(ofType(type)).as("%s 발생 건", type).hasSize(1);
        return ofType(type).get(0);
    }

    private List<Long> recipients(WebNotificationDispatch dispatch) {
        return jdbc.queryForList(
                "SELECT ACCOUNT_ID FROM WEB_NOTIFICATION_DISPATCH_RECIPIENT WHERE DISPATCH_ID = ?",
                Long.class,
                dispatch.getId());
    }

    private StudyParticipant participant(Long accountId) {
        return participants.save(
                StudyParticipant.builder()
                        .accountId(accountId)
                        .studyGroupId(wednesday.getId())
                        .studyId(study.getId())
                        .status(ParticipantStatus.ACTIVE)
                        .participantRole(ParticipantRole.MEMBER)
                        .joinedAt(Instant.now().minus(30, ChronoUnit.DAYS))
                        .build());
    }
}
