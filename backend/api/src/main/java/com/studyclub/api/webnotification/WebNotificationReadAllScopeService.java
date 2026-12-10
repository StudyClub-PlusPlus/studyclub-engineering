package com.studyclub.api.webnotification;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.webnotification.WebNotificationReadAll;
import com.studyclub.domain.webnotification.WebNotificationReadAllRepository;
import java.time.Instant;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** 모두 읽음 1단계 — 처리 범위를 읽음 처리와 <b>다른 트랜잭션</b>으로 먼저 커밋해 고정한다. 읽음 처리가 실패해도 같은 키 재시도는 이 범위만 다시 적용한다. */
@Component
class WebNotificationReadAllScopeService {

    /** 고정된 처리 범위. */
    record Scope(Instant asOf, long snapshotMaxId, boolean includesManagement) {}

    private final WebNotificationReadAllRepository readAlls;
    private final WebNotificationSnapshots snapshots;

    WebNotificationReadAllScopeService(
            WebNotificationReadAllRepository readAlls, WebNotificationSnapshots snapshots) {
        this.readAlls = readAlls;
        this.snapshots = snapshots;
    }

    /**
     * 같은 키 두 요청이 동시에 오면 유일 제약 위반으로 이 트랜잭션이 롤백된다 — 호출자가 한 번 다시 부르면 저장된 범위를 읽는다.
     *
     * @throws BusinessException 저장된 역할 범위가 지금과 다르면 {@code NOTIFICATION_READ_ALL_SCOPE_CHANGED}
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    Scope fix(Long accountId, String idempotencyKey, Instant now) {
        var existing = readAlls.findByAccountIdAndIdempotencyKey(accountId, idempotencyKey);
        if (existing.isPresent()) {
            WebNotificationReadAll saved = existing.get();
            SystemRole role = snapshots.roleOf(accountId);
            if (!saved.sameScopeAs(role == SystemRole.ADMIN)) {
                throw new BusinessException(
                        ErrorCode.NOTIFICATION_READ_ALL_SCOPE_CHANGED, "알림 범위가 바뀌었어요. 다시 확인해 주세요.");
            }
            return scopeOf(saved);
        }
        WebNotificationSnapshots.Snapshot snapshot = snapshots.capture(accountId, now);
        WebNotificationReadAll created =
                readAlls.saveAndFlush(
                        WebNotificationReadAll.fix(
                                accountId,
                                idempotencyKey,
                                snapshot.at(),
                                snapshot.maxId(),
                                snapshot.role() == SystemRole.ADMIN));
        return scopeOf(created);
    }

    private static Scope scopeOf(WebNotificationReadAll row) {
        return new Scope(row.getAsOf(), row.getSnapshotMaxId(), row.isIncludesManagement());
    }
}
