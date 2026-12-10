package com.studyclub.api.webnotification;

import com.studyclub.api.webnotification.WebNotificationResponses.ReadAll;
import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.webnotification.WebNotificationReadAll;
import java.time.Instant;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

/**
 * 모두 읽음 조립 — <b>트랜잭션을 열지 않는다.</b> 범위 확정과 읽음 처리를 서로 다른 빈으로 나눠 부른다(같은 빈 안 호출이면 프록시를 거치지 않아 트랜잭션이 갈라지지
 * 않는다).
 */
@Service
public class WebNotificationReadAllService {

    private final WebNotificationReadAllScopeService scopeService;
    private final WebNotificationReadAllApplyService applyService;
    private final WebNotificationQueryService queryService;
    private final WebNotificationAccess access;

    WebNotificationReadAllService(
            WebNotificationReadAllScopeService scopeService,
            WebNotificationReadAllApplyService applyService,
            WebNotificationQueryService queryService,
            WebNotificationAccess access) {
        this.scopeService = scopeService;
        this.applyService = applyService;
        this.queryService = queryService;
        this.access = access;
    }

    public ReadAll markAll(Long accountId, String idempotencyKeyHeader) {
        String key = WebNotificationReadAll.normalizeOrNull(idempotencyKeyHeader);
        if (key == null) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT, "Idempotency-Key: UUID v4 를 보내 주세요.");
        }
        Instant now = WebNotificationAccess.now();
        WebNotificationReadAllScopeService.Scope scope;
        try {
            scope = scopeService.fix(accountId, key, now);
        } catch (DataIntegrityViolationException e) {
            // 같은 키의 동시 요청 — 먼저 커밋된 범위를 읽어 쓴다.
            scope = scopeService.fix(accountId, key, now);
        }
        int updated = applyService.apply(accountId, scope, WebNotificationAccess.now());
        long unread =
                queryService.unreadCount(
                        accountId, access.visibility(accountId, WebNotificationAccess.now()));
        return new ReadAll(scope.asOf(), updated, unread);
    }
}
