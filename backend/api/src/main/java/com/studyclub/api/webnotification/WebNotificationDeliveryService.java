package com.studyclub.api.webnotification;

import com.studyclub.api.ops.OpsAlertNotifier;
import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.event.ClubEventRepository;
import com.studyclub.domain.event.mail.ClubEventMailRepository;
import com.studyclub.domain.webnotification.RecipientMode;
import com.studyclub.domain.webnotification.StoredPayload;
import com.studyclub.domain.webnotification.WebNotification;
import com.studyclub.domain.webnotification.WebNotificationDispatch;
import com.studyclub.domain.webnotification.WebNotificationDispatchRecipient;
import com.studyclub.domain.webnotification.WebNotificationDispatchRepository;
import com.studyclub.domain.webnotification.WebNotificationRepository;
import com.studyclub.domain.webnotification.WebNotificationType;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 발생 건을 알림 행으로 전달한다 (specs/web-notification/spec.md 「결합 전략」). 선점(조건부 UPDATE) → 수신자 100명 단위 트랜잭션 →
 * {@code DONE}. 재처리는 유일 키로 누락분만 보충한다. 이메일·디스코드 쪽 코드는 부르지 않는다. 이 클래스는 트랜잭션을 열지 않고 {@link
 * TransactionTemplate} 으로 단계마다 나눈다.
 */
@Service
public class WebNotificationDeliveryService {

    static final int CHUNK_SIZE = 100;

    private static final Logger log = LoggerFactory.getLogger(WebNotificationDeliveryService.class);

    private final WebNotificationDispatchRepository dispatches;
    private final WebNotificationRepository notifications;
    private final AccountRepository accounts;
    private final ClubEventRepository events;
    private final ClubEventMailRepository eventMails;
    private final WebNotificationRecipientPolicy policy;
    private final OpsAlertNotifier opsAlerts;
    private final WebNotificationRetroDeliveryService retroDelivery;
    private final TransactionTemplate transaction;
    private final TransactionTemplate readCommitted;

    WebNotificationDeliveryService(
            WebNotificationDispatchRepository dispatches,
            WebNotificationRepository notifications,
            AccountRepository accounts,
            ClubEventRepository events,
            ClubEventMailRepository eventMails,
            WebNotificationRecipientPolicy policy,
            OpsAlertNotifier opsAlerts,
            WebNotificationRetroDeliveryService retroDelivery,
            PlatformTransactionManager manager) {
        this.dispatches = dispatches;
        this.notifications = notifications;
        this.accounts = accounts;
        this.events = events;
        this.eventMails = eventMails;
        this.policy = policy;
        this.opsAlerts = opsAlerts;
        this.retroDelivery = retroDelivery;
        this.transaction = new TransactionTemplate(manager);
        this.readCommitted = new TransactionTemplate(manager);
        this.readCommitted.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    }

    /** 전달을 시도한다. 이미 다른 곳이 집었거나 시각이 안 됐으면 아무것도 하지 않는다. 예외를 밖으로 던지지 않는다. */
    public void deliver(Long dispatchId) {
        Instant now = WebNotificationAccess.now();
        Integer claimed =
                transaction.execute(
                        status ->
                                dispatches.claim(
                                        dispatchId,
                                        now,
                                        now.minus(WebNotificationDispatch.CLAIM_TTL)));
        if (claimed == null || claimed == 0) {
            return;
        }
        try {
            process(dispatchId);
        } catch (RuntimeException e) {
            recordFailure(dispatchId, e);
        }
    }

    private void process(Long dispatchId) {
        if (isReserved(dispatchId)) {
            // N14 — 수신자를 이 시점에 계산한다. 한 트랜잭션에서 보내거나 미루거나 취소한다
            retryOnDuplicate(
                    () ->
                            transaction.executeWithoutResult(
                                    status ->
                                            retroDelivery.deliver(
                                                    dispatchId, WebNotificationAccess.now())));
            return;
        }
        TransactionTemplate template = isCancellation(dispatchId) ? readCommitted : transaction;
        // 수신자 ID 키셋으로 100명씩 — 처리 중 수신자 행이 지워져도(탈퇴) 뒤 사람이 건너뛰어지지 않는다
        long afterId = 0;
        while (true) {
            long cursor = afterId;
            Long lastId =
                    retryOnDuplicate(
                            () -> template.execute(status -> deliverChunk(dispatchId, cursor)));
            if (lastId == null) {
                break;
            }
            afterId = lastId;
        }
        transaction.executeWithoutResult(
                status -> {
                    WebNotificationDispatch dispatch =
                            dispatches.findById(dispatchId).orElseThrow();
                    dispatch.complete(WebNotificationAccess.now());
                    dispatches.save(dispatch);
                });
    }

    /**
     * 선점 5분이 만료돼 워커 둘이 겹치면 같은 {@code (ACCOUNT_ID, DEDUP_KEY)} 를 동시에 넣어 한쪽 청크가 유일 키 충돌로 롤백된다. 충돌은
     * 「이미 만든 것」이라(spec 「유일 제약 충돌은 건너뛴다」) 청크를 한 번 다시 실행한다 — 그때는 먼저 커밋된 행을 {@code exists} 가 보고 건너뛴다.
     * 충돌 예외를 안에서 잡으면 트랜잭션이 rollback-only 라 소용없어 청크 경계에서 처리한다(리뷰 #608 R06).
     */
    private <T> T retryOnDuplicate(Supplier<T> chunk) {
        try {
            return chunk.get();
        } catch (DataIntegrityViolationException first) {
            return chunk.get();
        }
    }

    private void retryOnDuplicate(Runnable chunk) {
        retryOnDuplicate(
                () -> {
                    chunk.run();
                    return null;
                });
    }

    private boolean isReserved(Long dispatchId) {
        Boolean result =
                transaction.execute(
                        status ->
                                dispatches.findById(dispatchId).orElseThrow().getRecipientMode()
                                        == RecipientMode.RESOLVE_AT_DELIVERY);
        return Boolean.TRUE.equals(result);
    }

    private boolean isCancellation(Long dispatchId) {
        Boolean result =
                transaction.execute(
                        status ->
                                dispatches.findById(dispatchId).orElseThrow().getType()
                                        == WebNotificationType.EVENT_CANCELLED);
        return Boolean.TRUE.equals(result);
    }

    /**
     * 수신자 한 덩어리를 만든다.
     *
     * <p>잠금 순서는 언제나 ACCOUNT → CLUB_EVENT 다 (탈퇴 · 신청 제출과 같은 순서 — 반대로 잡으면 서로 기다리다 교착한다). 그래서 덩어리의 계정을
     * ID 오름차순으로 먼저 읽기 잠금하고, 그 뒤에 행사 행을 잠근다. 행사 행은 취소메일 접수와 같은 줄에 서기 위한 것이고, 취소메일 접수 쪽은 행사 행만 잠그므로 이
     * 순서와 엇갈리지 않는다.
     *
     * @return 이번에 처리한 마지막 수신자 ID, 처리할 수신자가 없으면 null
     */
    private Long deliverChunk(Long dispatchId, long afterId) {
        WebNotificationDispatch dispatch = dispatches.findById(dispatchId).orElseThrow();
        List<WebNotificationDispatchRecipient> chunk =
                dispatches.findRecipientsAfter(dispatchId, afterId, PageRequest.of(0, CHUNK_SIZE));
        if (chunk.isEmpty()) {
            return null;
        }
        Map<Long, Optional<Account>> lockedAccounts = new HashMap<>();
        chunk.stream()
                .map(WebNotificationDispatchRecipient::getAccountId)
                .sorted()
                .distinct()
                .forEach(id -> lockedAccounts.put(id, accounts.findByIdForShare(id)));
        Long eventId = null;
        if (dispatch.getType() == WebNotificationType.EVENT_CANCELLED) {
            eventId = StoredPayload.eventIdOf(StoredPayload.subjectOf(dispatch.getPayload()));
            if (eventId != null) {
                events.findByIdForUpdate(eventId);
            }
        }
        for (WebNotificationDispatchRecipient recipient : chunk) {
            deliverOne(dispatch, recipient, lockedAccounts.get(recipient.getAccountId()), eventId);
        }
        return chunk.getLast().getId();
    }

    private void deliverOne(
            WebNotificationDispatch dispatch,
            WebNotificationDispatchRecipient recipient,
            Optional<Account> account,
            Long eventId) {
        Long accountId = recipient.getAccountId();
        if (account.isEmpty() || !policy.accepts(dispatch, account.get())) {
            return;
        }
        String dedupKey = WebNotification.dedupKeyOf(dispatch.getType(), dispatch.getSourceKey());
        if (notifications.existsByAccountIdAndDedupKey(accountId, dedupKey)) {
            return;
        }
        Long contentId = contentIdOf(dispatch, accountId, eventId);
        Map<String, Object> recipientFacts = recipient.getPayload();
        notifications.save(
                WebNotification.fromDispatch(dispatch, accountId, recipientFacts, contentId));
    }

    private Long contentIdOf(WebNotificationDispatch dispatch, Long accountId, Long eventId) {
        return switch (dispatch.getType()) {
            case STUDY_NOTICE -> StoredPayload.longOf(dispatch.getPayload().get("noticeId"));
            case EVENT_ANNOUNCEMENT ->
                    StoredPayload.longOf(dispatch.getPayload().get("eventMailId"));
            // 이미 접수된 본인 취소메일이 있으면 가장 이른 것으로 바로 연결한다
            case EVENT_CANCELLED ->
                    eventId == null
                            ? null
                            : eventMails
                                    .findEarliestCancellationMailId(eventId, accountId)
                                    .orElse(null);
            default -> null;
        };
    }

    private void recordFailure(Long dispatchId, RuntimeException cause) {
        String errorClass = cause.getClass().getSimpleName();
        Boolean failed =
                transaction.execute(
                        status -> {
                            WebNotificationDispatch dispatch =
                                    dispatches.findById(dispatchId).orElseThrow();
                            boolean exhausted =
                                    dispatch.fail(errorClass, WebNotificationAccess.now());
                            dispatches.save(dispatch);
                            return exhausted;
                        });
        WebNotificationDispatch dispatch = dispatches.findById(dispatchId).orElse(null);
        if (dispatch == null) {
            return;
        }
        if (Boolean.TRUE.equals(failed)) {
            log.error(
                    "웹 알림 생성 실패 dispatchId={} type={} attempts={}",
                    dispatchId,
                    dispatch.getType(),
                    dispatch.getAttemptCount());
            opsAlerts.send(
                    OpsAlertNotifier.Level.ERROR,
                    "웹 알림 생성 실패",
                    Map.of(
                            "dispatchId", String.valueOf(dispatchId),
                            "type", dispatch.getType().name(),
                            "attempts", String.valueOf(dispatch.getAttemptCount())));
        } else {
            log.warn(
                    "웹 알림 생성 재시도 예정 dispatchId={} type={} error={}",
                    dispatchId,
                    dispatch.getType(),
                    errorClass);
        }
    }
}
