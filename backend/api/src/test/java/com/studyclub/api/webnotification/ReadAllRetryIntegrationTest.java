package com.studyclub.api.webnotification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;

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
            "web-notification.launched-at=2020-01-01T00:00:00Z",
            "web-notification.poller.enabled=false",
            "web-notification.reconcile.enabled=false"
        })
class ReadAllRetryIntegrationTest {

    private static final Long ME = 7401L;

    @Autowired WebNotificationReadAllService readAll;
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
                .apply(any(), any(), any());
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
