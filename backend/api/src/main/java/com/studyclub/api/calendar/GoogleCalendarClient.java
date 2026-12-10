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
    private static final String CONFIRMED = "confirmed";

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
    public String insertEvent(String accessToken, String calendarId, EventPayload event) {
        String eventId = event.id();
        for (int n = 0; n <= CalendarGoogleIds.MAX_REPLACEMENTS; n++) {
            String candidate = n == 0 ? eventId : CalendarGoogleIds.replacement(eventId, n);
            EventPayload attempt = event.withId(candidate);
            if (post(accessToken, calendarId, attempt)
                    || restore(accessToken, calendarId, attempt)) {
                return candidate;
            }
        }
        throw new CalendarGatewayException(
                Kind.NON_RETRYABLE, "events.insert: 쓸 수 있는 일정 ID 없음 " + eventId);
    }

    /**
     * @return 만들었으면 true, 같은 ID 가 이미 있으면(409) false
     */
    private boolean post(String accessToken, String calendarId, EventPayload event) {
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
            return true;
        } catch (RestClientException e) {
            if (e instanceof RestClientResponseException r && r.getStatusCode().value() == 409) {
                return false;
            }
            throw classify("events.insert", e);
        }
    }

    /**
     * 같은 ID 의 일정(지운 일정 포함)을 이번 내용과 {@code status=confirmed} 로 고친다. 응답 상태가 confirmed 일 때만 되살린 것으로
     * 본다.
     *
     * @return 되살렸으면 true. 지운 뒤 비워져(404 · 410) 그 ID 를 쓸 수 없거나 응답이 confirmed 가 아니면 false
     */
    private boolean restore(String accessToken, String calendarId, EventPayload event) {
        ObjectNode body = eventBody(event);
        body.put("status", CONFIRMED);
        Map<?, ?> res;
        try {
            res = patch(accessToken, calendarId, event.id(), body);
        } catch (CalendarGatewayException e) {
            if (e.kind() == Kind.NOT_FOUND) {
                return false;
            }
            throw e;
        }
        return res != null && CONFIRMED.equals(res.get("status"));
    }

    @Override
    public void patchEvent(String accessToken, String calendarId, EventPayload event) {
        patch(accessToken, calendarId, event.id(), eventBody(event));
    }

    private Map<?, ?> patch(
            String accessToken, String calendarId, String eventId, ObjectNode body) {
        try {
            return restClient
                    .patch()
                    .uri(baseUrl + "/calendars/{calendarId}/events/{eventId}", calendarId, eventId)
                    .header("Authorization", "Bearer " + accessToken)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(body)
                    .retrieve()
                    .body(Map.class);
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
        // PATCH 는 빠진 필드를 그대로 두므로, 주소를 지웠으면 빈 값을 보내야 옛 주소가 사라진다
        body.put("description", event.description() == null ? "" : event.description());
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
