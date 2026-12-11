package com.studyclub.api.webnotification;

import com.studyclub.api.cleanup.CleanupResult;
import com.studyclub.domain.webnotification.RetentionCursor;
import com.studyclub.domain.webnotification.WebNotificationDispatchRepository;
import com.studyclub.domain.webnotification.WebNotificationReadAllRepository;
import com.studyclub.domain.webnotification.WebNotificationRepository;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.function.BiFunction;
import java.util.function.Function;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 일일 정리 (specs/web-notification/spec.md 「노출 90일 · 보관 1년」). 100건씩 키셋으로 읽어 건마다 새 트랜잭션에서 지운다 — 한 건이
 * 실패해도 다른 건은 계속한다. 로그에는 ID 와 예외 클래스 이름만 남긴다. 원본(공지·행사 메일·메일 행)은 지우지 않는다.
 */
@Service
public class WebNotificationRetentionService {

    static final int BATCH_SIZE = 100;
    static final Duration DISPATCH_DONE_KEEP = Duration.ofDays(30);
    static final Duration READ_ALL_KEEP = Duration.ofDays(1);

    private static final Logger log =
            LoggerFactory.getLogger(WebNotificationRetentionService.class);

    private final WebNotificationRepository notifications;
    private final WebNotificationDispatchRepository dispatches;
    private final WebNotificationReadAllRepository readAlls;
    private final TransactionTemplate transaction;

    public WebNotificationRetentionService(
            WebNotificationRepository notifications,
            WebNotificationDispatchRepository dispatches,
            WebNotificationReadAllRepository readAlls,
            PlatformTransactionManager manager) {
        this.notifications = notifications;
        this.dispatches = dispatches;
        this.readAlls = readAlls;
        transaction = new TransactionTemplate(manager);
        transaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    public CleanupResult cleanUp(Instant now) {
        int[] counts = new int[2]; // deleted, failed

        sweep(
                (afterAt, afterId) ->
                        notifications.findExpired(
                                now, afterAt, afterId, PageRequest.of(0, BATCH_SIZE)),
                id -> notifications.deleteExpired(List.of(id), now),
                counts);
        sweep(
                (afterAt, afterId) ->
                        dispatches.findDoneCleanup(
                                now.minus(DISPATCH_DONE_KEEP),
                                afterAt,
                                afterId,
                                PageRequest.of(0, BATCH_SIZE)),
                id -> dispatches.deleteByIds(List.of(id)),
                counts);
        Instant failedBefore = now.atZone(ZoneOffset.UTC).minusYears(1).toInstant();
        sweep(
                (afterAt, afterId) ->
                        dispatches.findFailedCleanup(
                                failedBefore, afterAt, afterId, PageRequest.of(0, BATCH_SIZE)),
                id -> dispatches.deleteByIds(List.of(id)),
                counts);
        try {
            Integer removed =
                    transaction.execute(
                            status -> readAlls.deleteCreatedBefore(now.minus(READ_ALL_KEEP)));
            counts[0] += removed == null ? 0 : removed;
        } catch (RuntimeException e) {
            counts[1]++;
            log.warn("웹 알림 모두 읽음 범위 정리 실패 error={}", e.getClass().getSimpleName());
        }
        return CleanupResult.completed(counts[0], counts[1]);
    }

    /** 후보를 {@code (시각, ID)} 키셋 100건씩 읽어 한 건씩 지운다. 한 건이 실패해도 나머지는 계속한다. */
    private void sweep(
            BiFunction<Instant, Long, List<RetentionCursor>> candidates,
            Function<Long, Integer> delete,
            int[] counts) {
        Instant afterAt = Instant.EPOCH;
        long afterId = 0;
        while (true) {
            List<RetentionCursor> page = candidates.apply(afterAt, afterId);
            if (page.isEmpty()) {
                return;
            }
            for (RetentionCursor ref : page) {
                try {
                    Integer removed = transaction.execute(status -> delete.apply(ref.id()));
                    counts[0] += removed == null ? 0 : removed;
                } catch (RuntimeException e) {
                    counts[1]++;
                    log.warn("웹 알림 정리 실패 id={} error={}", ref.id(), e.getClass().getSimpleName());
                }
            }
            RetentionCursor last = page.getLast();
            afterAt = last.at();
            afterId = last.id();
            if (page.size() < BATCH_SIZE) {
                return;
            }
        }
    }
}
