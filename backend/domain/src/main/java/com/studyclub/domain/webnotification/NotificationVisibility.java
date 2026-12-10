package com.studyclub.domain.webnotification;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.account.SystemRole;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Objects;

/**
 * 「조회 가능한 알림」 판정 하나. 목록 · 개수 · 원문 · 읽음 · 모두 읽음이 모두 이 값으로 같은 규칙을 쓴다.
 *
 * <p>조회 가능 = 노출 창 안({@code deliverAt > at − 90일}, {@code deliverAt ≤ at}, {@code expiresAt > at}) +
 * 역할 범위 안. 정확히 90일이 되는 순간부터 제외한다. 역할은 JWT 에 없어서 요청마다 계정에서 다시 읽어 넘긴다.
 */
public final class NotificationVisibility {

    /** 알림이 목록에 보이는 기간. */
    public static final Duration EXPOSURE = Duration.ofDays(90);

    private final boolean includesManagement;
    private final Instant at;

    private NotificationVisibility(boolean includesManagement, Instant at) {
        this.includesManagement = includesManagement;
        this.at = Objects.requireNonNull(at, "at");
    }

    public static NotificationVisibility of(SystemRole role, Instant at) {
        return new NotificationVisibility(role == SystemRole.ADMIN, at);
    }

    /** 이미 정해 둔 역할 범위로 만든다(모두 읽음 재시도처럼 저장된 범위를 다시 쓸 때). */
    public static NotificationVisibility of(boolean includesManagement, Instant at) {
        return new NotificationVisibility(includesManagement, at);
    }

    public boolean includesManagement() {
        return includesManagement;
    }

    /** 이 사용자에게 보일 종류. 선언 순서 고정. */
    public List<WebNotificationCategory> categories() {
        return includesManagement
                ? WebNotificationCategory.ALL
                : WebNotificationCategory.WITHOUT_MANAGEMENT;
    }

    public Instant at() {
        return at;
    }

    /** 노출 창의 하한(포함하지 않는다). */
    public Instant windowStart() {
        return at.minus(EXPOSURE);
    }

    public boolean allows(WebNotificationCategory category) {
        return category != WebNotificationCategory.MANAGEMENT || includesManagement;
    }

    /**
     * 요청한 종류를 조회 범위로 바꾼다. 없으면 보일 수 있는 전체 종류, 있는데 볼 수 없는 종류면 403.
     *
     * @throws BusinessException {@code NOTIFICATION_CATEGORY_NOT_ALLOWED}
     */
    public List<WebNotificationCategory> scopeOf(WebNotificationCategory requested) {
        if (requested == null) {
            return categories();
        }
        if (!allows(requested)) {
            throw new BusinessException(
                    ErrorCode.NOTIFICATION_CATEGORY_NOT_ALLOWED, "볼 수 없는 알림 종류입니다.");
        }
        return List.of(requested);
    }

    /** 노출 창과 역할 범위를 모두 만족하는가. 소유 계정 확인은 쿼리(`ACCOUNT_ID`)가 한다. */
    public boolean isVisible(WebNotification notification) {
        Instant deliverAt = notification.getDeliverAt();
        return deliverAt.isAfter(windowStart())
                && !deliverAt.isAfter(at)
                && notification.getExpiresAt().isAfter(at)
                && allows(notification.getCategory());
    }
}
