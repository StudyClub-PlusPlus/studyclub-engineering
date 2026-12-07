package com.studyclub.api.calendar;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.studyclub.domain.calendar.CalendarGateway.CalendarPresence;
import com.studyclub.domain.calendar.CalendarGateway.EventPayload;
import com.studyclub.domain.calendar.CalendarGatewayException;
import com.studyclub.domain.calendar.CalendarGatewayException.Kind;
import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

class GoogleCalendarClientTest {

    private static final ObjectMapper JSON = JsonMapper.builder().build();
    private static final EventPayload EVENT =
            new EventPayload(
                    "scmtg1v",
                    "DDIA 1회차",
                    Instant.parse("2026-12-10T11:00:00Z"),
                    Instant.parse("2026-12-10T12:00:00Z"),
                    "https://discord.com/channels/1/2");

    private final FakeGoogleServer google = new FakeGoogleServer();
    private final GoogleCalendarClient client =
            new GoogleCalendarClient(google.url("/calendar/v3"), Duration.ofMillis(500), JSON);

    @AfterEach
    void stop() {
        google.close();
    }

    private static Kind kindOf(Executable call) {
        CalendarGatewayException e =
                org.junit.jupiter.api.Assertions.assertThrows(CalendarGatewayException.class, call);
        return e.kind();
    }

    @Test
    @DisplayName(
            "events.insert 는 일정 ID 를 쿼리가 아니라 본문 id 로 보낸다 — Google 이 우리 ID 로 만들어야 수정 · 삭제 · 재시도가 같은 일정을 가리킨다")
    void insertSendsIdInBody() {
        client.insertEvent("access", "cal-1", EVENT);

        FakeGoogleServer.Request request = google.onlyRequest();
        assertThat(request.method()).isEqualTo("POST");
        assertThat(request.rawPath()).isEqualTo("/calendar/v3/calendars/cal-1/events");
        assertThat(request.query()).isNull();
        JsonNode body = JSON.readTree(request.body());
        assertThat(body.path("id").asString()).isEqualTo("scmtg1v");
        assertThat(body.path("summary").asString()).isEqualTo("DDIA 1회차");
        assertThat(body.path("start").path("dateTime").asString())
                .isEqualTo("2026-12-10T11:00:00Z");
        assertThat(body.path("description").asString())
                .isEqualTo("https://discord.com/channels/1/2");
    }

    @Test
    @DisplayName(
            "events.insert 가 409(같은 ID — 지운 일정 포함)면 같은 ID 를 이번 내용과 status=confirmed 로 patch 하고, 응답이 confirmed 면 그 ID 를 돌려준다 (결정 6)")
    void insertConflictRestoresSameId() {
        google.reply(409, "{\"error\":{\"code\":409}}")
                .reply(200, "{\"id\":\"scmtg1v\",\"status\":\"confirmed\"}");

        String id = client.insertEvent("access", "cal-1", EVENT);

        assertThat(id).isEqualTo("scmtg1v");
        assertThat(google.requests())
                .extracting(FakeGoogleServer.Request::method, FakeGoogleServer.Request::rawPath)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple(
                                "POST", "/calendar/v3/calendars/cal-1/events"),
                        org.assertj.core.groups.Tuple.tuple(
                                "PATCH", "/calendar/v3/calendars/cal-1/events/scmtg1v"));
        JsonNode patch = JSON.readTree(google.requests().get(1).body());
        assertThat(patch.path("status").asString()).isEqualTo("confirmed");
        assertThat(patch.path("summary").asString()).isEqualTo("DDIA 1회차");
    }

    @Test
    @DisplayName("실패 - 되살린 응답이 confirmed 가 아니면(취소 그대로) 반영으로 보지 않고 순번 붙은 새 ID 로 만들어 그 ID 를 돌려준다")
    void restoreNotConfirmedUsesReplacementId() {
        google.reply(409, "{}")
                .reply(200, "{\"id\":\"scmtg1v\",\"status\":\"cancelled\"}")
                .reply(200, "{\"id\":\"scmtr11v\"}");

        String id = client.insertEvent("access", "cal-1", EVENT);

        assertThat(id).isEqualTo("scmtr11v");
        FakeGoogleServer.Request created = google.requests().get(2);
        assertThat(created.method()).isEqualTo("POST");
        assertThat(JSON.readTree(created.body()).path("id").asString()).isEqualTo("scmtr11v");
    }

    @Test
    @DisplayName("실패 - 지운 일정이 비워져 같은 ID 의 patch 가 404 면 새 ID 로 만든다")
    void restoreNotFoundUsesReplacementId() {
        google.reply(409, "{}").reply(404, "{}").reply(200, "{}");

        assertThat(client.insertEvent("access", "cal-1", EVENT)).isEqualTo("scmtr11v");
    }

    @Test
    @DisplayName("성공 - 디스코드 주소가 없으면 description 을 빈 값으로 보낸다 — PATCH 는 빠진 필드를 그대로 둬 옛 주소가 남는다")
    void missingDescriptionClearsIt() {
        EventPayload withoutUrl =
                new EventPayload("scmtg1v", "DDIA 1회차", EVENT.start(), EVENT.end(), null);

        client.patchEvent("access", "cal-1", withoutUrl);

        JsonNode body = JSON.readTree(google.onlyRequest().body());
        assertThat(body.has("description")).isTrue();
        assertThat(body.path("description").asString()).isEmpty();
    }

    @Test
    @DisplayName("patch · delete 는 insert 때 정한 같은 ID 를 주소에 쓴다")
    void patchAndDeleteUseSameId() {
        client.patchEvent("access", "cal-1", EVENT);
        client.deleteEvent("access", "cal-1", EVENT.id());

        assertThat(google.requests())
                .extracting(FakeGoogleServer.Request::method, FakeGoogleServer.Request::rawPath)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple(
                                "PATCH", "/calendar/v3/calendars/cal-1/events/scmtg1v"),
                        org.assertj.core.groups.Tuple.tuple(
                                "DELETE", "/calendar/v3/calendars/cal-1/events/scmtg1v"));
    }

    @Test
    @DisplayName("캘린더 ID 는 주소 템플릿 변수로 넣어 인코딩한다 — 문자열을 이어 붙이면 「/」「?」가 경로를 바꾼다")
    void calendarIdIsEncoded() {
        client.getCalendar("access", "a/b?c");

        assertThat(google.onlyRequest().rawPath()).isEqualTo("/calendar/v3/calendars/a%2Fb%3Fc");
    }

    @Test
    @DisplayName("calendars.get 이 404 · 410 이면 MISSING, 200 이면 EXISTS")
    void calendarPresence() {
        google.reply(404, "{}").reply(410, "{}").reply(200, "{\"id\":\"cal-1\"}");

        assertThat(client.getCalendar("access", "cal-1")).isEqualTo(CalendarPresence.MISSING);
        assertThat(client.getCalendar("access", "cal-1")).isEqualTo(CalendarPresence.MISSING);
        assertThat(client.getCalendar("access", "cal-1")).isEqualTo(CalendarPresence.EXISTS);
    }

    @Test
    @DisplayName("calendars.insert 는 응답의 id 를 돌려준다")
    void insertCalendarReturnsId() {
        google.reply(200, "{\"id\":\"new-cal@group.calendar.google.com\"}");

        assertThat(client.insertCalendar("access", "StudyClub"))
                .isEqualTo("new-cal@group.calendar.google.com");
        assertThat(JSON.readTree(google.onlyRequest().body()).path("summary").asString())
                .isEqualTo("StudyClub");
    }

    @Test
    @DisplayName("이미 지워진 일정의 delete(404 · 410)는 성공으로 본다")
    void deleteMissingIsSuccess() {
        google.reply(410, "{}").reply(404, "{}");

        assertThatCode(() -> client.deleteEvent("access", "cal-1", "x")).doesNotThrowAnyException();
        assertThatCode(() -> client.deleteEvent("access", "cal-1", "x")).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("429 · 5xx 는 복구 가능 — PENDING 을 유지하고 다음 대조가 다시 한다 (결정 19)")
    void throttlingAndServerErrorsAreRetryable() {
        google.reply(429, "{}").reply(503, "{}");

        assertThat(kindOf(() -> client.patchEvent("access", "cal-1", EVENT)))
                .isEqualTo(Kind.RETRYABLE);
        assertThat(kindOf(() -> client.patchEvent("access", "cal-1", EVENT)))
                .isEqualTo(Kind.RETRYABLE);
    }

    @Test
    @DisplayName("403 userRateLimitExceeded · rateLimitExceeded 는 비율 제한이라 복구 가능, 그 밖의 403 은 복구 불가")
    void rateLimit403IsRetryable() {
        google.reply(403, rateLimitBody("userRateLimitExceeded"))
                .reply(403, rateLimitBody("rateLimitExceeded"))
                .reply(403, rateLimitBody("forbidden"));

        assertThat(kindOf(() -> client.insertEvent("access", "cal-1", EVENT)))
                .isEqualTo(Kind.RETRYABLE);
        assertThat(kindOf(() -> client.insertEvent("access", "cal-1", EVENT)))
                .isEqualTo(Kind.RETRYABLE);
        assertThat(kindOf(() -> client.insertEvent("access", "cal-1", EVENT)))
                .isEqualTo(Kind.NON_RETRYABLE);
    }

    @Test
    @DisplayName("일정 호출의 404 는 NOT_FOUND — 대조가 calendars.get 으로 캘린더 · 일정 중 무엇이 없는지 가른다 (결정 21)")
    void eventNotFound() {
        google.reply(404, "{}");

        assertThat(kindOf(() -> client.patchEvent("access", "cal-1", EVENT)))
                .isEqualTo(Kind.NOT_FOUND);
    }

    @Test
    @DisplayName("방금 갱신한 토큰이 401 이면 그 사이 권한이 철회된 것이라 INVALID_GRANT")
    void unauthorizedIsInvalidGrant() {
        google.reply(401, "{}");

        assertThat(kindOf(() -> client.getCalendar("access", "cal-1")))
                .isEqualTo(Kind.INVALID_GRANT);
    }

    @Test
    @DisplayName("시간 초과 · 연결 실패는 응답을 못 받은 것이라 복구 가능 — EXTERNAL_SERVICE_ERROR 로 감싸 복구 불가로 바뀌지 않게")
    void networkFailuresAreRetryable() {
        google.replyAfter(1500, 200, "{}");
        assertThat(kindOf(() -> client.patchEvent("access", "cal-1", EVENT)))
                .isEqualTo(Kind.RETRYABLE);

        GoogleCalendarClient unreachable =
                new GoogleCalendarClient("http://127.0.0.1:1", Duration.ofMillis(500), JSON);
        assertThatThrownBy(() -> unreachable.insertCalendar("access", "StudyClub"))
                .isInstanceOf(CalendarGatewayException.class)
                .extracting(e -> ((CalendarGatewayException) e).kind())
                .isEqualTo(Kind.RETRYABLE);
    }

    @Test
    @DisplayName("예외 메시지에 액세스 토큰 · 응답 원문을 싣지 않는다")
    void errorMessageHasNoSecrets() {
        google.reply(400, "{\"error\":\"secret-body\"}");

        assertThatThrownBy(() -> client.patchEvent("access-secret", "cal-1", EVENT))
                .isInstanceOf(CalendarGatewayException.class)
                .hasMessageNotContaining("access-secret")
                .hasMessageNotContaining("secret-body");
    }

    private static String rateLimitBody(String reason) {
        return "{\"error\":{\"code\":403,\"errors\":[{\"domain\":\"usageLimits\",\"reason\":\""
                + reason
                + "\"}]}}";
    }
}
