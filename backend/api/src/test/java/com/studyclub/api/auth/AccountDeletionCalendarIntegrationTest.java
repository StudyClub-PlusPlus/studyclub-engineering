package com.studyclub.api.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.studyclub.api.calendar.GoogleCalendarOAuthClient;
import com.studyclub.api.calendar.TokenCipher;
import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.calendar.CalendarConnection;
import com.studyclub.domain.calendar.CalendarConnectionRepository;
import com.studyclub.domain.calendar.CalendarConnectionStoredStatus;
import com.studyclub.domain.calendar.CalendarEventLink;
import com.studyclub.domain.calendar.CalendarEventLinkRepository;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/** 탈퇴 때 캘린더 연동 정리 (specs/calendar §동기화 규칙 「탈퇴」, specs/user-leave/spec.md). */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
@TestPropertySource(
        properties = {
            "google.calendar.token-keys=v1:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
            "calendar.reconcile.enabled=false"
        })
class AccountDeletionCalendarIntegrationTest {

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwt;
    @Autowired JdbcTemplate jdbc;
    @Autowired AccountRepository accountRepository;
    @Autowired CalendarConnectionRepository connectionRepository;
    @Autowired CalendarEventLinkRepository linkRepository;
    @Autowired TokenCipher tokenCipher;
    @MockitoBean GoogleCalendarOAuthClient oauthClient;

    @BeforeEach
    void client() {
        rest.getRestTemplate().setRequestFactory(new JdkClientHttpRequestFactory());
    }

    @Test
    @DisplayName(
            "성공 - 연동 행 · 대응 기록을 지우고, 구글 토큰 폐기는 커밋 뒤에 부른다 — 외부 호출 동안 잠금을 잡지 않고, 롤백된 탈퇴가 토큰만 폐기하지 않게")
    void revokesAfterCommit() {
        Account account = seedAccount();
        CalendarConnection connection =
                seedConnection(account, tokenCipher.encrypt("refresh-token"));
        AtomicReference<Integer> rowsSeenByRevoke = new AtomicReference<>();
        when(oauthClient.revokeWithinTimeout("refresh-token"))
                .thenAnswer(
                        invocation -> {
                            // 다른 스레드(다른 DB 연결)는 커밋된 것만 본다
                            rowsSeenByRevoke.set(
                                    CompletableFuture.supplyAsync(
                                                    () ->
                                                            jdbc.queryForObject(
                                                                    "select count(*) from CALENDAR_CONNECTION where ID = ?",
                                                                    Integer.class,
                                                                    connection.getId()))
                                            .get(5, TimeUnit.SECONDS));
                            return true;
                        });

        var res = deleteMe(account);

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        verify(oauthClient).revokeWithinTimeout("refresh-token");
        assertThat(rowsSeenByRevoke.get()).isZero();
        assertThat(connectionRepository.findById(connection.getId())).isEmpty();
        assertThat(linkRepository.findByCalendarConnectionId(connection.getId())).isEmpty();
    }

    @Test
    @DisplayName("성공 - 토큰을 복호화하지 못해도(키 교체 · 손상) 탈퇴는 끝나고 폐기만 건너뛴다")
    void unreadableTokenDoesNotBlockDeletion() {
        Account account = seedAccount();
        CalendarConnection connection =
                seedConnection(account, "v1:gone:AAAA".getBytes(StandardCharsets.UTF_8));

        var res = deleteMe(account);

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(accountRepository.findById(account.getId())).isEmpty();
        assertThat(connectionRepository.findById(connection.getId())).isEmpty();
        verify(oauthClient, never()).revokeWithinTimeout(anyString());
    }

    @Test
    @DisplayName("성공 - 폐기 호출이 예외를 던져도 탈퇴 응답은 204 다 (커밋 뒤 최선 노력)")
    void revokeFailureIsSwallowed() {
        Account account = seedAccount();
        seedConnection(account, tokenCipher.encrypt("refresh-token"));
        when(oauthClient.revokeWithinTimeout(anyString()))
                .thenThrow(new IllegalStateException("boom"));

        var res = deleteMe(account);

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(accountRepository.findById(account.getId())).isEmpty();
    }

    private Account seedAccount() {
        String nickname = "n" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        Account account =
                accountRepository.save(
                        new Account(
                                "leave-cal-" + UUID.randomUUID() + "@example.com",
                                nickname,
                                null,
                                SystemRole.MEMBER));
        account.completeOnboarding(
                "홍길동", nickname, "BE", "KR", "Seoul", "Asia/Seoul", Instant.now());
        return accountRepository.save(account);
    }

    private CalendarConnection seedConnection(Account account, byte[] token) {
        CalendarConnection connection =
                connectionRepository.save(
                        CalendarConnection.builder()
                                .accountId(account.getId())
                                .status(CalendarConnectionStoredStatus.CONNECTED)
                                .googleSubject("sub-1")
                                .googleEmail("me@example.com")
                                .refreshTokenEnc(token)
                                .encKeyId("v1")
                                .calendarId("cal-1")
                                .connectStartedAt(Instant.now())
                                .connectedAt(Instant.now())
                                .connectCount(1)
                                .attemptReconnect(false)
                                .build());
        linkRepository.save(
                CalendarEventLink.builder()
                        .calendarConnection(connection)
                        .studyMeetingId(1L)
                        .googleEventId("scmtg1")
                        .syncHash("h")
                        .startsAt(Instant.now())
                        .build());
        return connection;
    }

    private org.springframework.http.ResponseEntity<Map> deleteMe(Account account) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(jwt.issueAccess(String.valueOf(account.getId()), account.getEmail()));
        return rest.exchange("/api/me", HttpMethod.DELETE, new HttpEntity<>(headers), Map.class);
    }
}
