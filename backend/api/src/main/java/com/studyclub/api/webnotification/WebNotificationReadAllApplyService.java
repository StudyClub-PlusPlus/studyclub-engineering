package com.studyclub.api.webnotification;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.webnotification.NotificationVisibility;
import com.studyclub.domain.webnotification.WebNotificationRepository;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** 모두 읽음 2단계 — 고정된 범위 안의 미읽음을 {@code asOf} 시각으로 읽음 처리한다. 지우는 것은 없다. */
@Component
class WebNotificationReadAllApplyService {

    private final AccountRepository accounts;
    private final WebNotificationRepository notifications;

    WebNotificationReadAllApplyService(
            AccountRepository accounts, WebNotificationRepository notifications) {
        this.accounts = accounts;
        this.notifications = notifications;
    }

    @Transactional
    int apply(Long accountId, WebNotificationReadAllScopeService.Scope scope) {
        // 범위 확정 트랜잭션의 잠금은 이미 풀렸다. 재검증과 UPDATE 사이의 권한 변경도 막는다.
        var account =
                accounts.findByIdForShare(accountId)
                        .orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED));
        NotificationVisibility visibility =
                NotificationVisibility.of(account.getSystemRole(), WebNotificationAccess.now());
        if (visibility.includesManagement() != scope.includesManagement()) {
            throw new BusinessException(ErrorCode.NOTIFICATION_READ_ALL_SCOPE_CHANGED);
        }
        return notifications.markAllRead(
                accountId,
                scope.snapshotMaxId(),
                scope.asOf(),
                visibility.windowStart(),
                visibility.at(),
                visibility.categories());
    }
}
