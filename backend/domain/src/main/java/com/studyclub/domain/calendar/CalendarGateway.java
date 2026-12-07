package com.studyclub.domain.calendar;

import java.time.Instant;

/**
 * Google Calendar REST 경계 (specs/calendar plan.md). 구현은 api 모듈. 실패는 모두 {@link
 * CalendarGatewayException} 으로 던진다.
 */
public interface CalendarGateway {

    enum CalendarPresence {
        EXISTS,
        MISSING
    }

    record EventPayload(
            String id, String summary, Instant start, Instant end, String description) {}

    CalendarPresence getCalendar(String accessToken, String calendarId);

    String insertCalendar(String accessToken, String summary);

    /** 같은 ID 의 일정이 이미 있으면(409) 그 일정을 고친다 (결정 6). */
    void insertEvent(String accessToken, String calendarId, EventPayload event);

    void patchEvent(String accessToken, String calendarId, EventPayload event);

    /** 이미 없으면(404 · 410) 성공으로 본다. */
    void deleteEvent(String accessToken, String calendarId, String eventId);
}
