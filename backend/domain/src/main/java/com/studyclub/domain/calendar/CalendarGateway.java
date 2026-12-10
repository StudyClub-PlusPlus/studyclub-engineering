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

    /** {@code description} 이 null 이면 설명을 비운다. */
    record EventPayload(String id, String summary, Instant start, Instant end, String description) {

        public EventPayload withId(String otherId) {
            return new EventPayload(otherId, summary, start, end, description);
        }
    }

    CalendarPresence getCalendar(String accessToken, String calendarId);

    String insertCalendar(String accessToken, String summary);

    /**
     * 일정을 만든다. 같은 ID 의 일정이 이미 있으면(409, 지운 일정 포함) 이번 내용과 {@code confirmed} 로 되살리고, 되살리지 못하면 새 ID 로
     * 만든다 (결정 6).
     *
     * @return 일정이 실제로 있는 ID — 대응 기록에 이 값을 저장한다
     */
    String insertEvent(String accessToken, String calendarId, EventPayload event);

    void patchEvent(String accessToken, String calendarId, EventPayload event);

    /** 이미 없으면(404 · 410) 성공으로 본다. */
    void deleteEvent(String accessToken, String calendarId, String eventId);
}
