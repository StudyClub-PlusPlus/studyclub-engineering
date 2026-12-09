package com.studyclub.api.calendar;

import com.studyclub.domain.calendar.CalendarGatewayException;
import com.studyclub.domain.calendar.CalendarGatewayException.Kind;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.Set;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** 캘린더용 Google 호출의 공통 부분: 제한 시간과 실패 분류 (specs/calendar 결정 19). */
final class GoogleHttp {

    private static final Set<String> RATE_LIMIT_REASONS =
            Set.of("userRateLimitExceeded", "rateLimitExceeded");

    private GoogleHttp() {}

    static RestClient restClient(Duration connectTimeout, Duration readTimeout) {
        HttpClient httpClient = HttpClient.newBuilder().connectTimeout(connectTimeout).build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        factory.setReadTimeout(readTimeout);
        return RestClient.builder().requestFactory(factory).build();
    }

    /** 응답을 못 받은 실패(시간 초과 · 연결 끊김)는 복구 가능으로 본다. 메시지에 응답 원문을 싣지 않는다. */
    static CalendarGatewayException classify(
            String operation, RestClientException error, ObjectMapper objectMapper) {
        if (!(error instanceof RestClientResponseException response)) {
            return new CalendarGatewayException(Kind.RETRYABLE, operation + ": 응답 없음", error);
        }
        int status = response.getStatusCode().value();
        String message = operation + ": HTTP " + status;
        if (status == 404 || status == 410) {
            return new CalendarGatewayException(Kind.NOT_FOUND, message);
        }
        if (status == 429 || status >= 500) {
            return new CalendarGatewayException(Kind.RETRYABLE, message);
        }
        JsonNode body = readBody(response, objectMapper);
        if (status == 400 && isInvalidGrant(body)) {
            return new CalendarGatewayException(Kind.INVALID_GRANT, message);
        }
        if (status == 403 && isRateLimited(body)) {
            return new CalendarGatewayException(Kind.RETRYABLE, message);
        }
        return new CalendarGatewayException(Kind.NON_RETRYABLE, message);
    }

    /** 토큰 엔드포인트의 오류 본문 {@code {"error": "invalid_grant", ...}}. */
    static boolean isInvalidGrant(RestClientResponseException error, ObjectMapper objectMapper) {
        return error.getStatusCode().value() == 400
                && isInvalidGrant(readBody(error, objectMapper));
    }

    private static boolean isInvalidGrant(JsonNode body) {
        return body != null && "invalid_grant".equals(body.path("error").asString(null));
    }

    /** Calendar API 오류 본문 {@code {"error": {"errors": [{"reason": "rateLimitExceeded"}]}}}. */
    private static boolean isRateLimited(JsonNode body) {
        if (body == null) {
            return false;
        }
        for (JsonNode item : body.path("error").path("errors")) {
            if (RATE_LIMIT_REASONS.contains(item.path("reason").asString(""))) {
                return true;
            }
        }
        return false;
    }

    private static JsonNode readBody(RestClientResponseException error, ObjectMapper objectMapper) {
        String raw = error.getResponseBodyAsString();
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return objectMapper.readTree(raw);
        } catch (RuntimeException e) {
            return null;
        }
    }
}
