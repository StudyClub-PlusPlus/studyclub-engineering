package com.studyclub.api.calendar;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

import com.studyclub.api.auth.JwtService;
import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.calendar.CalendarConnectionRepository;
import com.studyclub.domain.calendar.CalendarConnectionStoredStatus;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
@TestPropertySource(
        properties = {
            "google.calendar.client-id=test-client",
            "google.calendar.client-secret=test-secret",
            "google.calendar.redirect-uri=http://localhost:4700/api/calendar/callback",
            "google.calendar.state-secret=local-test-state-secret-min-32-chars",
            "google.calendar.token-keys=v1:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="
        })
class CalendarConnectionIntegrationTest {

    private static final String PATH = "/api/me/calendar-connection";

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwt;
    @Autowired AccountRepository accountRepository;
    @Autowired CalendarConnectionRepository connectionRepository;
    @Autowired StateSigner stateSigner;
    @MockitoBean GoogleCalendarOAuthClient oauthClient;
    @MockitoBean CalendarSyncService syncService;

    @BeforeEach
    void client() {
        rest.getRestTemplate().setRequestFactory(new JdkClientHttpRequestFactory());
    }

    private Account onboardedAccount() {
        Account account =
                accountRepository.save(
                        new Account(
                                "cal-" + UUID.randomUUID() + "@example.com",
                                "n" + UUID.randomUUID().toString().substring(0, 8),
                                null,
                                SystemRole.MEMBER));
        account.completeOnboarding(
                "n" + UUID.randomUUID().toString().replace("-", "").substring(0, 10),
                "Asia/Seoul",
                Instant.now());
        return accountRepository.save(account);
    }

    private HttpHeaders headers(Account account) {
        HttpHeaders h = new HttpHeaders();
        h.setBearerAuth(jwt.issueAccess(String.valueOf(account.getId()), account.getEmail()));
        return h;
    }

    @Test
    @DisplayName("성공 - 연동 전 GET 은 NOT_CONNECTED")
    void statusNotConnected() {
        Account account = onboardedAccount();
        ResponseEntity<Map> res =
                rest.exchange(
                        PATH,
                        org.springframework.http.HttpMethod.GET,
                        new HttpEntity<>(headers(account)),
                        Map.class);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(res.getBody()).containsEntry("status", "NOT_CONNECTED");
        assertThat(res.getBody().get("actions")).isInstanceOf(Map.class);
    }

    @Test
    @DisplayName("성공 - authorization 은 URL 반환")
    void authorizationUrl() {
        Account account = onboardedAccount();
        when(oauthClient.isConfigured()).thenReturn(true);
        when(oauthClient.authorizationUrl(anyString()))
                .thenReturn("https://accounts.google.com/o/oauth2/v2/auth?state=x");
        ResponseEntity<Map> res =
                rest.postForEntity(
                        PATH + "/authorization",
                        new HttpEntity<>(Map.of(), headers(account)),
                        Map.class);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(res.getBody()).containsKey("authorizationUrl");
    }

    @Test
    @DisplayName("성공 - connect 는 202 PENDING")
    void connectAccepted() {
        Account account = onboardedAccount();
        String state = stateSigner.sign(account.getId(), Instant.now());
        when(oauthClient.isConfigured()).thenReturn(true);
        when(oauthClient.exchangeCode("good-code"))
                .thenReturn(
                        new GoogleCalendarOAuthClient.TokenExchange(
                                "refresh-token",
                                "access-token",
                                "openid email calendar.app.created"));
        when(oauthClient.userInfo("access-token"))
                .thenReturn(new GoogleCalendarOAuthClient.GoogleUser("sub-1", "user@example.com"));

        ResponseEntity<Map> res =
                rest.postForEntity(
                        PATH,
                        new HttpEntity<>(
                                Map.of("code", "good-code", "state", state), headers(account)),
                        Map.class);

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
        assertThat(res.getBody()).containsEntry("status", "PENDING");
        assertThat(connectionRepository.findByAccountId(account.getId()))
                .get()
                .extracting("status")
                .isEqualTo(CalendarConnectionStoredStatus.PENDING);
    }
}
