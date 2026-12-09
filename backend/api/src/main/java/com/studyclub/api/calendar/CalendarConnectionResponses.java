package com.studyclub.api.calendar;

import java.util.List;

/** {@code /api/me/calendar-connection} 응답 (specs/calendar). */
public final class CalendarConnectionResponses {

    private CalendarConnectionResponses() {}

    public record CalendarStatusResponse(
            String status,
            boolean previouslyConnected,
            boolean reconnected,
            String googleEmail,
            int studyCount,
            int meetingCount,
            List<CalendarStudyResponse> studies,
            CalendarActionsResponse actions) {}

    public record CalendarStudyResponse(long studyId, String title) {}

    public record CalendarActionsResponse(boolean connect, boolean retry, boolean disconnect) {}

    public record CalendarAuthorizationResponse(String authorizationUrl) {}

    public record CalendarConnectAcceptedResponse(String status, boolean reconnected) {}

    public record CalendarDisconnectResponse(String status) {}
}
