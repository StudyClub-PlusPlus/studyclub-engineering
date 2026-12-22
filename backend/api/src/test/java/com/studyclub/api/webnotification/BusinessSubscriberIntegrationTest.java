package com.studyclub.api.webnotification;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.api.feedback.AdminFeedbackService;
import com.studyclub.common.event.EventMeta;
import com.studyclub.domain.account.UserRegisteredEvent;
import com.studyclub.domain.application.StudyApplicationSubmitted;
import com.studyclub.domain.event.ChannelDraft;
import com.studyclub.domain.event.ClubEvent;
import com.studyclub.domain.event.ClubEventCancelledEvent;
import com.studyclub.domain.event.ClubEventDetailsChanged;
import com.studyclub.domain.event.ClubEventRegistrationSubmittedEvent;
import com.studyclub.domain.event.ClubEventRegistrationsCancelledEvent;
import com.studyclub.domain.event.ClubEventRegistrationsConfirmedEvent;
import com.studyclub.domain.event.ClubEventRegistrationsDeclinedEvent;
import com.studyclub.domain.event.ClubEventRepository;
import com.studyclub.domain.event.EventChannel;
import com.studyclub.domain.event.EventConfirmation;
import com.studyclub.domain.event.EventDraft;
import com.studyclub.domain.event.mail.ClubEventMail;
import com.studyclub.domain.event.mail.ClubEventMailAudience;
import com.studyclub.domain.event.mail.ClubEventMailFormat;
import com.studyclub.domain.event.mail.ClubEventMailRepository;
import com.studyclub.domain.event.mail.ClubEventMailSentEvent;
import com.studyclub.domain.event.mail.ClubEventMailType;
import com.studyclub.domain.event.registration.ClubEventRegistration;
import com.studyclub.domain.event.registration.ClubEventRegistrationRepository;
import com.studyclub.domain.event.registration.ClubEventRegistrationStatus;
import com.studyclub.domain.feedback.Feedback;
import com.studyclub.domain.feedback.FeedbackReplied;
import com.studyclub.domain.feedback.FeedbackRepository;
import com.studyclub.domain.feedback.FeedbackType;
import com.studyclub.domain.notice.StudyNotice;
import com.studyclub.domain.notice.StudyNoticeRepository;
import com.studyclub.domain.notice.StudyNoticeSent;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.participant.StudyParticipantRoleChanged;
import com.studyclub.domain.study.GroupType;
import com.studyclub.domain.study.MeetingSnapshot;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyCategory;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyKind;
import com.studyclub.domain.study.StudyMeetingsAdded;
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
import java.util.Map;
import java.util.UUID;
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
 * 공지 · 신청 · 팀장 지정 · 행사 · 문의 · 가입 이벤트 → 발생 건 (specs/web-notification 「유형별 발생 지점」 N01 · N02 · N05 ·
 * N15 ~ N24). 구독자가 이벤트를 받아 정해진 사람에게, 정해진 유형으로, 한 건씩 발생 건을 남기는지 본다.
 */
@SpringBootTest(
        properties = {
            "spring.datasource.url=jdbc:h2:mem:web-notification-business;MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000",
            "web-notification.enabled=true",
            "web-notification.poller.enabled=false",
            "web-notification.reconcile.enabled=false"
        })
class BusinessSubscriberIntegrationTest {

    private static final Long CAPTAIN = 7601L;
    private static final Long A = 7602L;
    private static final Long B = 7603L;
    private static final Long C = 7604L;
    private static final Long D = 7605L;

    @Autowired StudyProgramRepository programs;
    @Autowired StudyRepository studies;
    @Autowired StudyGroupRepository groups;
    @Autowired StudyParticipantRepository participants;
    @Autowired StudyNoticeRepository notices;
    @Autowired ClubEventRepository events;
    @Autowired ClubEventRegistrationRepository registrations;
    @Autowired ClubEventMailRepository mails;
    @Autowired FeedbackRepository feedbacks;
    @Autowired AdminFeedbackService adminFeedback;
    @Autowired WebNotificationDispatchRepository dispatches;
    @Autowired WebNotificationRepository notifications;
    @Autowired WebNotificationReadAllRepository readAlls;
    @Autowired ApplicationEventPublisher publisher;
    @Autowired WebNotificationDeliveryService delivery;
    @Autowired TransactionTemplate tx;
    @Autowired JdbcTemplate jdbc;

    // 커밋 뒤 비동기 전달은 막는다 — 발생 건 저장만 본다
    @MockitoBean WebNotificationDispatchNudger nudger;

    private Study study;
    private StudyGroup group;
    private ClubEvent event;
    private int seq;
    private Long mailTemplateId;

    @BeforeEach
    void setUp() {
        readAlls.deleteAll();
        notifications.deleteAll();
        dispatches.deleteAll();
        for (Long id : List.of(CAPTAIN, A, B, C, D)) {
            if (jdbc.queryForObject("SELECT COUNT(*) FROM ACCOUNT WHERE ID = ?", Integer.class, id)
                    == 0) {
                Timestamp ts = Timestamp.from(Instant.now());
                jdbc.update(
                        "INSERT INTO ACCOUNT (ID, EMAIL, NICKNAME, SYSTEM_ROLE, TIME_ZONE,"
                                + " ONBOARDING_COMPLETED_AT, CREATED_AT, UPDATED_AT)"
                                + " VALUES (?, ?, ?, 'MEMBER', 'Asia/Seoul', ?, ?, ?)",
                        id,
                        "b" + id + "@wn-business.com",
                        "닉" + id,
                        ts,
                        ts,
                        ts);
            }
        }
        StudyProgram program =
                programs.save(
                        StudyProgram.builder().title("업무 알림").studyKind(StudyKind.STUDY).build());
        study =
                studies.save(
                        Study.builder()
                                .programId(program.getId())
                                .title("업무 스터디")
                                .oneLineSummary("테스트용")
                                .category(StudyCategory.ALGORITHM)
                                .description("설명")
                                .status(StudyStatus.ONGOING)
                                .startAt(Instant.now().minus(7, ChronoUnit.DAYS))
                                .createdBy(CAPTAIN)
                                .ownerCaptainId(CAPTAIN)
                                .build());
        group = groups.save(new StudyGroup(study.getId(), "수요일반", null, null, 10));
        event = newEvent();
        // 기존 메일 구독자(문의 회신 · 행사 메일)가 같은 이벤트를 받아 템플릿을 읽는다 — 테스트 DB 에는 없어서 만든다
        seedTemplate("FEEDBACK_REPLIED");
        mailTemplateId = seedTemplate("EVENT_ANNOUNCEMENT");
        seedTemplate("EVENT_CANCELLATION");
    }

    private Long seedTemplate(String eventType) {
        List<Long> found =
                jdbc.queryForList(
                        "SELECT ID FROM NOTIFICATION_TEMPLATE WHERE EVENT_TYPE = ? AND CHANNEL ="
                                + " 'EMAIL' ORDER BY ID",
                        Long.class,
                        eventType);
        if (!found.isEmpty()) {
            return found.get(0);
        }
        Timestamp ts = Timestamp.from(Instant.now());
        jdbc.update(
                "INSERT INTO NOTIFICATION_TEMPLATE (EVENT_TYPE, CHANNEL, SUBJECT, BODY, CREATED_AT,"
                        + " UPDATED_AT) VALUES (?, 'EMAIL', '제목', '본문', ?, ?)",
                eventType,
                ts,
                ts);
        return jdbc.queryForObject(
                "SELECT MAX(ID) FROM NOTIFICATION_TEMPLATE WHERE EVENT_TYPE = ?",
                Long.class,
                eventType);
    }

    // ── 스터디 ───────────────────────────────────────────────────────────────

    @Test
    @DisplayName("N01 공지는 채널을 디스코드만 골라도 받는 사람 전원에게 한 건으로 간다")
    void noticeGoesToEveryRecipientEvenDiscordOnly() {
        StudyNotice notice =
                notices.save(
                        StudyNotice.create(
                                study.getId(),
                                group.getId(),
                                CAPTAIN,
                                "제목",
                                "본문",
                                false,
                                true,
                                List.of(A, B, C)));

        publish(StudyNoticeSent.of(notice));

        WebNotificationDispatch dispatch = only(WebNotificationType.STUDY_NOTICE);
        assertThat(dispatch.getSourceKey()).isEqualTo("notice:" + notice.getId());
        assertThat(recipients(dispatch)).containsExactlyInAnyOrder(A, B, C);
    }

    @Test
    @DisplayName("N02 신청자 본인과 N24 담당 캡틴은 서로 다른 유형으로 각각 한 건이고 다른 사람에게는 가지 않는다")
    void applicationNotifiesApplicantAndOwnerCaptain() {
        publish(StudyApplicationSubmitted.of(501L, study.getId(), "업무 스터디", A, "닉"));

        assertThat(recipients(only(WebNotificationType.STUDY_JOINED))).containsExactly(A);
        WebNotificationDispatch received = only(WebNotificationType.STUDY_APPLICATION_RECEIVED);
        assertThat(recipients(received)).containsExactly(CAPTAIN);
        assertThat(received.getSourceKey()).isEqualTo("application:501");
        assertThat(dispatches.count()).isEqualTo(2);
    }

    @Test
    @DisplayName("N24 담당 캡틴이 없는 스터디는 신청자 알림만 만들고 운영 알림은 만들지 않는다")
    void applicationWithoutOwnerCaptainSkipsManagement() {
        jdbc.update("UPDATE STUDY SET OWNER_CAPTAIN_ID = NULL WHERE ID = ?", study.getId());

        publish(StudyApplicationSubmitted.of(502L, study.getId(), "업무 스터디", A, "닉"));

        assertThat(only(WebNotificationType.STUDY_JOINED)).isNotNull();
        assertThat(ofType(WebNotificationType.STUDY_APPLICATION_RECEIVED)).isEmpty();
    }

    @Test
    @DisplayName("N05 팀장으로 지정된 본인만 알림을 받고 다른 역할 변경은 만들지 않는다")
    void onlyMemberToLeaderCreatesNotification() {
        StudyParticipant participant = participant(A);

        publish(role(participant, ParticipantRole.MEMBER, ParticipantRole.LEADER));
        WebNotificationDispatch dispatch = only(WebNotificationType.NAVIGATOR_ASSIGNED);
        assertThat(recipients(dispatch)).containsExactly(A);

        // 해제(LEADER → MEMBER)와 그 밖의 변경은 알림이 없다
        publish(role(participant, ParticipantRole.LEADER, ParticipantRole.MEMBER));
        assertThat(dispatches.count()).isEqualTo(1);
    }

    @Test
    @DisplayName("같은 이벤트가 두 번 발행돼도 발생 건은 하나다")
    void sameEventTwiceKeepsOneDispatch() {
        StudyParticipant participant = participant(A);
        StudyParticipantRoleChanged changed =
                role(participant, ParticipantRole.MEMBER, ParticipantRole.LEADER);

        publish(changed);
        publish(changed);

        assertThat(ofType(WebNotificationType.NAVIGATOR_ASSIGNED)).hasSize(1);
    }

    // ── 행사 ─────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("N15 확인 대기 신청과 N16 자동 확정 신청은 각각 신청자 본인에게 간다")
    void submittedPendingAndConfirmed() {
        ClubEventRegistration pending = registration(A, EventChannel.ONLINE);
        ClubEventRegistration confirmed = registration(B, EventChannel.OFFLINE);
        confirm(confirmed);

        publish(
                new ClubEventRegistrationSubmittedEvent(
                        EventMeta.now(A),
                        event.getId(),
                        pending.getId(),
                        ClubEventRegistrationStatus.PENDING));
        publish(
                new ClubEventRegistrationSubmittedEvent(
                        EventMeta.now(B),
                        event.getId(),
                        confirmed.getId(),
                        ClubEventRegistrationStatus.CONFIRMED));

        assertThat(recipients(only(WebNotificationType.EVENT_REGISTRATION_PENDING)))
                .containsExactly(A);
        WebNotificationDispatch confirmedDispatch =
                only(WebNotificationType.EVENT_REGISTRATION_CONFIRMED);
        assertThat(recipients(confirmedDispatch)).containsExactly(B);
        assertThat(confirmedDispatch.getPayload().toString()).contains("OFFLINE");
    }

    @Test
    @DisplayName("N16 운영진 일괄 확정은 확정된 신청자마다 한 건이다")
    void bulkConfirmedPerRegistration() {
        ClubEventRegistration one = registration(A, EventChannel.ONLINE);
        ClubEventRegistration two = registration(B, EventChannel.ONLINE);
        confirm(one);
        confirm(two);

        publish(
                ClubEventRegistrationsConfirmedEvent.of(
                        event.getId(), List.of(one.getId(), two.getId()), CAPTAIN));

        List<WebNotificationDispatch> list =
                ofType(WebNotificationType.EVENT_REGISTRATION_CONFIRMED);
        assertThat(list).hasSize(2);
        assertThat(list).flatExtracting(this::recipients).containsExactlyInAnyOrder(A, B);
    }

    @Test
    @DisplayName("N17 참가 불가는 운영진 처리와 행사 종료 정산 모두 신청자에게 가고 사유가 다르게 남는다")
    void declinedBothCauses() {
        ClubEventRegistration byAdmin = registration(A, EventChannel.ONLINE);
        ClubEventRegistration byEnd = registration(B, EventChannel.ONLINE);

        publish(
                ClubEventRegistrationsDeclinedEvent.of(
                        event.getId(),
                        List.of(byAdmin.getId()),
                        ClubEventRegistrationsDeclinedEvent.Cause.ADMIN,
                        CAPTAIN));
        publish(
                ClubEventRegistrationsDeclinedEvent.of(
                        event.getId(),
                        List.of(byEnd.getId()),
                        ClubEventRegistrationsDeclinedEvent.Cause.EVENT_ENDED,
                        null));

        List<WebNotificationDispatch> list =
                ofType(WebNotificationType.EVENT_REGISTRATION_DECLINED);
        assertThat(list).hasSize(2);
        assertThat(list).flatExtracting(this::recipients).containsExactlyInAnyOrder(A, B);
        assertThat(list).anyMatch(d -> d.getPayload().toString().contains("EVENT_ENDED"));
        assertThat(list).anyMatch(d -> d.getPayload().toString().contains("ADMIN"));
    }

    @Test
    @DisplayName("N18 취소는 본인 취소와 운영진 취소 모두 신청자에게 가고 사유가 남는다")
    void cancelledBothCauses() {
        ClubEventRegistration self = registration(A, EventChannel.ONLINE);
        ClubEventRegistration admin = registration(B, EventChannel.ONLINE);

        publish(
                ClubEventRegistrationsCancelledEvent.of(
                        event.getId(),
                        List.of(self.getId()),
                        ClubEventRegistrationsCancelledEvent.Cause.SELF,
                        A));
        publish(
                ClubEventRegistrationsCancelledEvent.of(
                        event.getId(),
                        List.of(admin.getId()),
                        ClubEventRegistrationsCancelledEvent.Cause.ADMIN,
                        CAPTAIN));

        List<WebNotificationDispatch> list =
                ofType(WebNotificationType.EVENT_REGISTRATION_CANCELLED);
        assertThat(list).hasSize(2);
        assertThat(list).flatExtracting(this::recipients).containsExactlyInAnyOrder(A, B);
        assertThat(list).anyMatch(d -> d.getPayload().toString().contains("SELF"));
        assertThat(list).anyMatch(d -> d.getPayload().toString().contains("ADMIN"));
    }

    @Test
    @DisplayName("N19 행사 안내 메일은 접수된 받는 사람 전원에게 한 건씩 가고, 같은 메일을 다시 발행해도 늘지 않는다")
    void announcementGoesToMailRecipients() {
        ClubEventRegistration a = registration(A, EventChannel.ONLINE);
        ClubEventRegistration b = registration(B, EventChannel.OFFLINE);
        ClubEventMail mail =
                mail(
                        ClubEventMailType.ANNOUNCEMENT,
                        ClubEventMailAudience.ALL,
                        List.of(
                                new ClubEventMail.Recipient(A, a.getId(), EventChannel.ONLINE),
                                new ClubEventMail.Recipient(B, b.getId(), EventChannel.OFFLINE)));
        ClubEventMailSentEvent sent = ClubEventMailSentEvent.of(mail);

        publish(sent);
        publish(sent);

        WebNotificationDispatch dispatch = only(WebNotificationType.EVENT_ANNOUNCEMENT);
        assertThat(dispatch.getSourceKey()).isEqualTo("event-mail:" + mail.getId());
        assertThat(recipients(dispatch)).containsExactlyInAnyOrder(A, B);
    }

    @Test
    @DisplayName("N20 바뀐 항목마다 받는 사람이 달라서 수신자별로 자기가 받을 항목만 남는다")
    void detailsChangedSplitsFieldsByRecipient() {
        ClubEventRegistration onlineConfirmed = registration(A, EventChannel.ONLINE);
        ClubEventRegistration offlineConfirmed = registration(B, EventChannel.OFFLINE);
        ClubEventRegistration pending = registration(C, EventChannel.ONLINE);
        confirm(onlineConfirmed);
        confirm(offlineConfirmed);

        publish(
                new ClubEventDetailsChanged(
                        EventMeta.now(CAPTAIN),
                        event.getId(),
                        List.of(
                                ClubEventDetailsChanged.Field.TIME,
                                ClubEventDetailsChanged.Field.VENUE,
                                ClubEventDetailsChanged.Field.ONLINE_URL),
                        List.of()));

        WebNotificationDispatch dispatch = only(WebNotificationType.EVENT_DETAILS_CHANGED);
        assertThat(recipients(dispatch)).containsExactlyInAnyOrder(A, B, C);
        // 온라인 확정자: 시각 + 링크, 오프라인 확정자: 시각 + 장소, 확인 대기: 시각만
        assertThat(recipientFields(dispatch, A))
                .contains("TIME", "ONLINE_URL")
                .doesNotContain("VENUE");
        assertThat(recipientFields(dispatch, B))
                .contains("TIME", "VENUE")
                .doesNotContain("ONLINE_URL");
        assertThat(recipientFields(dispatch, C))
                .contains("TIME")
                .doesNotContain("VENUE", "ONLINE_URL");
        assertThat(pending.getId()).isNotNull();
    }

    @Test
    @DisplayName("N20 같은 저장으로 이번에 확정된 신청자는 확정 알림만 받고 이 알림에서는 빠진다")
    void detailsChangedExcludesNewlyConfirmed() {
        ClubEventRegistration already = registration(A, EventChannel.ONLINE);
        ClubEventRegistration newly = registration(B, EventChannel.ONLINE);
        confirm(already);
        confirm(newly);

        publish(
                new ClubEventDetailsChanged(
                        EventMeta.now(CAPTAIN),
                        event.getId(),
                        List.of(ClubEventDetailsChanged.Field.TIME),
                        List.of(newly.getId())));

        assertThat(recipients(only(WebNotificationType.EVENT_DETAILS_CHANGED))).containsExactly(A);
    }

    @Test
    @DisplayName("N20 받을 사람이 없으면 발생 건을 만들지 않는다 — 장소만 바뀌었는데 온라인 신청자뿐인 경우")
    void detailsChangedWithoutRecipientCreatesNothing() {
        confirm(registration(A, EventChannel.ONLINE));

        publish(
                new ClubEventDetailsChanged(
                        EventMeta.now(CAPTAIN),
                        event.getId(),
                        List.of(ClubEventDetailsChanged.Field.VENUE),
                        List.of()));

        assertThat(dispatches.count()).isZero();
    }

    @Test
    @DisplayName("N21 행사 전체 취소는 취소 직전 대기·확정 신청자에게만 한 건씩 가고 N18 은 만들지 않는다")
    void eventCancelledNotifiesCancelledRegistrations() {
        ClubEventRegistration a = registration(A, EventChannel.ONLINE);
        ClubEventRegistration b = registration(B, EventChannel.ONLINE);

        publish(ClubEventCancelledEvent.of(event.getId(), List.of(a.getId(), b.getId()), CAPTAIN));

        WebNotificationDispatch dispatch = only(WebNotificationType.EVENT_CANCELLED);
        assertThat(dispatch.getSourceKey()).isEqualTo("event:" + event.getId());
        assertThat(recipients(dispatch)).containsExactlyInAnyOrder(A, B);
        assertThat(ofType(WebNotificationType.EVENT_REGISTRATION_CANCELLED)).isEmpty();
    }

    @Test
    @DisplayName("N21 취소 안내 메일 접수는 새 알림(N19)을 만들지 않는다")
    void cancellationMailCreatesNoAnnouncement() {
        ClubEventRegistration a = registration(A, EventChannel.ONLINE);
        ClubEventMail mail =
                mail(
                        ClubEventMailType.CANCELLATION,
                        ClubEventMailAudience.CANCELLED_ACTIVE,
                        List.of(new ClubEventMail.Recipient(A, a.getId(), EventChannel.ONLINE)));

        publish(ClubEventMailSentEvent.of(mail));

        assertThat(dispatches.count()).isZero();
    }

    // ── 문의 · 가입 ───────────────────────────────────────────────────────────

    @Test
    @DisplayName("A63 작성자가 탈퇴했으면 공개 답변만 저장하고 알림용 문의 제목과 수신자를 남기지 않는다")
    void replyAfterWithdrawalDoesNotCopyFeedback() {
        Feedback feedback =
                feedbacks.save(new Feedback(A, FeedbackType.BUG, "이전 문의", "내용", "chrome", 1, 1));
        jdbc.update("DELETE FROM ACCOUNT WHERE ID = ?", A);
        String reply = "문의하신 내용에 답변드립니다.";

        adminFeedback.patch(CAPTAIN, feedback.getId(), Map.of("reply", reply));

        assertThat(feedbacks.findById(feedback.getId()).orElseThrow().getReplyContent())
                .isEqualTo(reply);
        assertThat(ofType(WebNotificationType.FEEDBACK_REPLIED)).isEmpty();
        assertThat(
                        jdbc.queryForObject(
                                "SELECT COUNT(*) FROM WEB_NOTIFICATION_DISPATCH_RECIPIENT WHERE"
                                        + " ACCOUNT_ID = ?",
                                Integer.class,
                                A))
                .isZero();
        assertThat(notifications.count()).isZero();
    }

    @Test
    @DisplayName("N22 문의 회신은 제출자 본인에게 문의 종류와 함께 한 건 간다")
    void feedbackReplied() {
        Feedback feedback =
                feedbacks.save(new Feedback(A, FeedbackType.BUG, "버그 제목", "내용", "chrome", 1, 1));

        publish(new FeedbackReplied(EventMeta.now(CAPTAIN), feedback.getId(), A));

        WebNotificationDispatch dispatch = only(WebNotificationType.FEEDBACK_REPLIED);
        assertThat(recipients(dispatch)).containsExactly(A);
        assertThat(dispatch.getSourceKey()).isEqualTo("feedback:" + feedback.getId());
        assertThat(dispatch.getPayload().toString()).contains("BUG");
    }

    @Test
    @DisplayName("N23 가입 환영은 본인에게 한 건이고 같은 가입 이벤트가 반복돼도 늘지 않는다")
    void welcomeOnce() {
        publish(UserRegisteredEvent.of(A));
        publish(UserRegisteredEvent.of(A));

        WebNotificationDispatch dispatch = only(WebNotificationType.WELCOME);
        assertThat(recipients(dispatch)).containsExactly(A);
        assertThat(dispatch.getSourceKey()).isEqualTo("account:" + A);
    }

    // ── 전달 직전 재검증 ─────────────────────────────────────────────────────

    @Test
    @DisplayName("N24 전달 직전까지 담당 캡틴이고 ADMIN 이면 알림이 만들어진다")
    void ownerCaptainStillValidIsDelivered() {
        jdbc.update("UPDATE ACCOUNT SET SYSTEM_ROLE = 'ADMIN' WHERE ID = ?", CAPTAIN);
        publish(StudyApplicationSubmitted.of(601L, study.getId(), "업무 스터디", A, "닉"));

        delivery.deliver(only(WebNotificationType.STUDY_APPLICATION_RECEIVED).getId());

        assertThat(notifications.findAll())
                .filteredOn(n -> n.getType() == WebNotificationType.STUDY_APPLICATION_RECEIVED)
                .extracting(n -> n.getAccountId())
                .containsExactly(CAPTAIN);
    }

    @Test
    @DisplayName("N24 전달 직전에 담당 캡틴이 바뀌었거나 ADMIN 을 잃었으면 만들지 않는다")
    void ownerCaptainChangedBeforeDeliverySkips() {
        jdbc.update("UPDATE ACCOUNT SET SYSTEM_ROLE = 'ADMIN' WHERE ID = ?", CAPTAIN);
        publish(StudyApplicationSubmitted.of(602L, study.getId(), "업무 스터디", A, "닉"));
        publish(StudyApplicationSubmitted.of(603L, study.getId(), "업무 스터디", B, "닉"));
        List<WebNotificationDispatch> list = ofType(WebNotificationType.STUDY_APPLICATION_RECEIVED);
        assertThat(list).hasSize(2);

        // 602 는 담당이 바뀐 뒤, 603 은 ADMIN 권한을 잃은 뒤 전달한다
        jdbc.update("UPDATE STUDY SET OWNER_CAPTAIN_ID = ? WHERE ID = ?", D, study.getId());
        delivery.deliver(idOf(list, "application:602"));
        jdbc.update("UPDATE STUDY SET OWNER_CAPTAIN_ID = ? WHERE ID = ?", CAPTAIN, study.getId());
        jdbc.update("UPDATE ACCOUNT SET SYSTEM_ROLE = 'MEMBER' WHERE ID = ?", CAPTAIN);
        delivery.deliver(idOf(list, "application:603"));

        assertThat(notifications.findAll())
                .noneMatch(n -> n.getType() == WebNotificationType.STUDY_APPLICATION_RECEIVED);
    }

    @Test
    @DisplayName("N08 전달 직전에 반 자격을 잃은 사람(참여 중단)은 일정 알림에서 빠지고 남은 사람은 받는다")
    void scheduleNotificationDropsWhoLostEligibility() {
        StudyParticipant stays = participant(A);
        StudyParticipant leaves = participant(B);
        publish(
                new StudyMeetingsAdded(
                        EventMeta.now(CAPTAIN),
                        study.getId(),
                        group.getId(),
                        List.of(new MeetingSnapshot(9101L, GroupType.REGULAR, 1))));
        jdbc.update(
                "UPDATE STUDY_PARTICIPANT SET STATUS = 'WITHDRAWN' WHERE ID = ?", leaves.getId());

        delivery.deliver(only(WebNotificationType.MEETINGS_ADDED).getId());

        assertThat(notifications.findAll())
                .filteredOn(n -> n.getType() == WebNotificationType.MEETINGS_ADDED)
                .extracting(n -> n.getAccountId())
                .containsExactly(stays.getAccountId());
    }

    private Long idOf(List<WebNotificationDispatch> list, String sourceKey) {
        return list.stream()
                .filter(d -> d.getSourceKey().equals(sourceKey))
                .findFirst()
                .orElseThrow()
                .getId();
    }

    // ── 도우미 ───────────────────────────────────────────────────────────────

    private void publish(Object event) {
        tx.executeWithoutResult(status -> publisher.publishEvent(event));
    }

    private List<WebNotificationDispatch> ofType(WebNotificationType type) {
        return dispatches.findAll().stream().filter(d -> d.getType() == type).toList();
    }

    private WebNotificationDispatch only(WebNotificationType type) {
        List<WebNotificationDispatch> list = ofType(type);
        assertThat(list).as("%s 발생 건", type).hasSize(1);
        return list.get(0);
    }

    private List<Long> recipients(WebNotificationDispatch dispatch) {
        return jdbc.queryForList(
                "SELECT ACCOUNT_ID FROM WEB_NOTIFICATION_DISPATCH_RECIPIENT WHERE DISPATCH_ID = ?",
                Long.class,
                dispatch.getId());
    }

    private String recipientFields(WebNotificationDispatch dispatch, Long accountId) {
        return jdbc.queryForObject(
                "SELECT CAST(PAYLOAD AS VARCHAR) FROM WEB_NOTIFICATION_DISPATCH_RECIPIENT"
                        + " WHERE DISPATCH_ID = ? AND ACCOUNT_ID = ?",
                String.class,
                dispatch.getId(),
                accountId);
    }

    private StudyParticipant participant(Long accountId) {
        return participants.save(
                StudyParticipant.builder()
                        .accountId(accountId)
                        .studyGroupId(group.getId())
                        .studyId(study.getId())
                        .status(ParticipantStatus.ACTIVE)
                        .participantRole(ParticipantRole.MEMBER)
                        .joinedAt(Instant.now().minus(30, ChronoUnit.DAYS))
                        .build());
    }

    private StudyParticipantRoleChanged role(
            StudyParticipant participant, ParticipantRole previous, ParticipantRole next) {
        return new StudyParticipantRoleChanged(
                EventMeta.now(CAPTAIN),
                study.getId(),
                participant.getId(),
                participant.getAccountId(),
                previous,
                next);
    }

    private ClubEvent newEvent() {
        Instant start = Instant.now().plus(10, ChronoUnit.DAYS).truncatedTo(ChronoUnit.MINUTES);
        EventDraft draft =
                new EventDraft(
                        "행사 " + (++seq),
                        "요약",
                        "설명",
                        "Asia/Seoul",
                        start,
                        start.plus(2, ChronoUnit.HOURS),
                        start.minus(1, ChronoUnit.DAYS),
                        EventConfirmation.REVIEW,
                        List.of(
                                ChannelDraft.online(10, "https://meet.example.com/x"),
                                ChannelDraft.offline(10, "강남")),
                        List.of());
        return events.save(
                ClubEvent.publish(draft, CAPTAIN, UUID.randomUUID().toString(), Instant.now()));
    }

    private ClubEventRegistration registration(Long accountId, EventChannel channel) {
        return registrations.save(
                ClubEventRegistration.submit(
                        event.getId(),
                        accountId,
                        channel,
                        EventConfirmation.REVIEW,
                        "Asia/Seoul",
                        List.of(),
                        Map.of(),
                        UUID.randomUUID().toString()));
    }

    private void confirm(ClubEventRegistration registration) {
        registration.confirm(CAPTAIN, Instant.now());
        registrations.save(registration);
    }

    private ClubEventMail mail(
            ClubEventMailType type,
            ClubEventMailAudience audience,
            List<ClubEventMail.Recipient> recipients) {
        return mails.save(
                ClubEventMail.send(
                        event.getId(),
                        type,
                        audience,
                        new ClubEventMail.Rendered(
                                mailTemplateId, "제목", "본문", ClubEventMailFormat.HTML),
                        "",
                        "Asia/Seoul",
                        recipients,
                        CAPTAIN,
                        UUID.randomUUID().toString()));
    }
}
