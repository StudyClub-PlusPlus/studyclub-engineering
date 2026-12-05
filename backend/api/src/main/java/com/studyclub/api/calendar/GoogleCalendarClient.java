package com.studyclub.api.calendar;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.calendar.CalendarGateway;
import java.time.format.DateTimeFormatter;
import java.util.Map;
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
    private static final DateTimeFormatter RFC3339 = DateTimeFormatter.ISO_INSTANT;

    private final RestClient restClient = RestClient.create();
    private final ObjectMapper objectMapper;

    public GoogleCalendarClient(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    @Override
    public CalendarPresence getCalendar(String accessToken, String calendarId) {
        try {
            restClient
                    .get()
                    .uri(CAL_BASE + "/calendars/" + calendarId)
                    .header("Authorization", "Bearer " + accessToken)
                    .retrieve()
                    .body(Map.class);
            return CalendarPresence.EXISTS;
        } catch (RestClientResponseException e) {
            if (e.getStatusCode().value() == 404 || e.getStatusCode().value() == 410) {
                return CalendarPresence.MISSING;
            }
            throw map(e);
        } catch (RestClientException e) {
            throw new BusinessException(ErrorCode.EXTERNAL_SERVICE_ERROR);
        }
    }

    @Override
    public String insertCalendar(String accessToken, String summary) {
        try {
            ObjectNode body = objectMapper.createObjectNode();
            body.put("summary", summary);
            Map<?, ?> res =
                    restClient
                            .post()
                            .uri(CAL_BASE + "/calendars")
                            .header("Authorization", "Bearer " + accessToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .body(body)
                            .retrieve()
                            .body(Map.class);
            if (res == null || res.get("id") == null) {
                throw new BusinessException(ErrorCode.EXTERNAL_SERVICE_ERROR);
            }
            return String.valueOf(res.get("id"));
        } catch (RestClientResponseException e) {
            throw map(e);
        } catch (RestClientException e) {
            throw new BusinessException(ErrorCode.EXTERNAL_SERVICE_ERROR);
        }
    }

    @Override
    public void insertEvent(String accessToken, String calendarId, EventPayload event) {
        try {
            restClient
                    .post()
                    .uri(CAL_BASE + "/calendars/" + calendarId + "/events?eventId=" + event.id())
                    .header("Authorization", "Bearer " + accessToken)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(eventBody(event))
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientResponseException e) {
            if (e.getStatusCode().value() == 409) {
                patchEvent(accessToken, calendarId, event.id(), event);
                return;
            }
            throw map(e);
        } catch (RestClientException e) {
            throw new BusinessException(ErrorCode.EXTERNAL_SERVICE_ERROR);
        }
    }

    @Override
    public void patchEvent(
            String accessToken, String calendarId, String eventId, EventPayload event) {
        try {
            restClient
                    .patch()
                    .uri(CAL_BASE + "/calendars/" + calendarId + "/events/" + eventId)
                    .header("Authorization", "Bearer " + accessToken)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(eventBody(event))
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientResponseException e) {
            throw map(e);
        } catch (RestClientException e) {
            throw new BusinessException(ErrorCode.EXTERNAL_SERVICE_ERROR);
        }
    }

    @Override
    public void deleteEvent(String accessToken, String calendarId, String eventId) {
        try {
            restClient
                    .delete()
                    .uri(CAL_BASE + "/calendars/" + calendarId + "/events/" + eventId)
                    .header("Authorization", "Bearer " + accessToken)
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientResponseException e) {
            int code = e.getStatusCode().value();
            if (code == 404 || code == 410) {
                return;
            }
            throw map(e);
        } catch (RestClientException e) {
            throw new BusinessException(ErrorCode.EXTERNAL_SERVICE_ERROR);
        }
    }

    @Override
    public boolean isRetryable(Throwable error) {
        if (error instanceof RestClientResponseException r) {
            int c = r.getStatusCode().value();
            return c == 429 || c >= 500;
        }
        return error instanceof RestClientException;
    }

    @Override
    public boolean isInvalidGrant(Throwable error) {
        if (error instanceof RestClientResponseException r) {
            String body = r.getResponseBodyAsString();
            return body != null && body.contains("invalid_grant");
        }
        return false;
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

    private RuntimeException map(RestClientResponseException e) {
        return e;
    }
}
