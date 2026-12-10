package com.studyclub.api.calendar;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.calendar.CalendarGatewayException;
import com.studyclub.domain.calendar.CalendarGatewayException.Kind;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Arrays;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.util.UriComponentsBuilder;
import tools.jackson.databind.ObjectMapper;

@Component
public class GoogleCalendarOAuthClient {

    static final String CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.app.created";
    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(3);
    private static final Duration READ_TIMEOUT = Duration.ofSeconds(10);
    private static final Duration REVOKE_TIMEOUT = Duration.ofSeconds(5);

    record Endpoints(String authorize, String token, String revoke, String userinfo) {
        static final Endpoints GOOGLE =
                new Endpoints(
                        "https://accounts.google.com/o/oauth2/v2/auth",
                        "https://oauth2.googleapis.com/token",
                        "https://oauth2.googleapis.com/revoke",
                        "https://www.googleapis.com/oauth2/v3/userinfo");
    }

    public record TokenExchange(String refreshToken, String accessToken, String scope) {}

    public record GoogleUser(String subject, String email) {}

    private final String clientId;
    private final String clientSecret;
    private final String redirectUri;
    private final Endpoints endpoints;
    private final RestClient restClient;
    private final RestClient revokeClient;
    private final ObjectMapper objectMapper;

    @Autowired
    public GoogleCalendarOAuthClient(
            @Value("${google.calendar.client-id:}") String clientId,
            @Value("${google.calendar.client-secret:}") String clientSecret,
            @Value("${google.calendar.redirect-uri:}") String redirectUri,
            ObjectMapper objectMapper) {
        this(clientId, clientSecret, redirectUri, Endpoints.GOOGLE, REVOKE_TIMEOUT, objectMapper);
    }

    GoogleCalendarOAuthClient(
            String clientId,
            String clientSecret,
            String redirectUri,
            Endpoints endpoints,
            Duration revokeTimeout,
            ObjectMapper objectMapper) {
        this.clientId = clientId;
        this.clientSecret = clientSecret;
        this.redirectUri = redirectUri;
        this.endpoints = endpoints;
        this.restClient = GoogleHttp.restClient(CONNECT_TIMEOUT, READ_TIMEOUT);
        this.revokeClient = GoogleHttp.restClient(revokeTimeout, revokeTimeout);
        this.objectMapper = objectMapper;
    }

    public boolean isConfigured() {
        return StringUtils.hasText(clientId)
                && StringUtils.hasText(clientSecret)
                && StringUtils.hasText(redirectUri);
    }

    public String authorizationUrl(String state) {
        requireConfigured();
        return UriComponentsBuilder.fromUriString(endpoints.authorize())
                .queryParam("client_id", clientId)
                .queryParam("response_type", "code")
                .queryParam("scope", "openid email " + CALENDAR_SCOPE)
                .queryParam("access_type", "offline")
                .queryParam("prompt", "select_account consent")
                .queryParam("include_granted_scopes", "false")
                .queryParam("redirect_uri", redirectUri)
                .queryParam("state", state)
                .build()
                .encode(StandardCharsets.UTF_8)
                .toUriString();
    }

    /** 코드가 거절되면(400 invalid_grant) 400 CALENDAR_AUTHORIZATION_INVALID, 그 밖의 실패는 503. */
    public TokenExchange exchangeCode(String code) {
        requireConfigured();
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("code", code);
        form.add("client_id", clientId);
        form.add("client_secret", clientSecret);
        form.add("redirect_uri", redirectUri);
        form.add("grant_type", "authorization_code");
        Map<?, ?> token;
        try {
            token = postForm(form);
        } catch (RestClientResponseException e) {
            if (GoogleHttp.isInvalidGrant(e, objectMapper)) {
                throw new BusinessException(ErrorCode.CALENDAR_AUTHORIZATION_INVALID);
            }
            throw new BusinessException(ErrorCode.EXTERNAL_SERVICE_ERROR);
        } catch (RestClientException e) {
            throw new BusinessException(ErrorCode.EXTERNAL_SERVICE_ERROR);
        }
        String refresh = token == null ? null : asString(token.get("refresh_token"));
        String access = token == null ? null : asString(token.get("access_token"));
        if (!StringUtils.hasText(refresh) || !StringUtils.hasText(access)) {
            throw new BusinessException(ErrorCode.CALENDAR_AUTHORIZATION_INVALID);
        }
        return new TokenExchange(refresh, access, asString(token.get("scope")));
    }

    /** 실패는 {@link CalendarGatewayException} — 권한 철회는 {@link Kind#INVALID_GRANT}. */
    public String refreshAccessToken(String refreshToken) {
        requireConfigured();
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("client_id", clientId);
        form.add("client_secret", clientSecret);
        form.add("refresh_token", refreshToken);
        form.add("grant_type", "refresh_token");
        Map<?, ?> token;
        try {
            token = postForm(form);
        } catch (RestClientException e) {
            throw GoogleHttp.classify("token.refresh", e, objectMapper);
        }
        String access = token == null ? null : asString(token.get("access_token"));
        if (!StringUtils.hasText(access)) {
            throw new CalendarGatewayException(
                    Kind.NON_RETRYABLE, "token.refresh: access_token 없음");
        }
        return access;
    }

    public GoogleUser userInfo(String accessToken) {
        Map<?, ?> info;
        try {
            info =
                    restClient
                            .get()
                            .uri(endpoints.userinfo())
                            .header("Authorization", "Bearer " + accessToken)
                            .retrieve()
                            .body(Map.class);
        } catch (RestClientException e) {
            throw new BusinessException(ErrorCode.EXTERNAL_SERVICE_ERROR);
        }
        if (info == null || !StringUtils.hasText(asString(info.get("sub")))) {
            throw new BusinessException(ErrorCode.EXTERNAL_SERVICE_ERROR);
        }
        return new GoogleUser(asString(info.get("sub")), asString(info.get("email")));
    }

    /**
     * 폐기가 확인되면(200, 또는 이미 무효라 400) true. 시간 초과 · 연결 끊김 · 5xx 처럼 끝났는지 모르면 false. 토큰은 주소가 아니라 본문으로 보내
     * 접근 로그 · 예외 메시지에 남지 않게 한다.
     */
    public boolean revokeWithinTimeout(String refreshToken) {
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("token", refreshToken);
        try {
            revokeClient
                    .post()
                    .uri(endpoints.revoke())
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .body(form)
                    .retrieve()
                    .toBodilessEntity();
            return true;
        } catch (RestClientResponseException e) {
            return e.getStatusCode().value() == 400;
        } catch (RestClientException e) {
            return false;
        }
    }

    public static boolean hasCalendarScope(String grantedScopes) {
        if (!StringUtils.hasText(grantedScopes)) {
            return false;
        }
        return Arrays.asList(grantedScopes.trim().split("\\s+")).contains(CALENDAR_SCOPE);
    }

    private Map<?, ?> postForm(MultiValueMap<String, String> form) {
        return restClient
                .post()
                .uri(endpoints.token())
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .body(form)
                .retrieve()
                .body(Map.class);
    }

    private void requireConfigured() {
        if (!isConfigured()) {
            throw new BusinessException(
                    ErrorCode.EXTERNAL_SERVICE_ERROR, "캘린더 OAuth 클라이언트가 설정되지 않았습니다.");
        }
    }

    private static String asString(Object o) {
        return o == null ? null : String.valueOf(o);
    }
}
