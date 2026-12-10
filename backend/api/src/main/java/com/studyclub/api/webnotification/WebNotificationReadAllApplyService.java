package com.studyclub.api.webnotification;

import com.studyclub.domain.webnotification.NotificationVisibility;
import com.studyclub.domain.webnotification.WebNotificationRepository;
import java.time.Instant;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** 모두 읽음 2단계 — 고정된 범위 안의 미읽음을 {@code asOf} 시각으로 읽음 처리한다. 지우는 것은 없다. */
@Component
class WebNotificationReadAllApplyService {

    private final WebNotificationRepository notifications;

    WebNotificationReadAllApplyService(WebNotificationRepository notifications) {
        this.notifications = notifications;
    }

    @Transactional
    int apply(Long accountId, WebNotificationReadAllScopeService.Scope scope, Instant now) {
        NotificationVisibility visibility =
                NotificationVisibility.of(scope.includesManagement(), scope.asOf());
        return notifications.markAllRead(
                accountId,
                scope.snapshotMaxId(),
                scope.asOf(),
                visibility.windowStart(),
                now,
                visibility.categories());
    }
}
