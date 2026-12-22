package com.studyclub.api.webnotification;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.webnotification.WebNotificationRepository;
import java.time.Instant;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 스냅샷 경계 잡기. 계정 행을 {@code FOR UPDATE} 로 잠그면 그 계정에 알림을 넣는 중인 전달 트랜잭션(계정 행 {@code FOR SHARE})이 커밋될
 * 때까지 기다린다. 잠금을 쥔 채 {@code MAX(ID)} 를 읽으면 「그 순간 이미 커밋돼 있던 행」이 {@code ID ≤ snapshotMaxId} 로 갈린다.
 *
 * <p>목록 첫 페이지와 모두 읽음 첫 시도가 같은 메서드를 쓴다.
 */
@Component
class WebNotificationSnapshots {

    private final AccountRepository accountRepository;
    private final WebNotificationRepository notifications;

    WebNotificationSnapshots(
            AccountRepository accountRepository, WebNotificationRepository notifications) {
        this.accountRepository = accountRepository;
        this.notifications = notifications;
    }

    record Snapshot(Instant at, long maxId, SystemRole role) {}

    @Transactional
    Snapshot capture(Long accountId, Instant now) {
        SystemRole role =
                accountRepository
                        .findByIdForUpdate(accountId)
                        .orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED))
                        .getSystemRole();
        return new Snapshot(now, notifications.maxIdOf(accountId), role);
    }

    /** 이미 잠금을 쥔 트랜잭션 안에서 역할만 다시 읽을 때. */
    SystemRole roleOf(Long accountId) {
        return accountRepository
                .findById(accountId)
                .orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED))
                .getSystemRole();
    }
}
