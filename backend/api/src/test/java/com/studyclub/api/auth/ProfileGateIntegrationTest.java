package com.studyclub.api.auth;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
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
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * 프로필 게이트 — {@code @RequireOnboarding} 이 기본으로 프로필 완성도 본다 (specs/profile-fields/spec.md 「프로필 완성 판정과
 * 게이트」). 가드는 컨트롤러 앞에서 걸리므로 대상 리소스가 없어도 가드 결과(403 코드)를 가려낼 수 있다.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
class ProfileGateIntegrationTest {

    private record Call(HttpMethod method, String path) {
        @Override
        public String toString() {
            return method + " " + path;
        }
    }

    private static Call call(HttpMethod method, String path) {
        return new Call(method, path);
    }

    /** 보충 전에는 막히는 API. 가드가 없던 곳에 새로 붙인 것도 들어 있다. */
    private static final List<Call> BLOCKED =
            List.of(
                    call(HttpMethod.POST, "/api/studies/1/applications"),
                    call(HttpMethod.POST, "/api/studies/1/meetings"),
                    call(HttpMethod.PUT, "/api/studies/1/meetings/1"),
                    call(HttpMethod.DELETE, "/api/studies/1/meetings"),
                    call(HttpMethod.PUT, "/api/studies/1/meetings/1/presenters/1/me"),
                    call(HttpMethod.DELETE, "/api/studies/1/meetings/1/presenters/1/me"),
                    call(HttpMethod.POST, "/api/studies/1/groups/1/notices"),
                    call(HttpMethod.GET, "/api/studies/1/groups/1/notices/compose"),
                    call(HttpMethod.GET, "/api/studies/1/groups/1/notices"),
                    call(HttpMethod.PUT, "/api/studies/1/groups/1/rules"),
                    call(HttpMethod.POST, "/api/me/discord/link"),
                    call(HttpMethod.POST, "/api/feedbacks"),
                    call(HttpMethod.GET, "/api/me/bookmarks"),
                    call(HttpMethod.POST, "/api/me/bookmarks/1"),
                    call(HttpMethod.DELETE, "/api/me/bookmarks/1"),
                    call(HttpMethod.GET, "/api/me/studies/1/attendances"),
                    call(HttpMethod.POST, "/api/me/studies/1/attendances"),
                    call(HttpMethod.PUT, "/api/me/studies/1/meetings/1/retro"),
                    call(HttpMethod.PUT, "/api/studies/1/meetings/1/retros/1/likes/GOOD"),
                    call(HttpMethod.PATCH, "/api/me"),
                    call(HttpMethod.PUT, "/api/me/profile-image"),
                    call(HttpMethod.DELETE, "/api/me/profile-image"),
                    call(HttpMethod.GET, "/api/me/marketing-consent"),
                    call(HttpMethod.PUT, "/api/me/marketing-consent"));

    /** 보충 전에도 열린 API. 기존 검증은 그대로라 404 등은 나와도 두 가드 코드는 나오지 않는다. */
    private static final List<Call> OPEN =
            List.of(
                    call(HttpMethod.GET, "/api/me"),
                    call(HttpMethod.DELETE, "/api/me/discord/link"),
                    call(HttpMethod.GET, "/api/me/studies"),
                    call(HttpMethod.GET, "/api/me/studies/1"),
                    call(HttpMethod.GET, "/api/studies/1/meetings"),
                    call(HttpMethod.GET, "/api/me/events"),
                    call(HttpMethod.GET, "/api/events/1/registrations/me"),
                    call(HttpMethod.DELETE, "/api/events/1/registrations/me"),
                    call(HttpMethod.POST, "/api/events/1/registrations"),
                    call(HttpMethod.GET, "/api/studies/1/applications/me"),
                    call(HttpMethod.GET, "/api/me/feedbacks"),
                    call(HttpMethod.GET, "/api/me/feedbacks/1"),
                    call(HttpMethod.GET, "/api/me/feedbacks/1/images/1"),
                    call(HttpMethod.GET, "/api/studies"),
                    call(HttpMethod.GET, "/api/events"));

    private static final List<Call> RETRO_READS =
            List.of(
                    call(HttpMethod.GET, "/api/me/studies/1/retros/status"),
                    call(HttpMethod.GET, "/api/studies/1/meetings/1/retros"));

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwt;
    @Autowired AccountRepository accountRepository;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void useModernHttpClient() {
        rest.getRestTemplate().setRequestFactory(new JdkClientHttpRequestFactory());
    }

    private Account account(SystemRole role, boolean onboarded, boolean profile) {
        String nickname = "g" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        Account account =
                new Account("gate-" + UUID.randomUUID() + "@example.com", nickname, null, role);
        if (onboarded) {
            account.completeOnboarding(
                    "홍길동", nickname, "BE", "KR", "Seoul", "Asia/Seoul", Instant.now());
        }
        account = accountRepository.save(account);
        if (onboarded && !profile) {
            jdbc.update(
                    "UPDATE ACCOUNT SET REAL_NAME = NULL, JOB_TITLE = NULL, COUNTRY_CODE = NULL,"
                            + " CITY = NULL WHERE ID = ?",
                    account.getId());
        }
        return account;
    }

    private ResponseEntity<String> exchange(Account account, Call call) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(jwt.issueAccess(String.valueOf(account.getId()), account.getEmail()));
        Object body = call.method() == HttpMethod.GET ? null : Map.of();
        return rest.exchange(
                call.path(), call.method(), new HttpEntity<>(body, headers), String.class);
    }

    private static final java.util.regex.Pattern ERROR_CODE =
            java.util.regex.Pattern.compile("\"errorCode\"\\s*:\\s*\"([A-Z_]+)\"");

    /** 응답이 이미지 등 JSON 이 아닐 수 있어 본문 문자열에서 오류 코드만 뽑는다. */
    private static String errorCode(ResponseEntity<String> response) {
        if (response.getBody() == null) {
            return null;
        }
        var matcher = ERROR_CODE.matcher(response.getBody());
        return matcher.find() ? matcher.group(1) : null;
    }

    @Test
    @DisplayName("프로필 미완성 회원: 막힌 API 는 403 PROFILE_REQUIRED")
    void incompleteProfileIsBlocked() {
        Account legacy = account(SystemRole.MEMBER, true, false);

        for (Call blocked : BLOCKED) {
            var response = exchange(legacy, blocked);
            assertThat(response.getStatusCode().value()).as(blocked.toString()).isEqualTo(403);
            assertThat(errorCode(response)).as(blocked.toString()).isEqualTo("PROFILE_REQUIRED");
        }
    }

    @Test
    @DisplayName("프로필 미완성 회원: 열어 둔 API 는 가드가 막지 않는다 (기존 검증은 그대로)")
    void incompleteProfileCanUseOpenApis() {
        Account legacy = account(SystemRole.MEMBER, true, false);

        for (Call open : OPEN) {
            var response = exchange(legacy, open);
            assertThat(errorCode(response))
                    .as(open.toString())
                    .isNotIn("PROFILE_REQUIRED", "ONBOARDING_REQUIRED");
        }
    }

    @Test
    @DisplayName("프로필 완성 회원: 같은 API 도 가드는 통과한다")
    void completeProfilePassesGuard() {
        Account complete = account(SystemRole.MEMBER, true, true);

        for (Call blocked : BLOCKED) {
            assertThat(errorCode(exchange(complete, blocked)))
                    .as(blocked.toString())
                    .isNotIn("PROFILE_REQUIRED", "ONBOARDING_REQUIRED");
        }
    }

    @Test
    @DisplayName("온보딩 미완료 회원이 막힌 API 를 부르면 프로필보다 먼저 ONBOARDING_REQUIRED")
    void onboardingComesBeforeProfile() {
        Account fresh = account(SystemRole.MEMBER, false, false);

        for (Call blocked : Stream.concat(BLOCKED.stream(), RETRO_READS.stream()).toList()) {
            assertThat(errorCode(exchange(fresh, blocked)))
                    .as(blocked.toString())
                    .isEqualTo("ONBOARDING_REQUIRED");
        }
    }

    @Test
    @DisplayName("회고 상태 · 목록: 프로필 미완성 캡틴은 통과하고 크루는 PROFILE_REQUIRED")
    void retroReadsSkipProfileForAdminOnly() {
        Account captain = account(SystemRole.ADMIN, true, false);
        Account crew = account(SystemRole.MEMBER, true, false);

        for (Call read : RETRO_READS) {
            assertThat(errorCode(exchange(captain, read)))
                    .as("captain " + read)
                    .isNotIn("PROFILE_REQUIRED", "ONBOARDING_REQUIRED");
            assertThat(errorCode(exchange(crew, read)))
                    .as("crew " + read)
                    .isEqualTo("PROFILE_REQUIRED");
        }
    }

    @Test
    @DisplayName("보충 입력 API 는 프로필 미완성도 가드를 통과하고, 백오피스는 프로필을 보지 않는다")
    void completionAndAdminAreNotGated() {
        Account captain = account(SystemRole.ADMIN, true, false);

        var completion = exchange(captain, call(HttpMethod.POST, "/api/me/profile-completion"));
        var admin = exchange(captain, call(HttpMethod.GET, "/api/admin/users"));

        assertThat(errorCode(completion)).isNotIn("PROFILE_REQUIRED", "ONBOARDING_REQUIRED");
        assertThat(errorCode(admin)).isNotIn("PROFILE_REQUIRED", "ONBOARDING_REQUIRED");
        assertThat(admin.getStatusCode().value()).isEqualTo(200);
    }
}
