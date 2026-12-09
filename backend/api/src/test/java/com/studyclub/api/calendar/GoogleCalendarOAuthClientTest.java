package com.studyclub.api.calendar;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.calendar.CalendarGatewayException;
import com.studyclub.domain.calendar.CalendarGatewayException.Kind;
import java.time.Duration;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class GoogleCalendarOAuthClientTest {

    private static final Duration REVOKE_TIMEOUT = Duration.ofMillis(400);

    private final FakeGoogleServer google = new FakeGoogleServer();
    private final GoogleCalendarOAuthClient client =
            new GoogleCalendarOAuthClient(
                    "client-id",
                    "client-secret",
                    "http://localhost:4700/api/calendar/callback",
                    new GoogleCalendarOAuthClient.Endpoints(
                            google.url("/auth"),
                            google.url("/token"),
                            google.url("/revoke"),
                            google.url("/userinfo")),
                    REVOKE_TIMEOUT,
                    JsonMapper.builder().build());

    @AfterEach
    void stop() {
        google.close();
    }

    @Test
    @DisplayName("폐기는 /revoke 에 토큰을 폼 본문(token=…)으로 보낸다 — 주소 쿼리에 실으면 접근 로그 · 예외 메시지에 토큰이 남는다")
    void revokeSendsTokenInFormBody() {
        assertThat(client.revokeWithinTimeout("refresh-token")).isTrue();

        FakeGoogleServer.Request request = google.onlyRequest();
        assertThat(request.method()).isEqualTo("POST");
        assertThat(request.rawPath()).isEqualTo("/revoke");
        assertThat(request.query()).isNull();
        assertThat(request.contentType()).startsWith("application/x-www-form-urlencoded");
        assertThat(request.body()).isEqualTo("token=refresh-token");
    }

    @Test
    @DisplayName("폐기 응답이 400(이미 무효)이면 성공으로 본다 — 미확인 상태의 「다시 시도」가 DISCONNECTED 로 끝난다")
    void revokeAlreadyInvalidIsSuccess() {
        google.reply(400, "{\"error\":\"invalid_token\"}");

        assertThat(client.revokeWithinTimeout("refresh-token")).isTrue();
    }

    @Test
    @DisplayName("폐기 5xx 는 끝났는지 모르므로 false")
    void revokeServerErrorIsUnconfirmed() {
        google.reply(503, "{}");

        assertThat(client.revokeWithinTimeout("refresh-token")).isFalse();
    }

    @Test
    @DisplayName("폐기가 제한 시간을 넘기면 기다리지 않고 false — 상태 코드가 아니라 메시지의 「400」 같은 글자로 판정하지 않는다")
    void revokeTimeoutIsUnconfirmed() {
        google.replyAfter(3000, 200, "{}");

        long started = System.nanoTime();
        boolean revoked = client.revokeWithinTimeout("refresh-token");
        Duration took = Duration.ofNanos(System.nanoTime() - started);

        assertThat(revoked).isFalse();
        assertThat(took).isLessThan(Duration.ofMillis(2500));
    }

    @Test
    @DisplayName("코드 교환이 400 invalid_grant 면 400 CALENDAR_AUTHORIZATION_INVALID (만료 · 재사용된 인가 코드)")
    void exchangeInvalidGrant() {
        google.reply(400, "{\"error\":\"invalid_grant\",\"error_description\":\"Bad Request\"}");

        assertThatThrownBy(() -> client.exchangeCode("used-code"))
                .isInstanceOf(BusinessException.class)
                .extracting(e -> ((BusinessException) e).errorCode())
                .isEqualTo(ErrorCode.CALENDAR_AUTHORIZATION_INVALID);
    }

    @Test
    @DisplayName("코드 교환의 Google 장애는 503 EXTERNAL_SERVICE_ERROR")
    void exchangeServerError() {
        google.reply(500, "{}");

        assertThatThrownBy(() -> client.exchangeCode("code"))
                .isInstanceOf(BusinessException.class)
                .extracting(e -> ((BusinessException) e).errorCode())
                .isEqualTo(ErrorCode.EXTERNAL_SERVICE_ERROR);
    }

    @Test
    @DisplayName("토큰 갱신의 invalid_grant 는 INVALID_GRANT 로 전달된다 — 대조가 CONNECTED 를 REVOKED 로 바꾸는 근거")
    void refreshInvalidGrant() {
        google.reply(
                400,
                "{\"error\":\"invalid_grant\",\"error_description\":\"Token has been expired or revoked.\"}");

        assertThatThrownBy(() -> client.refreshAccessToken("refresh-token"))
                .isInstanceOf(CalendarGatewayException.class)
                .extracting(e -> ((CalendarGatewayException) e).kind())
                .isEqualTo(Kind.INVALID_GRANT);
    }

    @Test
    @DisplayName("토큰 갱신의 일시 오류(5xx)는 RETRYABLE — 권한 취소로 잘못 판정하지 않는다")
    void refreshServerErrorIsRetryable() {
        google.reply(503, "{\"error\":\"backend_error\"}");

        assertThatThrownBy(() -> client.refreshAccessToken("refresh-token"))
                .isInstanceOf(CalendarGatewayException.class)
                .extracting(e -> ((CalendarGatewayException) e).kind())
                .isEqualTo(Kind.RETRYABLE);
    }

    @Test
    @DisplayName("토큰 갱신은 액세스 토큰을 돌려준다")
    void refreshReturnsAccessToken() {
        google.reply(200, "{\"access_token\":\"ya29.new\",\"expires_in\":3599}");

        assertThat(client.refreshAccessToken("refresh-token")).isEqualTo("ya29.new");
        assertThat(google.onlyRequest().body())
                .contains("grant_type=refresh_token")
                .contains("refresh_token=refresh-token");
    }

    @Test
    @DisplayName("캘린더 스코프는 정확히 일치할 때만 인정한다 — 이름이 비슷한 다른 스코프를 통과시키지 않는다")
    void calendarScopeExactMatch() {
        String scope = GoogleCalendarOAuthClient.CALENDAR_SCOPE;

        assertThat(GoogleCalendarOAuthClient.hasCalendarScope("openid email " + scope)).isTrue();
        assertThat(GoogleCalendarOAuthClient.hasCalendarScope(" " + scope + " ")).isTrue();
        assertThat(GoogleCalendarOAuthClient.hasCalendarScope("openid calendar.app.created"))
                .isFalse();
        assertThat(GoogleCalendarOAuthClient.hasCalendarScope("openid " + scope + ".readonly"))
                .isFalse();
        assertThat(GoogleCalendarOAuthClient.hasCalendarScope(null)).isFalse();
    }
}
