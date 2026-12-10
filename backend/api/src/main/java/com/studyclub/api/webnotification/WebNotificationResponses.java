package com.studyclub.api.webnotification;

import com.studyclub.domain.webnotification.NotificationAction;
import com.studyclub.domain.webnotification.WebNotification;
import com.studyclub.domain.webnotification.WebNotificationCategory;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/** 웹 알림 응답 모양 (specs/web-notification/spec.md). 시각은 UTC ISO 8601, enum 은 대문자 문자열. */
final class WebNotificationResponses {

    private WebNotificationResponses() {}

    record Item(
            Long id,
            String type,
            String category,
            Instant createdAt,
            Instant readAt,
            Map<String, Object> subject,
            Map<String, Object> payload,
            NotificationAction action) {

        static Item from(WebNotification n) {
            return new Item(
                    n.getId(),
                    n.getType().name(),
                    n.getCategory().name(),
                    n.getDeliverAt(),
                    n.getReadAt(),
                    n.subject(),
                    n.facts(),
                    n.action());
        }
    }

    record Page(
            List<Item> items,
            long totalCount,
            long unreadCount,
            boolean hasNext,
            String nextCursor,
            List<WebNotificationCategory> availableCategories,
            boolean canMarkAllRead) {}

    record UnreadCount(
            long unreadCount,
            boolean canMarkAllRead,
            List<WebNotificationCategory> availableCategories) {}

    record Read(Long notificationId, Instant readAt, long unreadCount) {}

    record ReadAll(Instant asOf, int updatedCount, long unreadCount) {}

    record Content(
            Long notificationId,
            String contentType,
            Long sourceId,
            String title,
            String body,
            String contentFormat,
            String senderName,
            boolean senderWithdrawn,
            Instant sentAt,
            Map<String, Object> subject,
            NotificationAction detailAction) {}
}
