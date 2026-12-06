package com.studyclub.api.calendar;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.util.UriComponentsBuilder;

@Component
public class GoogleCalendarOAuthClient {

    private static final String AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
    private static final String TOKEN_URL = "https://oauth2.googleapis.com/token";
    private static final String REVOKE_URL = "https://oauth2.googleapis.com/revoke";
    private static final String USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo";
    private static final String CALENDAR_SCOPE =
            "https://www.googleapis.com/auth/calendar.app.created";
    private static final Duration REVOKE_TIMEOUT = Duration.ofSeconds(5);

    private final RestClient restClient = RestClient.create();

    @Value("${google.calendar.client-id:}")
    private String clientId;

    @Value("${google.calendar.client-secret:}")
    private String clientSecret;

    @Value("${google.calendar.redirect-uri:}")
    private String redirectUri;

    public record TokenExchange(String refreshToken, String accessToken, String scope) {}

    public record GoogleUser(String subject, String email) {}

    public boolean isConfigured() {
        return StringUtils.hasText(clientId)
                && StringUtils.hasText(clientSecret)
                && StringUtils.hasText(redirectUri);
    }

    public String authorizationUrl(String state) {
        requireConfigured();
        return UriComponentsBuilder.fromUriString(AUTH_URL)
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

    public TokenExchange exchangeCode(String code) {
        requireConfigured();
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("code", code);
        form.add("client_id", clientId);
        form.add("client_secret", clientSecret);
        form.add("redirect_uri", redirectUri);
        form.add("grant_type", "authorization_code");
        try {
            Map<?, ?> token =
                    restClient
                            .post()
                            .uri(TOKEN_URL)
                            .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                            .body(form)
                            .retrieve()
                            .body(Map.class);
            if (token == null) {
                throw invalidGrant();
            }
            String refresh = asString(token.get("refresh_token"));
            String access = asString(token.get("access_token"));
            if (!StringUtils.hasText(refresh) || !StringUtils.hasText(access)) {
                throw invalidGrant();
            }
            return new TokenExchange(refresh, access, asString(token.get("scope")));
        } catch (RestClientException e) {
            throw new BusinessException(ErrorCode.EXTERNAL_SERVICE_ERROR);
        }
    }

    public String refreshAccessToken(String refreshToken) {
        requireConfigured();
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("client_id", clientId);
        form.add("client_secret", clientSecret);
        form.add("refresh_token", refreshToken);
        form.add("grant_type", "refresh_token");
        try {
            Map<?, ?> token =
                    restClient
                            .post()
                            .uri(TOKEN_URL)
                            .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                            .body(form)
                            .retrieve()
                            .body(Map.class);
            String access = token == null ? null : asString(token.get("access_token"));
            if (!StringUtils.hasText(access)) {
                throw new BusinessException(ErrorCode.EXTERNAL_SERVICE_ERROR);
            }
            return access;
        } catch (RestClientException e) {
            throw new BusinessException(ErrorCode.EXTERNAL_SERVICE_ERROR);
        }
    }

    public GoogleUser userInfo(String accessToken) {
        try {
            Map<?, ?> info =
                    restClient
                            .get()
                            .uri(USERINFO_URL)
                            .header("Authorization", "Bearer " + accessToken)
                            .retrieve()
                            .body(Map.class);
            if (info == null || !StringUtils.hasText(asString(info.get("sub")))) {
                throw new BusinessException(ErrorCode.EXTERNAL_SERVICE_ERROR);
            }
            return new GoogleUser(asString(info.get("sub")), asString(info.get("email")));
        } catch (RestClientException e) {
            throw new BusinessException(ErrorCode.EXTERNAL_SERVICE_ERROR);
        }
    }

    /** 200 또는 이미 무효(400)면 성공. 그 외는 false */
    public boolean revokeWithinTimeout(String refreshToken) {
        try {
            restClient
                    .post()
                    .uri(uri -> uri.path(REVOKE_URL).queryParam("token", refreshToken).build())
                    .retrieve()
                    .toBodilessEntity();
            return true;
        } catch (RestClientException e) {
            String msg = e.getMessage() == null ? "" : e.getMessage();
            if (msg.contains("400")) {
                return true;
            }
            return false;
        }
    }

    public static boolean hasCalendarScope(String scopeHeader) {
        if (!StringUtils.hasText(scopeHeader)) {
            return false;
        }
        List<String> parts = List.of(scopeHeader.split("\\s+"));
        return parts.stream().anyMatch(s -> s.contains("calendar.app.created"));
    }

    private void requireConfigured() {
        if (!isConfigured()) {
            throw new BusinessException(
                    ErrorCode.EXTERNAL_SERVICE_ERROR, "캘린더 OAuth 클라이언트가 설정되지 않았습니다.");
        }
    }

    private static BusinessException invalidGrant() {
        return new BusinessException(ErrorCode.CALENDAR_AUTHORIZATION_INVALID);
    }

    private static String asString(Object o) {
        return o == null ? null : String.valueOf(o);
    }
}
