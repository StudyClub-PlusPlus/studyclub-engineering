package com.studyclub.domain.webnotification;

/** 알림을 눌렀을 때의 동작 종류. */
public enum NotificationActionType {
    /** 스터디 공지 원문 팝업 */
    POPUP_NOTICE,
    /** 행사 메일 원문 팝업 */
    POPUP_EVENT_MAIL,
    /** 같은 탭에서 화면 이동 */
    NAVIGATE,
    /** 운영 콘솔을 새 탭으로 연다 */
    ADMIN_TAB
}
