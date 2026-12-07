package com.studyclub.api.calendar;

import com.studyclub.domain.calendar.CalendarGateway;
import com.studyclub.domain.calendar.CalendarGatewayException;
import com.studyclub.domain.calendar.CalendarGatewayException.Kind;
import java.time.Duration;
import java.time.format.DateTimeFormatter;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

@Component
public class GoogleCalendarClient implements CalendarGateway {

    private static final String CAL_BASE = "https://www.googleapis.com/calendar/v3";
    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(3);
    private static final Duration READ_TIMEOUT = Duration.ofSeconds(10);
    private static final DateTimeFormatter RFC3339 = DateTimeFormatter.ISO_INSTANT;

    private final String baseUrl;
    private final RestClient restClient;
    private final ObjectMapper objectMapper;

    @Autowired
    public GoogleCalendarClient(ObjectMapper objectMapper) {
        this(CAL_BASE, READ_TIMEOUT, objectMapper);
    }

    GoogleCalendarClient(String baseUrl, Duration readTimeout, ObjectMapper objectMapper) {
        this.baseUrl = baseUrl;
        this.restClient = GoogleHttp.restClient(CONNECT_TIMEOUT, readTimeout);
        this.objectMapper = objectMapper;
    }

    @Override
    public CalendarPresence getCalendar(String accessToken, String calendarId) {
        try {
            restClient
                    .get()
                    .uri(baseUrl + "/calendars/{calendarId}", calendarId)
                    .header("Authorization", "Bearer " + accessToken)
                    .retrieve()
                    .toBodilessEntity();
            return CalendarPresence.EXISTS;
        } catch (RestClientException e) {
            CalendarGatewayException failure = classify("calendars.get", e);
            if (failure.kind() == Kind.NOT_FOUND) {
                return CalendarPresence.MISSING;
            }
            throw failure;
        }
    }

    @Override
    public String insertCalendar(String accessToken, String summary) {
        ObjectNode body = objectMapper.createObjectNode();
        body.put("summary", summary);
        Map<?, ?> res;
        try {
            res =
                    restClient
                            .post()
                            .uri(baseUrl + "/calendars")
                            .header("Authorization", "Bearer " + accessToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .body(body)
                            .retrieve()
                            .body(Map.class);
        } catch (RestClientException e) {
            throw classify("calendars.insert", e);
        }
        if (res == null || res.get("id") == null) {
            throw new CalendarGatewayException(Kind.NON_RETRYABLE, "calendars.insert: id 없음");
        }
        return String.valueOf(res.get("id"));
    }

    @Override
    public void insertEvent(String accessToken, String calendarId, EventPayload event) {
        ObjectNode body = eventBody(event);
        body.put("id", event.id());
        try {
            restClient
                    .post()
                    .uri(baseUrl + "/calendars/{calendarId}/events", calendarId)
                    .header("Authorization", "Bearer " + accessToken)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(body)
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientException e) {
            if (e instanceof RestClientResponseException r && r.getStatusCode().value() == 409) {
                patchEvent(accessToken, calendarId, event);
                return;
            }
            throw classify("events.insert", e);
        }
    }

    @Override
    public void patchEvent(String accessToken, String calendarId, EventPayload event) {
        try {
            restClient
                    .patch()
                    .uri(
                            baseUrl + "/calendars/{calendarId}/events/{eventId}",
                            calendarId,
                            event.id())
                    .header("Authorization", "Bearer " + accessToken)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(eventBody(event))
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientException e) {
            throw classify("events.patch", e);
        }
    }

    @Override
    public void deleteEvent(String accessToken, String calendarId, String eventId) {
        try {
            restClient
                    .delete()
                    .uri(baseUrl + "/calendars/{calendarId}/events/{eventId}", calendarId, eventId)
                    .header("Authorization", "Bearer " + accessToken)
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientException e) {
            CalendarGatewayException failure = classify("events.delete", e);
            if (failure.kind() != Kind.NOT_FOUND) {
                throw failure;
            }
        }
    }

    private ObjectNode eventBody(EventPayload event) {
        ObjectNode body = objectMapper.createObjectNode();
        body.put("summary", event.summary());
        ObjectNode start = body.putObject("start");
        start.put("dateTime", RFC3339.format(event.start()));
        ObjectNode end = body.putObject("end");
        end.put("dateTime", RFC3339.format(event.end()));
        if (event.description() != null) {
            body.put("description", event.description());
        }
        return body;
    }

    /** 방금 갱신한 액세스 토큰이 401 이면 그 사이 권한이 철회된 것이다. */
    private CalendarGatewayException classify(String operation, RestClientException e) {
        if (e instanceof RestClientResponseException r && r.getStatusCode().value() == 401) {
            return new CalendarGatewayException(Kind.INVALID_GRANT, operation + ": HTTP 401");
        }
        return GoogleHttp.classify(operation, e, objectMapper);
    }
}
