package com.studyclub.domain.webnotification;

/** 알림 클릭 동작 판정. 프론트는 {@code type} 만 보고 분기한다. */
public record NotificationAction(
        NotificationActionType type,
        NotificationDestination destination,
        NotificationTarget target) {}
