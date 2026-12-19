package com.studyclub.domain.webnotification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.study.StudyKind;
import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class NotificationVisibilityTest {

    private static final Instant NOW = Instant.parse("2026-12-08T00:00:00Z");

    private WebNotification at(
            Instant deliverAt, WebNotificationPayload facts, NotificationSubject s) {
        return WebNotification.deliver(
                1L, "k" + deliverAt.toEpochMilli(), null, s, facts, null, deliverAt);
    }

    private WebNotification joined(Instant deliverAt) {
        return at(
                deliverAt,
                new WebNotificationPayload.StudyJoined(9L),
                NotificationSubject.study(1L, StudyKind.STUDY, "스터디", 2L, "A반"));
    }

    @Test
    @DisplayName("정확히 90일이 되는 순간부터 목록에서 빠진다")
    void exactly90DaysIsExcluded() {
        NotificationVisibility v = NotificationVisibility.of(SystemRole.MEMBER, NOW);

        assertThat(v.isVisible(joined(NOW.minus(Duration.ofDays(90))))).isFalse();
        assertThat(v.isVisible(joined(NOW.minus(Duration.ofDays(90)).plusMillis(1)))).isTrue();
    }

    @Test
    @DisplayName("아직 오지 않은 발생 시각은 보이지 않는다")
    void futureDeliverAtHidden() {
        NotificationVisibility v = NotificationVisibility.of(SystemRole.MEMBER, NOW);

        assertThat(v.isVisible(joined(NOW.plusSeconds(1)))).isFalse();
        assertThat(v.isVisible(joined(NOW))).isTrue();
    }

    @Test
    @DisplayName("운영 알림은 캡틴(ADMIN)에게만 보인다")
    void managementOnlyForAdmin() {
        WebNotification n24 =
                at(
                        NOW.minusSeconds(60),
                        new WebNotificationPayload.StudyApplicationReceived(3L),
                        NotificationSubject.study(1L, StudyKind.STUDY, "스터디", null, null));

        assertThat(NotificationVisibility.of(SystemRole.ADMIN, NOW).isVisible(n24)).isTrue();
        assertThat(NotificationVisibility.of(SystemRole.MEMBER, NOW).isVisible(n24)).isFalse();
    }

    @Test
    @DisplayName("크루가 운영 종류를 직접 요청하면 403 코드로 거절한다")
    void memberRequestingManagementRejected() {
        NotificationVisibility v = NotificationVisibility.of(SystemRole.MEMBER, NOW);

        assertThatThrownBy(() -> v.scopeOf(WebNotificationCategory.MANAGEMENT))
                .isInstanceOfSatisfying(
                        BusinessException.class,
                        e ->
                                assertThat(e.errorCode())
                                        .isEqualTo(ErrorCode.NOTIFICATION_CATEGORY_NOT_ALLOWED));
        assertThat(v.scopeOf(null)).doesNotContain(WebNotificationCategory.MANAGEMENT);
        assertThat(NotificationVisibility.of(SystemRole.ADMIN, NOW).scopeOf(null))
                .contains(WebNotificationCategory.MANAGEMENT);
    }
}
