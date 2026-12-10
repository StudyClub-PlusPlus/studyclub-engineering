package com.studyclub.api.webnotification;

import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * 출시 기준 (specs/web-notification/spec.md 「출시 기준」). {@code web-notification.launched-at}(ISO 8601
 * UTC)이 비어 있으면 생성 기능 전체가 꺼진다 — 발생 건을 만들지 않는다. 값이 있으면 그 시각 이전에 일어난 일은 알림으로 만들지 않는다(소급 없음).
 */
@Component
public class WebNotificationSettings {

    private final Instant launchedAt;

    public WebNotificationSettings(@Value("${web-notification.launched-at:}") String launchedAt) {
        this.launchedAt = parse(launchedAt).orElse(null);
    }

    public boolean isLaunched() {
        return launchedAt != null;
    }

    public Optional<Instant> launchedAt() {
        return Optional.ofNullable(launchedAt);
    }

    /** 이 발생 시각의 알림을 만들 수 있는가. */
    public boolean accepts(Instant occurredAt) {
        return launchedAt != null && !occurredAt.isBefore(launchedAt);
    }

    private static Optional<Instant> parse(String raw) {
        if (raw == null || raw.isBlank()) {
            return Optional.empty();
        }
        try {
            return Optional.of(Instant.parse(raw.strip()));
        } catch (DateTimeParseException e) {
            throw new IllegalStateException(
                    "web-notification.launched-at 은 ISO 8601 UTC 시각이어야 합니다.", e);
        }
    }
}
