package com.studyclub.domain.webnotification;

import java.util.List;

/** 알림 종류 필터. 선언 순서가 응답의 {@code availableCategories} 순서다. */
public enum WebNotificationCategory {
    STUDY,
    EVENT,
    FEEDBACK,
    ACCOUNT,
    /** 운영 알림(N24). 현재 {@code SYSTEM_ROLE = ADMIN} 만 본다. */
    MANAGEMENT;

    public static final List<WebNotificationCategory> ALL = List.of(values());

    public static final List<WebNotificationCategory> WITHOUT_MANAGEMENT =
            List.of(STUDY, EVENT, FEEDBACK, ACCOUNT);
}
