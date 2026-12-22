package com.studyclub.domain.webnotification;

/** 알림이 가리키는 화면. 경로는 프론트가 {@link NotificationTarget} 의 ID 로 조립한다. */
public enum NotificationDestination {
    STUDY_SCHEDULE,
    STUDY_ATTENDANCE,
    STUDY_RETRO,
    MY_STUDY_HISTORY,
    EVENT_DETAIL,
    FEEDBACK_DETAIL,
    MY_PAGE,
    ADMIN_STUDY_APPLICANTS
}
