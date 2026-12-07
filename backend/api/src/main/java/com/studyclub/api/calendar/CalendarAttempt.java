package com.studyclub.api.calendar;

import com.studyclub.domain.calendar.CalendarConnection;
import com.studyclub.domain.calendar.CalendarConnectionStoredStatus;
import java.time.Instant;

/**
 * 대조 작업이 시작 때 읽은 연동 상태와 시도 식별자(`CONNECT_STARTED_AT`). 저장은 이 값이 DB 에 그대로일 때만 반영된다 (specs/calendar 결정
 * 17).
 */
record CalendarAttempt(
        long connectionId,
        long accountId,
        CalendarConnectionStoredStatus status,
        Instant startedAt,
        boolean reconnect) {

    static CalendarAttempt of(CalendarConnection connection) {
        return new CalendarAttempt(
                connection.getId(),
                connection.getAccountId(),
                connection.getStatus(),
                connection.getConnectStartedAt(),
                connection.isAttemptReconnect());
    }

    boolean pending() {
        return status == CalendarConnectionStoredStatus.PENDING;
    }
}
