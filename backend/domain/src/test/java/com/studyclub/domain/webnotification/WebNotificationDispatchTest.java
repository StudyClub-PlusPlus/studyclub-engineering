package com.studyclub.domain.webnotification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.studyclub.domain.study.StudyKind;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class WebNotificationDispatchTest {

    private static final Instant NOW = Instant.parse("2026-12-08T00:00:00Z");
    private static final NotificationSubject SUBJECT =
            NotificationSubject.study(1L, StudyKind.STUDY, "스터디", 2L, "A반");

    private WebNotificationDispatch fixed() {
        return WebNotificationDispatch.fixed(
                "a1", SUBJECT, new WebNotificationPayload.StudyJoined(9L), NOW, NOW);
    }

    @Test
    @DisplayName("같은 계정은 수신자로 한 번만 담긴다 — 역할이 겹쳐도 알림은 계정당 1건")
    void recipientDeduplicated() {
        WebNotificationDispatch dispatch = fixed();
        dispatch.addRecipient(1L, Map.of());
        dispatch.addRecipient(1L, Map.of());
        dispatch.addRecipient(2L, Map.of("status", "LATE"));

        assertThat(dispatch.getRecipients()).hasSize(2);
        assertThat(dispatch.getRecipients().get(0).getPayload()).isNull();
    }

    @Test
    @DisplayName("전달 시점에 수신자를 계산하는 예약 건에는 수신자를 미리 담을 수 없다")
    void reservedRejectsRecipients() {
        WebNotificationDispatch reserved =
                WebNotificationDispatch.reserved(
                        "m1",
                        SUBJECT,
                        new WebNotificationPayload.StudyJoined(9L),
                        NOW.plus(Duration.ofHours(1)),
                        NOW);

        assertThatThrownBy(() -> reserved.addRecipient(1L, Map.of()))
                .isInstanceOf(IllegalStateException.class);
        assertThat(reserved.getNextAttemptAt()).isEqualTo(NOW.plus(Duration.ofHours(1)));
    }

    @Test
    @DisplayName("실패하면 2^시도 분 뒤로 미루고 5번째 실패에서 FAILED 가 되며 그때만 알람 대상이다")
    void failBackoffThenFailed() {
        WebNotificationDispatch dispatch = fixed();

        assertThat(dispatch.fail("RuntimeException", NOW)).isFalse();
        assertThat(dispatch.getNextAttemptAt()).isEqualTo(NOW.plus(Duration.ofMinutes(2)));
        dispatch.fail("RuntimeException", NOW);
        dispatch.fail("RuntimeException", NOW);
        assertThat(dispatch.getNextAttemptAt()).isEqualTo(NOW.plus(Duration.ofMinutes(8)));
        dispatch.fail("RuntimeException", NOW);

        assertThat(dispatch.fail("RuntimeException", NOW)).isTrue();
        assertThat(dispatch.getStatus()).isEqualTo(DispatchStatus.FAILED);
        assertThat(dispatch.getLastError()).isEqualTo("RuntimeException");
    }

    @Test
    @DisplayName("선점은 5분이 지나면 만료되어 폴러가 다시 집을 수 있다")
    void claimExpiresAfterFiveMinutes() {
        WebNotificationDispatch dispatch = fixed();
        dispatch.claim(NOW);

        assertThat(dispatch.isClaimable(NOW.plus(Duration.ofMinutes(4)))).isFalse();
        assertThat(dispatch.isClaimable(NOW.plus(Duration.ofMinutes(5)))).isTrue();
    }

    @Test
    @DisplayName("끝난 발생 건은 시각을 바꾸거나 취소할 수 없다")
    void doneCannotBeRescheduledOrCancelled() {
        WebNotificationDispatch dispatch = fixed();
        dispatch.complete(NOW);

        assertThatThrownBy(() -> dispatch.reschedule(NOW.plusSeconds(1)))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> dispatch.cancel(NOW)).isInstanceOf(IllegalStateException.class);
    }
}
