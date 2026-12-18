package com.studyclub.api.webnotification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.study.StudyKind;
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
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 모두 읽음 2단계 실패 뒤 재시도 (specs/web-notification A42, 리뷰 #608 R23). 1단계 범위는 커밋돼 남고, 그 사이 복구 생성된 알림은
 * 재시도에 들어오지 않는다.
 */
@SpringBootTest(
        properties = {
            "spring.datasource.url=jdbc:h2:mem:web-notification-read-all-retry;MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000",
            "web-notification.enabled=true",
            "web-notification.poller.enabled=false",
            "web-notification.reconcile.enabled=false"
        })
class ReadAllRetryIntegrationTest {

    private static final Long ME = 7401L;

    @Autowired WebNotificationReadAllService readAll;
    @Autowired WebNotificationReadAllScopeService scopes;
    @Autowired WebNotificationRecorder recorder;
    @Autowired WebNotificationDeliveryService delivery;
    @Autowired WebNotificationRepository notifications;
    @Autowired WebNotificationDispatchRepository dispatches;
    @Autowired WebNotificationReadAllRepository readAlls;
    @Autowired TransactionTemplate tx;
    @Autowired JdbcTemplate jdbc;

    @MockitoBean WebNotificationDispatchNudger nudger;
    @MockitoSpyBean WebNotificationReadAllApplyService apply;

    @BeforeEach
    void setUp() {
        readAlls.deleteAll();
        notifications.deleteAll();
        dispatches.deleteAll();
        if (jdbc.queryForObject("SELECT COUNT(*) FROM ACCOUNT WHERE ID = ?", Integer.class, ME)
                == 0) {
            Timestamp ts = Timestamp.from(Instant.now());
            jdbc.update(
                    "INSERT INTO ACCOUNT (ID, EMAIL, NICKNAME, SYSTEM_ROLE, TIME_ZONE,"
                            + " ONBOARDING_COMPLETED_AT, CREATED_AT, UPDATED_AT)"
                            + " VALUES (?, ?, ?, 'MEMBER', 'Asia/Seoul', ?, ?, ?)",
                    ME,
                    "r" + ME + "@wn-readall.com",
                    "닉" + ME,
                    ts,
                    ts,
                    ts);
        }
    }

    @Test
    @DisplayName("A42 읽음 처리가 실패해도 첫 범위가 남고, 그 사이 복구 생성된 알림은 같은 키 재시도에서 읽지 않는다")
    void retryUsesFirstScope() {
        Instant earlier = Instant.now().minusSeconds(60).truncatedTo(ChronoUnit.MICROS);
        deliver("ra-first", earlier);
        String key = UUID.randomUUID().toString();

        doThrow(new IllegalStateException("강제 실패"))
                .doCallRealMethod()
                .when(apply)
                .apply(any(), any());
        assertThatThrownBy(() -> readAll.markAll(ME, key))
                .isInstanceOf(IllegalStateException.class);

        // 1단계 범위는 읽음 처리와 다른 트랜잭션이라 커밋돼 남는다
        assertThat(readAlls.count()).isEqualTo(1);
        assertThat(readOf("ra-first")).isFalse();

        // 그 사이 이전 시각(DELIVER_AT 이 asOf 이전)의 알림이 복구 생성됐다 — 새 행이라 ID 가 경계보다 크다
        deliver("ra-recovered", earlier.minusSeconds(30));

        readAll.markAll(ME, key);

        assertThat(readAlls.count()).isEqualTo(1);
        assertThat(readOf("ra-first")).isTrue();
        assertThat(readOf("ra-recovered")).isFalse();
    }

    @Test
    @DisplayName("A61 범위 확정 뒤 캡틴 권한을 잃으면 일반 알림과 운영 알림을 모두 그대로 둔다")
    void demotionBeforeApplyCancelsWholeBatch() {
        jdbc.update("UPDATE ACCOUNT SET SYSTEM_ROLE = 'ADMIN' WHERE ID = ?", ME);
        Instant now = WebNotificationAccess.now();
        deliver("ordinary", now.minusSeconds(60));
        notifications.save(
                WebNotification.deliver(
                        ME,
                        "application",
                        null,
                        NotificationSubject.study(1L, StudyKind.STUDY, "스터디", null, null),
                        new WebNotificationPayload.StudyApplicationReceived(5L),
                        null,
                        now.minusSeconds(30)));
        String key = UUID.randomUUID().toString();
        var scope = scopes.fix(ME, key, now);

        jdbc.update("UPDATE ACCOUNT SET SYSTEM_ROLE = 'MEMBER' WHERE ID = ?", ME);

        assertThatThrownBy(() -> apply.apply(ME, scope))
                .isInstanceOfSatisfying(
                        BusinessException.class,
                        e ->
                                assertThat(e.errorCode())
                                        .isEqualTo(ErrorCode.NOTIFICATION_READ_ALL_SCOPE_CHANGED));
        assertThat(notifications.findAll()).hasSize(2).noneMatch(WebNotification::isRead);
        assertThat(readAll.markAll(ME, UUID.randomUUID().toString()).updatedCount()).isEqualTo(1);
        assertThat(readOf("ordinary")).isTrue();
    }

    @Test
    @DisplayName("범위 확정 뒤 계정이 사라지면 기존 권한으로 읽음 처리를 진행하지 않는다")
    void accountMissingBeforeApplyIsUnauthorized() {
        var scope = scopes.fix(ME, UUID.randomUUID().toString(), WebNotificationAccess.now());
        jdbc.update("DELETE FROM ACCOUNT WHERE ID = ?", ME);

        assertThatThrownBy(() -> apply.apply(ME, scope))
                .isInstanceOfSatisfying(
                        BusinessException.class,
                        e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.UNAUTHORIZED));
    }

    @Test
    @DisplayName("A42 재시도할 때 이미 90일이 지난 알림은 첫 범위에 있어도 읽지 않는다")
    void retryExcludesNotificationsOutsideCurrentWindow() {
        Instant first = WebNotificationAccess.now().minusSeconds(60);
        deliver("aged-out", first.minus(90, ChronoUnit.DAYS).plusSeconds(30));
        deliver("still-visible", first.minusSeconds(10));
        String key = UUID.randomUUID().toString();
        scopes.fix(ME, key, first);

        var result = readAll.markAll(ME, key);

        assertThat(result.updatedCount()).isEqualTo(1);
        assertThat(readOf("aged-out")).isFalse();
        assertThat(readOf("still-visible")).isTrue();
    }

    private void deliver(String sourceKey, Instant occurredAt) {
        WebNotificationDispatch dispatch =
                WebNotificationDispatch.fixed(
                        sourceKey,
                        NotificationSubject.service(),
                        new WebNotificationPayload.NoFacts(WebNotificationType.WELCOME),
                        occurredAt,
                        Instant.now());
        dispatch.addRecipient(ME, Map.of());
        tx.execute(status -> recorder.record(dispatch));
        Long id =
                dispatches.findAll().stream()
                        .filter(d -> d.getSourceKey().equals(sourceKey))
                        .findFirst()
                        .orElseThrow()
                        .getId();
        delivery.deliver(id);
    }

    private boolean readOf(String sourceKey) {
        String dedup = WebNotification.dedupKeyOf(WebNotificationType.WELCOME, sourceKey);
        return notifications.findAll().stream()
                        .filter(n -> n.getDedupKey().equals(dedup))
                        .findFirst()
                        .orElseThrow()
                        .getReadAt()
                != null;
    }
}
