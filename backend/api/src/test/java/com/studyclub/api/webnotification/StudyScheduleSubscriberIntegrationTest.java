package com.studyclub.api.webnotification;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.common.event.EventMeta;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantGroupChanged;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.GroupType;
import com.studyclub.domain.study.MeetingSnapshot;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyCategory;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyKind;
import com.studyclub.domain.study.StudyMeetingsAdded;
import com.studyclub.domain.study.StudyMeetingsCancelled;
import com.studyclub.domain.study.StudyMeetingsRescheduled;
import com.studyclub.domain.study.StudyPresentersChanged;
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
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 일정 이벤트(반 이동 · 회차 추가/삭제 · 발표자 변경) → 발생 건 (specs/web-notification 「생성 규칙」 N04 · N08~N12). 받는 사람 규칙과
 * 행위자 제외를 본다.
 */
@SpringBootTest(
        properties = {
            "spring.datasource.url=jdbc:h2:mem:web-notification-schedule;MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000",
            "web-notification.enabled=true",
            "web-notification.poller.enabled=false",
            "web-notification.reconcile.enabled=false"
        })
class StudyScheduleSubscriberIntegrationTest {

    private static final Long CAPTAIN = 7401L;
    private static final Long A = 7402L;
    private static final Long B = 7403L;
    private static final Long LEFT = 7404L;

    @Autowired StudyProgramRepository programs;
    @Autowired StudyRepository studies;
    @Autowired StudyGroupRepository groups;
    @Autowired StudyParticipantRepository participants;
    @Autowired WebNotificationDispatchRepository dispatches;
    @Autowired WebNotificationRepository notifications;
    @Autowired WebNotificationReadAllRepository readAlls;
    @Autowired ApplicationEventPublisher publisher;
    @Autowired TransactionTemplate tx;
    @Autowired JdbcTemplate jdbc;

    // 커밋 뒤 비동기 전달은 막는다 — 발생 건 저장만 본다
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
        for (Long id : List.of(CAPTAIN, A, B, LEFT)) {
            if (jdbc.queryForObject("SELECT COUNT(*) FROM ACCOUNT WHERE ID = ?", Integer.class, id)
                    == 0) {
                Timestamp ts = Timestamp.from(Instant.now());
                jdbc.update(
                        "INSERT INTO ACCOUNT (ID, EMAIL, NICKNAME, SYSTEM_ROLE, TIME_ZONE,"
                                + " ONBOARDING_COMPLETED_AT, CREATED_AT, UPDATED_AT)"
                                + " VALUES (?, ?, ?, 'MEMBER', 'Asia/Seoul', ?, ?, ?)",
                        id,
                        "s" + id + "@wn-schedule.com",
                        "닉" + id,
                        ts,
                        ts,
                        ts);
            }
        }
        StudyProgram program =
                programs.save(
                        StudyProgram.builder().title("일정 알림").studyKind(StudyKind.STUDY).build());
        study =
                studies.save(
                        Study.builder()
                                .programId(program.getId())
                                .title("일정 스터디")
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
    @DisplayName("회차 추가는 반의 지금 ACTIVE 명부 전원에게 한 건으로 간다 — 탈퇴·나간 사람은 뺀다")
    void meetingsAddedGoesToActiveRoster() {
        publish(
                new StudyMeetingsAdded(
                        EventMeta.now(CAPTAIN),
                        study.getId(),
                        group.getId(),
                        List.of(new MeetingSnapshot(9001L, GroupType.REGULAR, 3))));

        WebNotificationDispatch dispatch = onlyDispatch();
        assertThat(dispatch.getType()).isEqualTo(WebNotificationType.MEETINGS_ADDED);
        assertThat(dispatch.getSourceKey()).endsWith(":group:" + group.getId());
        assertThat(recipients(dispatch)).containsExactlyInAnyOrder(A, B);
    }

    @Test
    @DisplayName("클럽은 일별 회차 등록·변경·삭제와 발표자 변경 알림을 만들지 않는다")
    void clubScheduleAndPresentersAreSilent() {
        jdbc.update(
                "UPDATE STUDY_PROGRAM SET STUDY_KIND = 'CLUB' WHERE ID = ?", study.getProgramId());
        publishScheduleChanges();
        publish(
                new StudyPresentersChanged(
                        EventMeta.now(CAPTAIN),
                        study.getId(),
                        group.getId(),
                        new MeetingSnapshot(9010L, GroupType.REGULAR, 1),
                        List.of(A),
                        List.of(B)));

        assertThat(dispatches.count()).isZero();
    }

    @Test
    @DisplayName("미공개 스터디에서 정규 회차를 추가·변경·삭제해도 일정 알림을 만들지 않는다")
    void draftScheduleIsSilent() {
        jdbc.update("UPDATE STUDY SET STATUS = 'DRAFT' WHERE ID = ?", study.getId());
        publishScheduleChanges();

        assertThat(dispatches.count()).isZero();
    }

    private void publishScheduleChanges() {
        List<MeetingSnapshot> batch = List.of(new MeetingSnapshot(9010L, GroupType.REGULAR, 1));
        publish(
                new StudyMeetingsAdded(
                        EventMeta.now(CAPTAIN), study.getId(), group.getId(), batch));
        publish(
                new StudyMeetingsRescheduled(
                        EventMeta.now(CAPTAIN), study.getId(), group.getId(), batch));
        publish(
                new StudyMeetingsCancelled(
                        EventMeta.now(CAPTAIN),
                        study.getId(),
                        group.getId(),
                        batch,
                        List.of(A, B)));
    }

    @Test
    @DisplayName("회차 삭제는 이벤트가 실어 온 삭제 직전 명부로 보낸다")
    void meetingsCancelledUsesCarriedRoster() {
        publish(
                new StudyMeetingsCancelled(
                        EventMeta.now(CAPTAIN),
                        study.getId(),
                        group.getId(),
                        List.of(new MeetingSnapshot(9002L, GroupType.REGULAR, 2)),
                        List.of(A, LEFT)));

        assertThat(onlyDispatch().getType()).isEqualTo(WebNotificationType.MEETINGS_CANCELLED);
        assertThat(recipients(onlyDispatch())).containsExactlyInAnyOrder(A, LEFT);
    }

    @Test
    @DisplayName("발표자 변경은 추가·빠진 사람을 각각 한 건씩 알리고 행위자 본인은 뺀다")
    void presentersChangedExcludesActor() {
        publish(
                new StudyPresentersChanged(
                        EventMeta.now(A),
                        study.getId(),
                        group.getId(),
                        new MeetingSnapshot(9003L, GroupType.REGULAR, 1),
                        List.of(A, B),
                        List.of()));

        WebNotificationDispatch dispatch = onlyDispatch();
        assertThat(dispatch.getType()).isEqualTo(WebNotificationType.PRESENTER_ASSIGNED);
        assertThat(dispatch.getSourceKey()).endsWith(":meeting:9003:ASSIGNED");
        assertThat(recipients(dispatch)).containsExactly(B);
    }

    @Test
    @DisplayName("반이 바뀐 본인에게만 이전 반 이름과 함께 알린다")
    void groupChangedGoesToMover() {
        StudyGroup next = groups.save(new StudyGroup(study.getId(), "목요일반", null, null, 10));
        publish(
                new StudyParticipantGroupChanged(
                        EventMeta.now(CAPTAIN),
                        study.getId(),
                        pa.getId(),
                        A,
                        group.getId(),
                        "수요일반",
                        next.getId()));

        WebNotificationDispatch dispatch = onlyDispatch();
        assertThat(dispatch.getType()).isEqualTo(WebNotificationType.STUDY_GROUP_CHANGED);
        assertThat(recipients(dispatch)).containsExactly(A);
        assertThat(dispatch.getPayload().toString()).contains("수요일반");
    }

    @Test
    @DisplayName("업무 트랜잭션이 롤백되면 일정 알림 발생 건도 남지 않는다")
    void rollbackLeavesNothing() {
        try {
            tx.executeWithoutResult(
                    status -> {
                        publisher.publishEvent(
                                new StudyMeetingsAdded(
                                        EventMeta.now(CAPTAIN),
                                        study.getId(),
                                        group.getId(),
                                        List.of(new MeetingSnapshot(9004L, GroupType.REGULAR, 1))));
                        throw new IllegalStateException("업무 실패");
                    });
        } catch (IllegalStateException expected) {
            // 롤백 확인이 목적이다
        }

        assertThat(dispatches.count()).isZero();
    }

    private void publish(Object event) {
        tx.executeWithoutResult(status -> publisher.publishEvent(event));
    }

    private WebNotificationDispatch onlyDispatch() {
        assertThat(dispatches.findAll()).hasSize(1);
        return dispatches.findAll().get(0);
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
