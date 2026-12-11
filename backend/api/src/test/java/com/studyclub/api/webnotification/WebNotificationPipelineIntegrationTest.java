package com.studyclub.api.webnotification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import com.studyclub.api.ops.OpsAlertNotifier;
import com.studyclub.domain.account.UserRegisteredEvent;
import com.studyclub.domain.webnotification.DispatchStatus;
import com.studyclub.domain.webnotification.NotificationSubject;
import com.studyclub.domain.webnotification.WebNotification;
import com.studyclub.domain.webnotification.WebNotificationDispatch;
import com.studyclub.domain.webnotification.WebNotificationDispatchRepository;
import com.studyclub.domain.webnotification.WebNotificationPayload;
import com.studyclub.domain.webnotification.WebNotificationReadAllRepository;
import com.studyclub.domain.webnotification.WebNotificationRepository;
import com.studyclub.domain.webnotification.WebNotificationType;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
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
 * 발생 건 아웃박스 → 알림 행 전달 (specs/web-notification 「생성 규칙」). 업무 트랜잭션과 함께 커밋·롤백되는지, 재처리가 누락분만 보충하는지, 탈퇴한
 * 회원은 건너뛰는지, 5번 실패하면 FAILED 와 운영 알람이 가는지, 출시 전에는 아무것도 만들지 않는지를 본다.
 */
@SpringBootTest(
        properties = {
            "spring.datasource.url=jdbc:h2:mem:web-notification-pipeline;MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000",
            "web-notification.launched-at=2020-01-01T00:00:00Z",
            "web-notification.poller.enabled=false",
            "web-notification.reconcile.enabled=false"
        })
class WebNotificationPipelineIntegrationTest {

    private static final Long ME = 7301L;
    private static final Long OTHER = 7302L;
    private static final Long GONE = 7399L;

    @Autowired WebNotificationRecorder recorder;
    @Autowired WebNotificationDeliveryService delivery;
    @Autowired WebNotificationReconcileService reconcile;
    @Autowired WebNotificationRepository notifications;
    @Autowired WebNotificationDispatchRepository dispatches;
    @Autowired WebNotificationReadAllRepository readAlls;
    @Autowired ApplicationEventPublisher publisher;
    @Autowired TransactionTemplate tx;
    @Autowired JdbcTemplate jdbc;

    @MockitoBean OpsAlertNotifier ops;
    // 커밋 뒤 깨우기는 목으로 두고 전달은 테스트가 직접 부른다 — 비동기와 경주하지 않게
    @MockitoBean WebNotificationDispatchNudger nudger;

    private int seq;

    @BeforeEach
    void setUp() {
        readAlls.deleteAll();
        notifications.deleteAll();
        dispatches.deleteAll();
        for (Long id : new Long[] {ME, OTHER}) {
            if (jdbc.queryForObject("SELECT COUNT(*) FROM ACCOUNT WHERE ID = ?", Integer.class, id)
                    == 0) {
                Timestamp ts = Timestamp.from(Instant.now());
                jdbc.update(
                        "INSERT INTO ACCOUNT (ID, EMAIL, NICKNAME, SYSTEM_ROLE, TIME_ZONE,"
                                + " ONBOARDING_COMPLETED_AT, CREATED_AT, UPDATED_AT)"
                                + " VALUES (?, ?, ?, 'MEMBER', 'Asia/Seoul', ?, ?, ?)",
                        id,
                        "p" + id + "@wn-pipeline.com",
                        "닉" + id,
                        ts,
                        ts,
                        ts);
            }
        }
    }

    @Test
    @DisplayName("성공 - 커밋된 발생 건은 수신자마다 알림 행이 되고, 재처리는 같은 행을 다시 만들지 않는다")
    void deliversAndIsIdempotent() {
        WebNotificationDispatch dispatch = welcome("account-1", ME, OTHER, GONE);
        Long id = commit(dispatch);

        delivery.deliver(id);
        assertThat(dispatches.findById(id).orElseThrow().getLastError()).as("전달 오류").isNull();

        // 탈퇴한(없는) 계정은 건너뛰고 나머지만 만든다. 발생 시각은 발생 건의 값 그대로다
        assertThat(notifications.findAll())
                .extracting(WebNotification::getAccountId)
                .containsExactlyInAnyOrder(ME, OTHER);
        assertThat(dispatches.findById(id).orElseThrow().getStatus())
                .isEqualTo(DispatchStatus.DONE);

        // 다시 PENDING 으로 되돌려도(운영자 재처리) 이미 만든 행은 건너뛴다
        jdbc.update(
                "UPDATE WEB_NOTIFICATION_DISPATCH SET STATUS = 'PENDING', NEXT_ATTEMPT_AT = ?"
                        + " WHERE ID = ?",
                Timestamp.from(Instant.now().minusSeconds(1)),
                id);
        notifications.deleteAll(
                notifications.findAll().stream()
                        .filter(n -> n.getAccountId().equals(OTHER))
                        .toList());
        delivery.deliver(id);

        assertThat(notifications.findAll())
                .extracting(WebNotification::getAccountId)
                .containsExactlyInAnyOrder(ME, OTHER);
    }

    @Test
    @DisplayName("수신자가 100명을 넘어 여러 덩어리로 나뉘어도 뒤쪽 수신자까지 빠짐없이 만든다")
    void deliversAcrossChunks() {
        WebNotificationDispatch dispatch = welcome("account-chunks");
        for (long id = 7500; id < 7500 + 105; id++) {
            dispatch.addRecipient(id, Map.of()); // 없는 계정 — 건너뛰어진다
        }
        dispatch.addRecipient(ME, Map.of());
        dispatch.addRecipient(OTHER, Map.of());
        Long id = commit(dispatch);

        delivery.deliver(id);

        assertThat(notifications.findAll())
                .extracting(WebNotification::getAccountId)
                .containsExactlyInAnyOrder(ME, OTHER);
        assertThat(dispatches.findById(id).orElseThrow().getStatus())
                .isEqualTo(DispatchStatus.DONE);
    }

    @Test
    @DisplayName("업무 트랜잭션이 롤백되면 발생 건도 없고, 커밋되면 커밋 뒤 비동기로 알림이 생긴다")
    void followsBusinessTransaction() {
        assertThatThrownBy(
                        () ->
                                tx.executeWithoutResult(
                                        status -> {
                                            publisher.publishEvent(UserRegisteredEvent.of(ME));
                                            throw new IllegalStateException("업무 실패");
                                        }))
                .isInstanceOf(IllegalStateException.class);
        assertThat(dispatches.count()).isZero();
        verify(nudger, never()).deliver(any());

        tx.executeWithoutResult(status -> publisher.publishEvent(UserRegisteredEvent.of(OTHER)));

        Long dispatchId = dispatches.findAll().get(0).getId();
        verify(nudger).deliver(dispatchId);
        delivery.deliver(dispatchId);
        WebNotification created = notifications.findAll().get(0);
        assertThat(created.getType()).isEqualTo(WebNotificationType.WELCOME);
        assertThat(created.getAccountId()).isEqualTo(OTHER);
        assertThat(created.subject()).containsEntry("kind", "SERVICE");
    }

    @Test
    @DisplayName("같은 발생 건 식별자는 한 번만 저장한다 — 이벤트가 두 번 와도 발생 건은 하나")
    void sameSourceSavedOnce() {
        commit(welcome("account-dup", ME));
        boolean second = recordInTx(welcome("account-dup", ME));

        assertThat(second).isFalse();
        assertThat(dispatches.count()).isEqualTo(1);
    }

    @Test
    @DisplayName("폴러 후보는 다른 곳이 선점 중인 건을 빼고, 선점이 만료되면 다시 담는다 (리뷰 #608 R11)")
    void dueCandidatesSkipClaimedUntilExpired() {
        Long id = commit(welcome("account-claimed", ME));
        Instant now = Instant.now().plusSeconds(1);
        Instant expiredBefore = now.minus(WebNotificationDispatch.CLAIM_TTL);
        org.springframework.data.domain.PageRequest page =
                org.springframework.data.domain.PageRequest.of(0, 100);
        assertThat(dispatches.findDueIds(now, expiredBefore, page)).contains(id);

        Integer claimed = tx.execute(status -> dispatches.claim(id, now, expiredBefore));
        assertThat(claimed).isEqualTo(1);
        assertThat(dispatches.findDueIds(now, expiredBefore, page)).doesNotContain(id);

        Instant later = now.plus(WebNotificationDispatch.CLAIM_TTL).plusSeconds(1);
        assertThat(
                        dispatches.findDueIds(
                                later, later.minus(WebNotificationDispatch.CLAIM_TTL), page))
                .contains(id);
    }

    @Test
    @DisplayName("출시 기준 이전 사건은 발생 건을 만들지 않는다")
    void beforeLaunchIgnored() {
        WebNotificationDispatch old =
                WebNotificationDispatch.fixed(
                        "account-old",
                        NotificationSubject.service(),
                        new WebNotificationPayload.NoFacts(WebNotificationType.WELCOME),
                        Instant.parse("2019-12-31T23:59:59Z"),
                        Instant.now());
        old.addRecipient(ME, Map.of());

        assertThat(recordInTx(old)).isFalse();
        assertThat(dispatches.count()).isZero();
    }

    @Test
    @DisplayName("전달이 5번 실패하면 FAILED 가 되고 운영 알람은 그때 한 번만 간다")
    void failsFiveTimesThenAlerts() {
        // 존재하지 않는 행사 취소(N21)는 정상이다 — 실패를 만들려고 수신자 payload 를 깨뜨린다
        WebNotificationDispatch dispatch = welcome("account-fail", ME);
        Long id = commit(dispatch);
        jdbc.update(
                "UPDATE WEB_NOTIFICATION_DISPATCH SET TYPE = 'STUDY_NOTICE', PAYLOAD = ? FORMAT JSON WHERE ID = ?",
                "{\"subject\":{\"kind\":\"SERVICE\"}}",
                id);

        for (int attempt = 1; attempt <= WebNotificationDispatch.MAX_ATTEMPTS; attempt++) {
            jdbc.update(
                    "UPDATE WEB_NOTIFICATION_DISPATCH SET NEXT_ATTEMPT_AT = ?, LOCKED_AT = NULL WHERE ID = ?",
                    Timestamp.from(Instant.now().minusSeconds(1)),
                    id);
            delivery.deliver(id);
            if (attempt < WebNotificationDispatch.MAX_ATTEMPTS) {
                verify(ops, never()).send(any(), any(), any());
            }
        }

        WebNotificationDispatch failed = dispatches.findById(id).orElseThrow();
        assertThat(failed.getStatus()).isEqualTo(DispatchStatus.FAILED);
        assertThat(failed.getLastError()).isNotBlank();
        verify(ops).send(eq(OpsAlertNotifier.Level.ERROR), eq("웹 알림 생성 실패"), any());
    }

    @Test
    @DisplayName("행사 취소 알림은 이미 접수된 본인 취소메일이 있으면 만들 때 잇고, 나중에 접수돼도 보정이 잇는다")
    void cancellationLinksMail() {
        Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        long eventId = 880001L;
        long mailId = insertCancellationMail(eventId, ME, now);

        WebNotificationDispatch cancelled = cancelled(eventId, "event:" + eventId, now, ME, OTHER);
        delivery.deliver(commit(cancelled));

        WebNotification mine = byAccount(ME);
        WebNotification theirs = byAccount(OTHER);
        assertThat(mine.getContentId()).isEqualTo(mailId);
        assertThat(theirs.getContentId()).isNull();

        // 뒤늦게 접수된 취소메일 — 보정이 연결하고, 이미 연결된 쪽은 덮어쓰지 않는다
        long later = insertCancellationMail(eventId, OTHER, now.plusSeconds(5));
        int linked = reconcile.linkCancellationMails(now.plusSeconds(10));

        assertThat(linked).isEqualTo(1);
        assertThat(byAccount(OTHER).getContentId()).isEqualTo(later);
        assertThat(byAccount(OTHER).getDeliverAt()).isEqualTo(theirs.getDeliverAt());
        assertThat(byAccount(ME).getContentId()).isEqualTo(mailId);
    }

    private WebNotification byAccount(Long accountId) {
        return notifications.findAll().stream()
                .filter(n -> n.getAccountId().equals(accountId))
                .findFirst()
                .orElseThrow();
    }

    private WebNotificationDispatch welcome(String sourceKey, Long... accounts) {
        WebNotificationDispatch dispatch =
                WebNotificationDispatch.fixed(
                        sourceKey,
                        NotificationSubject.service(),
                        new WebNotificationPayload.NoFacts(WebNotificationType.WELCOME),
                        Instant.now().truncatedTo(ChronoUnit.MICROS),
                        Instant.now());
        for (Long account : accounts) {
            dispatch.addRecipient(account, Map.of());
        }
        return dispatch;
    }

    private WebNotificationDispatch cancelled(
            long eventId, String sourceKey, Instant at, Long... accounts) {
        WebNotificationDispatch dispatch =
                WebNotificationDispatch.fixed(
                        sourceKey,
                        NotificationSubject.event(eventId, "특강"),
                        new WebNotificationPayload.NoFacts(WebNotificationType.EVENT_CANCELLED),
                        at,
                        at);
        for (Long account : accounts) {
            dispatch.addRecipient(account, Map.of());
        }
        return dispatch;
    }

    private Long commit(WebNotificationDispatch dispatch) {
        recordInTx(dispatch);
        return dispatches.findAll().stream()
                .filter(d -> d.getSourceKey().equals(dispatch.getSourceKey()))
                .findFirst()
                .orElseThrow()
                .getId();
    }

    private boolean recordInTx(WebNotificationDispatch dispatch) {
        Boolean saved = tx.execute(status -> recorder.record(dispatch));
        return Boolean.TRUE.equals(saved);
    }

    private long insertCancellationMail(long eventId, Long recipient, Instant at) {
        Timestamp ts = Timestamp.from(at);
        long id = 990000L + (++seq);
        jdbc.update(
                "INSERT INTO EVENT_MAIL (ID, CLUB_EVENT_ID, TYPE, AUDIENCE, TEMPLATE_ID, SUBJECT, BODY,"
                        + " FORMAT, NOTICE, DISPLAY_TIME_ZONE, RECIPIENT_COUNT, SENDER_ACCOUNT_ID,"
                        + " IDEMPOTENCY_KEY, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, 'CANCELLATION', 'CANCELLED_ACTIVE', 1, '제목', '본문',"
                        + " 'TEXT', '', 'Asia/Seoul', 1, ?, ?, ?, ?)",
                id,
                eventId,
                ME,
                "00000000-0000-4000-8000-" + String.format("%012d", id),
                ts,
                ts);
        jdbc.update(
                "INSERT INTO EVENT_MAIL_RECIPIENT (EVENT_MAIL_ID, ACCOUNT_ID, REGISTRATION_ID, CHANNEL,"
                        + " CREATED_AT, UPDATED_AT) VALUES (?, ?, 1, 'ONLINE', ?, ?)",
                id,
                recipient,
                ts,
                ts);
        return id;
    }
}
