package com.studyclub.api.webnotification;

import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** 보정 작업 스케줄러 — 10분 주기. 출시 스위치가 꺼져 있으면 아무것도 하지 않는다. */
@Component
@EnableScheduling
@ConditionalOnProperty(value = "web-notification.reconcile.enabled", matchIfMissing = true)
public class WebNotificationReconcileScheduler {

    private static final Logger log =
            LoggerFactory.getLogger(WebNotificationReconcileScheduler.class);

    private final WebNotificationReconcileService reconcile;
    private final WebNotificationSettings settings;

    WebNotificationReconcileScheduler(
            WebNotificationReconcileService reconcile, WebNotificationSettings settings) {
        this.reconcile = reconcile;
        this.settings = settings;
    }

    @Scheduled(
            fixedDelayString = "${web-notification.reconcile.fixed-delay-ms:600000}",
            initialDelayString = "${web-notification.reconcile.initial-delay-ms:60000}")
    public void run() {
        if (!settings.isLaunched()) {
            return;
        }
        try {
            int linked = reconcile.linkCancellationMails(Instant.now());
            if (linked > 0) {
                log.info("웹 알림 취소메일 연결 보정 linked={}", linked);
            }
        } catch (RuntimeException e) {
            log.warn("웹 알림 보정 작업 실패 error={}", e.getClass().getSimpleName());
        }
    }
}
