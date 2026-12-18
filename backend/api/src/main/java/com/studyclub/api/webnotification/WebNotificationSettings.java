package com.studyclub.api.webnotification;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * 생성 스위치 (specs/web-notification/spec.md 「출시 기준」). {@code web-notification.enabled} 가 꺼져 있으면(기본) 생성
 * 기능 전체가 꺼진다 — 발생 건을 만들지 않고, 폴러 · 보정 · 정리도 일하지 않는다. 켠 뒤에 일어난 일부터 알림이 되고 그 전의 이력은 소급하지 않는다.
 */
@Component
public class WebNotificationSettings {

    private final boolean enabled;

    public WebNotificationSettings(@Value("${web-notification.enabled:false}") boolean enabled) {
        this.enabled = enabled;
    }

    public boolean isEnabled() {
        return enabled;
    }
}
