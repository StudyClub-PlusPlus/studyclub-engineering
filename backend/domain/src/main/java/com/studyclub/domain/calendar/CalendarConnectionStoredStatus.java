package com.studyclub.domain.calendar;

/** DB 에 저장되는 연동 상태. 화면용 {@link CalendarConnectionViewStatus} 와 1:1이 아니다. */
public enum CalendarConnectionStoredStatus {
    PENDING,
    CONNECTED,
    DISCONNECTED,
    REVOKED,
    FAILED,
    DISCONNECTING,
    DISCONNECT_UNCONFIRMED
}
