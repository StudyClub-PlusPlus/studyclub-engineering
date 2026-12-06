package com.studyclub.domain.calendar;

/** GET /api/me/calendar-connection 의 status 필드 (specs/calendar §연동 상태 조회). */
public enum CalendarConnectionViewStatus {
    NOT_CONNECTED,
    PENDING,
    CONNECTED,
    REVOKED,
    FAILED,
    DISCONNECTING,
    DISCONNECT_UNCONFIRMED
}
