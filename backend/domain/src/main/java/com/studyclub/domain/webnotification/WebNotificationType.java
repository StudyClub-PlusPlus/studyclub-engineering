package com.studyclub.domain.webnotification;

import static com.studyclub.domain.webnotification.NotificationActionType.ADMIN_TAB;
import static com.studyclub.domain.webnotification.NotificationActionType.NAVIGATE;
import static com.studyclub.domain.webnotification.NotificationActionType.POPUP_EVENT_MAIL;
import static com.studyclub.domain.webnotification.NotificationActionType.POPUP_NOTICE;
import static com.studyclub.domain.webnotification.NotificationDestination.ADMIN_STUDY_APPLICANTS;
import static com.studyclub.domain.webnotification.NotificationDestination.EVENT_DETAIL;
import static com.studyclub.domain.webnotification.NotificationDestination.FEEDBACK_DETAIL;
import static com.studyclub.domain.webnotification.NotificationDestination.MY_PAGE;
import static com.studyclub.domain.webnotification.NotificationDestination.MY_STUDY_HISTORY;
import static com.studyclub.domain.webnotification.NotificationDestination.STUDY_ATTENDANCE;
import static com.studyclub.domain.webnotification.NotificationDestination.STUDY_RETRO;
import static com.studyclub.domain.webnotification.NotificationDestination.STUDY_SCHEDULE;
import static com.studyclub.domain.webnotification.WebNotificationCategory.ACCOUNT;
import static com.studyclub.domain.webnotification.WebNotificationCategory.EVENT;
import static com.studyclub.domain.webnotification.WebNotificationCategory.FEEDBACK;
import static com.studyclub.domain.webnotification.WebNotificationCategory.MANAGEMENT;
import static com.studyclub.domain.webnotification.WebNotificationCategory.STUDY;

/**
 * 웹 알림 유형 23개 (specs/web-notification/spec.md 「유형 표」). {@code N07} 은 결번이라 없다.
 *
 * <p>카테고리와 클릭 목적지는 유형에서 정해진다. 문구는 저장하지 않는다 — 문구 의미가 바뀌는 개편은 기존 유형을 고치지 않고 새 유형을 더한다.
 */
public enum WebNotificationType {
    STUDY_NOTICE("N01", STUDY, POPUP_NOTICE, STUDY_SCHEDULE),
    STUDY_JOINED("N02", STUDY, NAVIGATE, STUDY_SCHEDULE),
    /** 현행 신청은 기본반 편입까지 N02 하나라 만드는 경로가 없다. enum 만 예약한다. */
    STUDY_GROUP_ASSIGNED("N03", STUDY, NAVIGATE, STUDY_SCHEDULE, false),
    STUDY_GROUP_CHANGED("N04", STUDY, NAVIGATE, STUDY_SCHEDULE),
    NAVIGATOR_ASSIGNED("N05", STUDY, NAVIGATE, STUDY_SCHEDULE),
    STUDY_COMPLETED("N06", STUDY, NAVIGATE, MY_STUDY_HISTORY),
    MEETINGS_ADDED("N08", STUDY, NAVIGATE, STUDY_SCHEDULE),
    MEETINGS_RESCHEDULED("N09", STUDY, NAVIGATE, STUDY_SCHEDULE),
    MEETINGS_CANCELLED("N10", STUDY, NAVIGATE, STUDY_SCHEDULE),
    PRESENTER_ASSIGNED("N11", STUDY, NAVIGATE, STUDY_SCHEDULE),
    PRESENTER_UNASSIGNED("N12", STUDY, NAVIGATE, STUDY_SCHEDULE),
    ATTENDANCE_CHANGED("N13", STUDY, NAVIGATE, STUDY_ATTENDANCE),
    RETRO_OPENED("N14", STUDY, NAVIGATE, STUDY_RETRO),
    EVENT_REGISTRATION_PENDING("N15", EVENT, NAVIGATE, EVENT_DETAIL),
    EVENT_REGISTRATION_CONFIRMED("N16", EVENT, NAVIGATE, EVENT_DETAIL),
    EVENT_REGISTRATION_DECLINED("N17", EVENT, NAVIGATE, EVENT_DETAIL),
    EVENT_REGISTRATION_CANCELLED("N18", EVENT, NAVIGATE, EVENT_DETAIL),
    EVENT_ANNOUNCEMENT("N19", EVENT, POPUP_EVENT_MAIL, EVENT_DETAIL),
    EVENT_DETAILS_CHANGED("N20", EVENT, NAVIGATE, EVENT_DETAIL),
    /** 취소메일이 연결되기 전에는 {@code NAVIGATE}, 연결된 뒤에는 {@code POPUP_EVENT_MAIL}. */
    EVENT_CANCELLED("N21", EVENT, NAVIGATE, EVENT_DETAIL),
    FEEDBACK_REPLIED("N22", FEEDBACK, NAVIGATE, FEEDBACK_DETAIL),
    WELCOME("N23", ACCOUNT, NAVIGATE, MY_PAGE),
    STUDY_APPLICATION_RECEIVED("N24", MANAGEMENT, ADMIN_TAB, ADMIN_STUDY_APPLICANTS);

    private final String planId;
    private final WebNotificationCategory category;
    private final NotificationActionType actionType;
    private final NotificationDestination destination;
    private final boolean creatable;

    WebNotificationType(
            String planId,
            WebNotificationCategory category,
            NotificationActionType actionType,
            NotificationDestination destination) {
        this(planId, category, actionType, destination, true);
    }

    WebNotificationType(
            String planId,
            WebNotificationCategory category,
            NotificationActionType actionType,
            NotificationDestination destination,
            boolean creatable) {
        this.planId = planId;
        this.category = category;
        this.actionType = actionType;
        this.destination = destination;
        this.creatable = creatable;
    }

    /** 기획 문서의 식별자(N01~N24). 로그·문서 대조용이다. */
    public String planId() {
        return planId;
    }

    public WebNotificationCategory category() {
        return category;
    }

    /** 원문 연결 여부를 모르는 기본 동작. 연결 여부까지 반영한 값은 {@code WebNotification.action()} 이 준다. */
    public NotificationActionType actionType() {
        return actionType;
    }

    public NotificationDestination destination() {
        return destination;
    }

    /** 새 알림을 만들 수 있는 유형인가. {@code N03} 은 예약만 해 둔 유형이라 false. */
    public boolean isCreatable() {
        return creatable;
    }

    /** 원문 팝업이 있거나 생길 수 있는 유형(공지 · 행사 안내 · 행사 취소). */
    public boolean hasContent() {
        return this == STUDY_NOTICE || this == EVENT_ANNOUNCEMENT || this == EVENT_CANCELLED;
    }
}
