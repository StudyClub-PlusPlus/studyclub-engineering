package com.studyclub.api.webnotification;

import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;

/** 커밋 뒤 전달을 비동기로 시작한다. 별도 빈이어야 {@code @Async} 프록시를 거친다. */
@Component
class WebNotificationDispatchNudger {

    private final WebNotificationDeliveryService delivery;

    WebNotificationDispatchNudger(WebNotificationDeliveryService delivery) {
        this.delivery = delivery;
    }

    @Async
    public void deliver(Long dispatchId) {
        delivery.deliver(dispatchId);
    }
}
