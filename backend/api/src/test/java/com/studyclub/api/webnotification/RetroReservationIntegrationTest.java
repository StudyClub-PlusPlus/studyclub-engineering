package com.studyclub.api.webnotification;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.api.meeting.StudyMeetingRequests;
import com.studyclub.api.meeting.StudyMeetingService;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.retro.StudyMeetingRetro;
import com.studyclub.domain.retro.StudyMeetingRetroRepository;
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
import com.studyclub.domain.webnotification.DispatchStatus;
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

/** N14 회고 안내 예약 — 예약 · 재계산 · 취소 · 전달 시점 수신자 계산 (specs/web-notification A21 · A22 · A53). */
@SpringBootTest(
        properties = {
            "spring.datasource.url=jdbc:h2:mem:web-notification-retro;MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000",
            "web-notification.enabled=true",
            "web-notification.poller.enabled=false",
            "web-notification.reconcile.enabled=false"
        })
class RetroReservationIntegrationTest {
    private static final Long ACTOR = 9_001L;

    private static final Long CAPTAIN = 7901L;
    private static final Long A = 7902L;
    private static final Long B = 7903L;
    private static final Long C = 7904L;

    @Autowired StudyMeetingService service;
    @Autowired StudyMeetingRepository meetings;
    @Autowired StudyProgramRepository programs;
    @Autowired StudyRepository studies;
    @Autowired StudyGroupRepository groups;
    @Autowired StudyParticipantRepository participants;
    @Autowired StudyMeetingRetroRepository retros;
    @Autowired WebNotificationDispatchRepository dispatches;
    @Autowired WebNotificationRepository notifications;
    @Autowired WebNotificationReadAllRepository readAlls;
    @Autowired WebNotificationDeliveryService delivery;
    @Autowired WebNotificationReconcileService reconcile;
    @Autowired WebNotificationRetroReservations scheduler;
    @Autowired JdbcTemplate jdbc;

    @MockitoBean WebNotificationDispatchNudger nudger;

    private Study study;
    private StudyGroup group;
    private StudyParticipant pa;
    private StudyParticipant pb;
    private StudyParticipant pc;

    @BeforeEach
    void setUp() {
        readAlls.deleteAll();
        notifications.deleteAll();
        dispatches.deleteAll();
        retros.deleteAll();
        jdbc.update("DELETE FROM STUDY_ATTENDANCE");
        meetings.deleteAll();
        for (Long id : List.of(CAPTAIN, A, B, C)) {
            if (jdbc.queryForObject("SELECT COUNT(*) FROM ACCOUNT WHERE ID = ?", Integer.class, id)
                    == 0) {
                Timestamp ts = Timestamp.from(Instant.now());
                jdbc.update(
                        "INSERT INTO ACCOUNT (ID, EMAIL, NICKNAME, SYSTEM_ROLE, TIME_ZONE,"
                                + " ONBOARDING_COMPLETED_AT, CREATED_AT, UPDATED_AT)"
                                + " VALUES (?, ?, ?, 'MEMBER', 'Asia/Seoul', ?, ?, ?)",
                        id,
                        "m" + id + "@wn-retro.com",
                        "닉" + id,
                        ts,
                        ts,
                        ts);
            }
        }
        StudyProgram program =
                programs.save(
                        StudyProgram.builder().title("회고 예약").studyKind(StudyKind.STUDY).build());
        study =
                studies.save(
                        Study.builder()
                                .programId(program.getId())
                                .title("회고 스터디")
                                .oneLineSummary("테스트용")
                                .category(StudyCategory.ALGORITHM)
                                .description("설명")
                                .status(StudyStatus.ONGOING)
                                .startAt(Instant.now().minus(7, ChronoUnit.DAYS))
                                .createdBy(CAPTAIN)
                                .ownerCaptainId(CAPTAIN)
                                .build());
        group = groups.save(new StudyGroup(study.getId(), "목요일반", null, null, 10));
        pa = participant(A, ParticipantStatus.ACTIVE);
        pb = participant(B, ParticipantStatus.ACTIVE);
        pc = participant(C, ParticipantStatus.WITHDRAWN);
    }

    @Test
    @DisplayName("A21 회차를 등록하면 회차마다 예약 1건이 생기고 예정 시각은 종료 + 60분이다")
    void createReservesOnePerMeeting() {
        service.adminCreate(study.getId(), group.getId(), create(days(3), days(10)), ACTOR);

        List<WebNotificationDispatch> reservations = reservations();
        assertThat(reservations).hasSize(2);
        for (WebNotificationDispatch d : reservations) {
            Long meetingId = Long.parseLong(d.getSourceKey().substring("meeting:".length()));
            StudyMeeting m = meetings.findById(meetingId).orElseThrow();
            assertThat(d.getDeliverAt())
                    .isEqualTo(m.getScheduledAt().plus(180, ChronoUnit.MINUTES));
            assertThat(d.getStatus()).isEqualTo(DispatchStatus.PENDING);
        }
    }

    @Test
    @DisplayName("A22 일시가 바뀌면 이 분반의 대기 예약이 다시 계산되고, 삭제하면 그 회차 예약만 취소된다")
    void rescheduleRecalculatesAndDeleteCancels() {
        service.adminCreate(study.getId(), group.getId(), create(days(3), days(10)), ACTOR);
        List<StudyMeeting> ordered = meetings.findByStudyGroupIdOrderByScheduledAt(group.getId());
        StudyMeeting first = ordered.get(0);
        StudyMeeting second = ordered.get(1);

        Instant moved = days(5);
        service.adminUpdate(study.getId(), group.getId(), first.getId(), update(moved), ACTOR);
        WebNotificationDispatch d1 = reservationOf(first.getId());
        assertThat(d1.getDeliverAt()).isEqualTo(moved.plus(180, ChronoUnit.MINUTES));

        service.adminDeleteAll(
                study.getId(),
                group.getId(),
                new java.util.ArrayList<>(List.of(second.getId())),
                ACTOR);
        assertThat(reservationOf(second.getId()).getStatus()).isEqualTo(DispatchStatus.CANCELLED);
        assertThat(reservationOf(first.getId()).getStatus()).isEqualTo(DispatchStatus.PENDING);
    }

    @Test
    @DisplayName("A53 전달 시점에 아직 안 쓴 현재 참여자에게만 가고, 이미 쓴 사람 · 중단한 사람은 받지 않는다")
    void deliveryResolvesRecipientsNow() {
        service.adminCreate(study.getId(), group.getId(), create(days(3)), ACTOR);
        StudyMeeting meeting = meetings.findAll().get(0);
        WebNotificationDispatch reservation = reservationOf(meeting.getId());
        // 회차가 3시간 전에 열렸다 — 작성 시작은 1시간 전이므로 지금 전달해도 된다
        Instant past = Instant.now().minus(3, ChronoUnit.HOURS);
        jdbc.update(
                "UPDATE STUDY_MEETING SET SCHEDULED_AT = ? WHERE ID = ?",
                Timestamp.from(past),
                meeting.getId());
        jdbc.update(
                "UPDATE WEB_NOTIFICATION_DISPATCH SET DELIVER_AT = ?, NEXT_ATTEMPT_AT = ? WHERE ID"
                        + " = ?",
                Timestamp.from(past),
                Timestamp.from(past),
                reservation.getId());
        retros.save(StudyMeetingRetro.write(meeting.getId(), pa.getId(), "좋았다", "아쉽다", null));

        delivery.deliver(reservation.getId());

        assertThat(reservationOf(meeting.getId()).getStatus()).isEqualTo(DispatchStatus.DONE);
        List<Long> got =
                jdbc.queryForList(
                        "SELECT ACCOUNT_ID FROM WEB_NOTIFICATION WHERE TYPE = 'RETRO_OPENED'",
                        Long.class);
        assertThat(got).containsExactly(B);
    }

    @Test
    @DisplayName("A53 작성 시작이 아직이면 미루고, 마감이 지났으면 취소한다")
    void deliveryPostponesBeforeOpenAndCancelsAfterDeadline() {
        service.adminCreate(study.getId(), group.getId(), create(days(3)), ACTOR);
        StudyMeeting meeting = meetings.findAll().get(0);
        WebNotificationDispatch reservation = reservationOf(meeting.getId());
        Instant past = Instant.now().minus(1, ChronoUnit.HOURS);
        jdbc.update(
                "UPDATE WEB_NOTIFICATION_DISPATCH SET DELIVER_AT = ?, NEXT_ATTEMPT_AT = ? WHERE ID"
                        + " = ?",
                Timestamp.from(past),
                Timestamp.from(past),
                reservation.getId());

        delivery.deliver(reservation.getId()); // 회차는 아직 3일 뒤 — 작성 시작 전
        WebNotificationDispatch postponed = reservationOf(meeting.getId());
        assertThat(postponed.getStatus()).isEqualTo(DispatchStatus.PENDING);
        assertThat(postponed.getDeliverAt()).isAfter(Instant.now());
        assertThat(notifications.count()).isZero();

        // 회차가 한 달 전이었다 — 마감(+7일)이 지났다
        Instant old = Instant.now().minus(30, ChronoUnit.DAYS);
        jdbc.update(
                "UPDATE STUDY_MEETING SET SCHEDULED_AT = ? WHERE ID = ?",
                Timestamp.from(old),
                meeting.getId());
        jdbc.update(
                "UPDATE WEB_NOTIFICATION_DISPATCH SET NEXT_ATTEMPT_AT = ? WHERE ID = ?",
                Timestamp.from(past),
                reservation.getId());
        delivery.deliver(reservation.getId());
        assertThat(reservationOf(meeting.getId()).getStatus()).isEqualTo(DispatchStatus.CANCELLED);
        assertThat(notifications.count()).isZero();
    }

    @Test
    @DisplayName("킥오프 반은 추가와 누락 보정 모두 회고를 예약하지 않고 일반 반만 예약한다")
    void kickoffHasNoRetroReservation() {
        StudyGroup kickoff = groups.save(StudyGroup.createKickoff(study.getId()));
        StudyMeeting opening = meetings.save(StudyMeeting.schedule(kickoff.getId(), days(2), null));
        StudyMeeting regular = meetings.save(StudyMeeting.schedule(group.getId(), days(4), null));

        scheduler.onAdded(study.getId(), kickoff.getId(), List.of(opening.getId()), Instant.now());

        assertThat(reservations()).isEmpty();
        assertThat(reconcile.reserveMissingRetros(Instant.now())).isEqualTo(1);
        assertThat(reservations())
                .extracting(WebNotificationDispatch::getSourceKey)
                .containsExactly("meeting:" + regular.getId());
    }

    @Test
    @DisplayName("클럽의 일별 인증은 회고 예약을 만들지 않고 이미 남아 있는 예약도 전달하지 않는다")
    void clubHasNoRetroReservationOrDelivery() {
        service.adminCreate(study.getId(), group.getId(), create(days(2)), ACTOR);
        WebNotificationDispatch pending = reservations().getFirst();
        jdbc.update(
                "UPDATE STUDY_PROGRAM SET STUDY_KIND = 'CLUB' WHERE ID = ?", study.getProgramId());
        StudyMeeting daily = meetings.save(StudyMeeting.schedule(group.getId(), days(4), null));

        scheduler.onAdded(study.getId(), group.getId(), List.of(daily.getId()), Instant.now());

        assertThat(reconcile.reserveMissingRetros(Instant.now())).isZero();
        assertThat(reservations()).hasSize(1);
        Timestamp past = Timestamp.from(Instant.now().minus(3, ChronoUnit.HOURS));
        jdbc.update(
                "UPDATE WEB_NOTIFICATION_DISPATCH SET DELIVER_AT = ?, NEXT_ATTEMPT_AT = ? WHERE ID"
                        + " = ?",
                past,
                past,
                pending.getId());
        delivery.deliver(pending.getId());

        assertThat(reservations().getFirst().getStatus()).isEqualTo(DispatchStatus.CANCELLED);
        assertThat(notifications.count()).isZero();
    }

    @Test
    @DisplayName("보정 작업이 예약이 없는 미래 회차에 예약을 만들고 두 번째는 아무것도 하지 않는다")
    void reconcileCreatesMissingReservations() {
        meetings.save(StudyMeeting.schedule(group.getId(), days(4), null));

        assertThat(reconcile.reserveMissingRetros(Instant.now())).isEqualTo(1);
        assertThat(reconcile.reserveMissingRetros(Instant.now())).isZero();
        assertThat(reservations()).hasSize(1);
    }

    // ── 도우미 ───────────────────────────────────────────────────────────────

    private List<WebNotificationDispatch> reservations() {
        return dispatches.findAll().stream()
                .filter(d -> d.getType() == WebNotificationType.RETRO_OPENED)
                .toList();
    }

    private WebNotificationDispatch reservationOf(Long meetingId) {
        return reservations().stream()
                .filter(d -> d.getSourceKey().equals("meeting:" + meetingId))
                .findFirst()
                .orElseThrow();
    }

    private Instant days(int n) {
        return Instant.now().plus(n, ChronoUnit.DAYS).truncatedTo(ChronoUnit.MINUTES);
    }

    private StudyMeetingRequests.AdminCreate create(Instant... at) {
        return new StudyMeetingRequests.AdminCreate(List.of(at), null);
    }

    private StudyMeetingRequests.Update update(Instant at) {
        StudyMeetingRequests.Update request = new StudyMeetingRequests.Update();
        request.setScheduledAt(at);
        return request;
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
