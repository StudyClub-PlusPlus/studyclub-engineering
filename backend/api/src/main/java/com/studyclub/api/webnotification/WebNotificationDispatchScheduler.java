package com.studyclub.api.webnotification;

import com.studyclub.domain.webnotification.WebNotificationDispatch;
import com.studyclub.domain.webnotification.WebNotificationDispatchRepository;
import java.time.Instant;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** 발생 건 폴러 — 커밋 뒤 즉시 전달이 버려졌거나 실패한 건을 1분마다 오래된 순 100건씩 메운다. 선점은 조건부 UPDATE 라 인스턴스가 여럿이어도 안전하다. */
@Component
@EnableScheduling
@ConditionalOnProperty(value = "web-notification.poller.enabled", matchIfMissing = true)
public class WebNotificationDispatchScheduler {

    static final int BATCH_SIZE = 100;

    private static final Logger log =
            LoggerFactory.getLogger(WebNotificationDispatchScheduler.class);

    private final WebNotificationDispatchRepository dispatches;
    private final WebNotificationDeliveryService delivery;
    private final WebNotificationSettings settings;

    WebNotificationDispatchScheduler(
            WebNotificationDispatchRepository dispatches,
            WebNotificationDeliveryService delivery,
            WebNotificationSettings settings) {
        this.dispatches = dispatches;
        this.delivery = delivery;
        this.settings = settings;
    }

    @Scheduled(fixedDelayString = "${web-notification.poller.fixed-delay-ms:60000}")
    public void run() {
        if (!settings.isLaunched()) {
            return;
        }
        try {
            Instant now = WebNotificationAccess.now();
            // 선점 중인 건은 뺀다. 선점 만료 기준은 claim() 과 같은 값이다 (리뷰 #608 R11)
            List<Long> due =
                    dispatches.findDueIds(
                            now,
                            now.minus(WebNotificationDispatch.CLAIM_TTL),
                            PageRequest.of(0, BATCH_SIZE));
            due.forEach(delivery::deliver);
        } catch (RuntimeException e) {
            log.warn("웹 알림 폴러 실패 error={}", e.getClass().getSimpleName());
        }
    }
}
