package com.studyclub.api.webnotification;

import com.studyclub.domain.event.mail.ClubEventMailRepository;
import com.studyclub.domain.webnotification.NotificationVisibility;
import com.studyclub.domain.webnotification.WebNotification;
import com.studyclub.domain.webnotification.WebNotificationRepository;
import java.time.Instant;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 보정 작업 — N21 미연결 보정 (specs/web-notification/spec.md 「보정 작업」). 행사 행 잠금이 막지 못한 경로(잠금 추가 전 배포 경계 · 수동
 * DB 복구)가 남아도 결국 연결되도록, 최근 90일 안의 연결 전 행사 취소 알림에 「본인이 받은 가장 이른 취소메일」을 잇는다. 조건부 UPDATE 라 몇 번을 돌려도 같은
 * 결과다.
 */
@Service
public class WebNotificationReconcileService {

    static final int BATCH_SIZE = 100;

    private static final Logger log =
            LoggerFactory.getLogger(WebNotificationReconcileService.class);

    private final WebNotificationRepository notifications;
    private final ClubEventMailRepository eventMails;
    private final TransactionTemplate transaction;

    WebNotificationReconcileService(
            WebNotificationRepository notifications,
            ClubEventMailRepository eventMails,
            PlatformTransactionManager manager) {
        this.notifications = notifications;
        this.eventMails = eventMails;
        this.transaction = new TransactionTemplate(manager);
    }

    /**
     * @return 이번에 원문을 이은 알림 수
     */
    public int linkCancellationMails(Instant now) {
        Instant windowStart = now.minus(NotificationVisibility.EXPOSURE);
        int linked = 0;
        long afterId = 0;
        while (true) {
            List<WebNotification> candidates =
                    notifications.findUnlinkedCancellations(
                            windowStart, now, afterId, PageRequest.of(0, BATCH_SIZE));
            if (candidates.isEmpty()) {
                return linked;
            }
            for (WebNotification candidate : candidates) {
                try {
                    Integer updated =
                            transaction.execute(status -> link(candidate, now, windowStart));
                    linked += updated == null ? 0 : updated;
                } catch (RuntimeException e) {
                    log.warn(
                            "웹 알림 취소메일 연결 보정 실패 notificationId={} error={}",
                            candidate.getId(),
                            e.getClass().getSimpleName());
                }
            }
            afterId = candidates.getLast().getId();
            if (candidates.size() < BATCH_SIZE) {
                return linked;
            }
        }
    }

    private int link(WebNotification notification, Instant now, Instant windowStart) {
        Object eventId = notification.subject().get("eventId");
        if (!(eventId instanceof Number number)) {
            return 0;
        }
        return eventMails
                .findEarliestCancellationMailId(number.longValue(), notification.getAccountId())
                .map(
                        mailId ->
                                notifications.linkContent(
                                        notification.getAccountId(),
                                        notification.getDedupKey(),
                                        mailId,
                                        now,
                                        windowStart))
                .orElse(0);
    }
}
