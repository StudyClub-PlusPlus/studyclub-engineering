package com.studyclub.api.webnotification;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.api.auth.AccountDeletionService;
import com.studyclub.api.cleanup.CleanupResult;
import com.studyclub.domain.account.LeaveReason;
import com.studyclub.domain.study.StudyKind;
import com.studyclub.domain.webnotification.NotificationSubject;
import com.studyclub.domain.webnotification.WebNotification;
import com.studyclub.domain.webnotification.WebNotificationDispatch;
import com.studyclub.domain.webnotification.WebNotificationDispatchRepository;
import com.studyclub.domain.webnotification.WebNotificationPayload;
import com.studyclub.domain.webnotification.WebNotificationReadAll;
import com.studyclub.domain.webnotification.WebNotificationReadAllRepository;
import com.studyclub.domain.webnotification.WebNotificationRepository;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

/** 일일 정리와 회원 탈퇴가 웹 알림 데이터를 규칙대로 지우는지 본다 (specs/web-notification 「보관 · 탈퇴 · 출시」). */
@SpringBootTest(
        properties =
                "spring.datasource.url=jdbc:h2:mem:web-notification-retention;MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000")
class WebNotificationRetentionIntegrationTest {

    private static final Long ME = 7201L;
    private static final Long OTHER = 7202L;

    @Autowired WebNotificationRetentionService retention;
    @Autowired AccountDeletionService accountDeletion;
    @Autowired WebNotificationRepository notifications;
    @Autowired WebNotificationDispatchRepository dispatches;
    @Autowired WebNotificationReadAllRepository readAlls;
    @Autowired JdbcTemplate jdbc;

    private final Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
    private int seq;

    @BeforeEach
    void setUp() {
        readAlls.deleteAll();
        dispatches.deleteAll();
        notifications.deleteAll();
        for (Long id : new Long[] {ME, OTHER}) {
            if (jdbc.queryForObject("SELECT COUNT(*) FROM ACCOUNT WHERE ID = ?", Integer.class, id)
                    == 0) {
                Timestamp ts = Timestamp.from(now);
                jdbc.update(
                        "INSERT INTO ACCOUNT (ID, EMAIL, NICKNAME, SYSTEM_ROLE, TIME_ZONE,"
                                + " ONBOARDING_COMPLETED_AT, CREATED_AT, UPDATED_AT)"
                                + " VALUES (?, ?, ?, 'MEMBER', 'Asia/Seoul', ?, ?, ?)",
                        id,
                        "u" + id + "@wn-retention.com",
                        "닉" + id,
                        ts,
                        ts,
                        ts);
            }
        }
    }

    @Test
    @DisplayName("일일 정리는 만료 알림 · 오래된 끝난 발생 건 · 하루 지난 범위만 지우고 나머지는 둔다")
    void cleanUpDeletesOnlyExpired() {
        WebNotification expired = joined(ME, now.minus(Duration.ofDays(366)));
        WebNotification alive = joined(ME, now.minus(Duration.ofDays(100)));
        WebNotificationDispatch oldDone = dispatch(now.minus(Duration.ofDays(31)), true);
        WebNotificationDispatch recentDone = dispatch(now.minus(Duration.ofDays(1)), true);
        WebNotificationDispatch oldFailedNotYet = dispatch(now.minus(Duration.ofDays(100)), false);
        readAlls.save(
                WebNotificationReadAll.fix(
                        ME, "33333333-3333-4333-8333-333333333333", now, 0, false));
        jdbc.update(
                "UPDATE WEB_NOTIFICATION_READ_ALL SET CREATED_AT = ?",
                Timestamp.from(now.minus(Duration.ofDays(2))));

        CleanupResult result = retention.cleanUp(now);

        assertThat(result.failed()).isZero();
        assertThat(notifications.existsById(expired.getId())).isFalse();
        assertThat(notifications.existsById(alive.getId())).isTrue();
        assertThat(dispatches.existsById(oldDone.getId())).isFalse();
        assertThat(dispatches.existsById(recentDone.getId())).isTrue();
        assertThat(dispatches.existsById(oldFailedNotYet.getId())).isTrue();
        assertThat(readAlls.count()).isZero();
    }

    @Test
    @DisplayName("회원 탈퇴는 그 계정의 알림 · 대기 수신자 · 모두 읽음 범위를 지우고 다른 회원 것은 둔다")
    void withdrawalRemovesPersonalData() {
        joined(ME, now.minusSeconds(10));
        WebNotification others = joined(OTHER, now.minusSeconds(10));
        WebNotificationDispatch dispatch = dispatch(now, false);
        dispatch.addRecipient(ME, Map.of());
        dispatch.addRecipient(OTHER, Map.of());
        dispatches.save(dispatch);
        readAlls.save(
                WebNotificationReadAll.fix(
                        ME, "44444444-4444-4444-8444-444444444444", now, 0, false));

        accountDeletion.deleteAccount(ME, LeaveReason.values()[0]);

        assertThat(notifications.findAll())
                .extracting(WebNotification::getId)
                .containsExactly(others.getId());
        assertThat(readAlls.count()).isZero();
        Integer recipients =
                jdbc.queryForObject(
                        "SELECT COUNT(*) FROM WEB_NOTIFICATION_DISPATCH_RECIPIENT WHERE ACCOUNT_ID = ?",
                        Integer.class,
                        ME);
        assertThat(recipients).isZero();
        assertThat(
                        jdbc.queryForObject(
                                "SELECT COUNT(*) FROM WEB_NOTIFICATION_DISPATCH_RECIPIENT WHERE ACCOUNT_ID = ?",
                                Integer.class,
                                OTHER))
                .isEqualTo(1);
    }

    private WebNotification joined(Long accountId, Instant deliverAt) {
        return notifications.save(
                WebNotification.deliver(
                        accountId,
                        "r-" + (++seq),
                        null,
                        NotificationSubject.study(1L, StudyKind.STUDY, "스터디", 2L, "A반"),
                        new WebNotificationPayload.StudyJoined(1L),
                        null,
                        deliverAt));
    }

    private WebNotificationDispatch dispatch(Instant updatedAt, boolean done) {
        WebNotificationDispatch dispatch =
                WebNotificationDispatch.fixed(
                        "d-" + (++seq),
                        NotificationSubject.study(1L, StudyKind.STUDY, "스터디", 2L, "A반"),
                        new WebNotificationPayload.StudyJoined(1L),
                        updatedAt,
                        updatedAt);
        if (done) {
            dispatch.complete(updatedAt);
        } else {
            for (int i = 0; i < WebNotificationDispatch.MAX_ATTEMPTS; i++) {
                dispatch.fail("RuntimeException", updatedAt);
            }
        }
        dispatch = dispatches.saveAndFlush(dispatch);
        jdbc.update(
                "UPDATE WEB_NOTIFICATION_DISPATCH SET UPDATED_AT = ? WHERE ID = ?",
                Timestamp.from(updatedAt),
                dispatch.getId());
        return dispatch;
    }
}
