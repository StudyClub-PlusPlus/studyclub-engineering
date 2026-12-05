package com.studyclub.domain.calendar;

import java.time.Instant;

/** Google Calendar REST 경계 (specs/calendar plan.md). 구현은 api 모듈. */
public interface CalendarGateway {

    enum CalendarPresence {
        EXISTS,
        MISSING
    }

    record EventPayload(
            String id, String summary, Instant start, Instant end, String description) {}

    CalendarPresence getCalendar(String accessToken, String calendarId);

    String insertCalendar(String accessToken, String summary);

    void insertEvent(String accessToken, String calendarId, EventPayload event);

    void patchEvent(String accessToken, String calendarId, String eventId, EventPayload event);

    void deleteEvent(String accessToken, String calendarId, String eventId);

    /** 복구 가능(429·5xx·타임아웃)이면 true */
    boolean isRetryable(Throwable error);

    boolean isInvalidGrant(Throwable error);
}
