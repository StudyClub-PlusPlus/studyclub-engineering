package com.studyclub.api.auth;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.AccountConsent;
import com.studyclub.domain.account.AccountConsentRepository;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.ConsentType;
import com.studyclub.domain.account.SystemRole;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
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
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;

/** POST /api/me/profile-completion — 개편 전 가입자의 보충 입력 (specs/profile-fields/spec.md). */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
class ProfileCompletionIntegrationTest {

    private static final String PATH = "/api/me/profile-completion";

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwt;
    @Autowired AccountRepository accountRepository;
    @Autowired AccountConsentRepository consentRepository;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void useModernHttpClient() {
        rest.getRestTemplate().setRequestFactory(new JdkClientHttpRequestFactory());
    }

    private Account legacyAccount(boolean discordLinked) {
        String nickname = "l" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        Account account =
                new Account(
                        "legacy-" + UUID.randomUUID() + "@example.com",
                        nickname,
                        null,
                        SystemRole.MEMBER);
        account.completeOnboarding(
                "홍길동", nickname, "BE", "KR", "Seoul", "America/Toronto", Instant.now());
        if (discordLinked) {
            account.linkDiscord(
                    String.valueOf(Math.abs(UUID.randomUUID().getMostSignificantBits())), "handle");
        }
        account = accountRepository.save(account);
        jdbc.update(
                "UPDATE ACCOUNT SET REAL_NAME = NULL, JOB_TITLE = NULL, COUNTRY_CODE = NULL,"
                        + " CITY = NULL, DISCORD_NICKNAME = '신청 때 적은 별명' WHERE ID = ?",
                account.getId());
        return accountRepository.findById(account.getId()).orElseThrow();
    }

    private static Map<String, Object> body(Object additional, Object thirdParty) {
        Map<String, Object> body = new HashMap<>();
        body.put("realName", "진중");
        body.put("jobTitle", "SWE");
        body.put("countryCode", "CA");
        body.put("city", "Vancouver");
        if (additional != null) {
            body.put("additionalPrivacyAgreed", additional);
        }
        if (thirdParty != null) {
            body.put("thirdPartyTransferAgreed", thirdParty);
        }
        return body;
    }

    @SuppressWarnings("rawtypes")
    private ResponseEntity<Map> post(Account account, Map<String, Object> body) {
        HttpHeaders headers = new HttpHeaders();
        if (account != null) {
            headers.setBearerAuth(
                    jwt.issueAccess(String.valueOf(account.getId()), account.getEmail()));
        }
        return rest.exchange(PATH, HttpMethod.POST, new HttpEntity<>(body, headers), Map.class);
    }

    private AccountConsent consent(Account account, ConsentType type) {
        return consentRepository
                .findByAccountIdAndConsentTypeAndConsentVersion(
                        account.getId(), type, type.currentVersion())
                .orElse(null);
    }

    @Test
    @DisplayName("성공 - 미연동 회원은 thirdPartyTransferAgreed 없이 저장되고 PRIVACY_ADDITIONAL 한 행만 남는다")
    void completesUnlinkedAccount() {
        Account account = legacyAccount(false);

        var res = post(account, body(true, null));

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(res.getBody())
                .containsEntry("profileCompleted", true)
                .containsEntry("realName", "진중")
                .containsEntry("jobTitle", "SWE")
                .containsEntry("countryCode", "CA")
                .containsEntry("city", "Vancouver")
                .containsEntry("discordNickname", "진중/SWE/밴쿠버")
                .containsEntry("nickname", account.getNickname())
                .containsEntry("timeZone", "America/Toronto");
        Account saved = accountRepository.findById(account.getId()).orElseThrow();
        assertThat(saved.getDiscordNickname()).isEqualTo("진중/SWE/밴쿠버");
        assertThat(consent(account, ConsentType.PRIVACY_ADDITIONAL)).isNotNull();
        assertThat(consent(account, ConsentType.PRIVACY_ADDITIONAL).getConsentVersion())
                .isEqualTo("1.0");
        assertThat(consent(account, ConsentType.THIRD_PARTY_TRANSFER)).isNull();
        assertThat(consent(account, ConsentType.PRIVACY_POLICY)).isNull();
    }

    @Test
    @DisplayName("성공 - 미연동 회원이 thirdPartyTransferAgreed 를 보내도 무시한다")
    void ignoresThirdPartyForUnlinked() {
        Account account = legacyAccount(false);

        var res = post(account, body(true, true));

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(consent(account, ConsentType.THIRD_PARTY_TRANSFER)).isNull();
    }

    @Test
    @DisplayName("성공 - 연동 회원은 둘 다 true 여야 하고 동의 두 행이 남는다")
    void completesLinkedAccount() {
        Account account = legacyAccount(true);

        var res = post(account, body(true, true));

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(res.getBody()).containsEntry("profileCompleted", true);
        assertThat(consent(account, ConsentType.PRIVACY_ADDITIONAL)).isNotNull();
        assertThat(consent(account, ConsentType.THIRD_PARTY_TRANSFER)).isNotNull();
    }

    @Test
    @DisplayName("400 - 연동 회원인데 thirdPartyTransferAgreed 가 없거나 false 면 아무것도 저장하지 않는다")
    void linkedAccountNeedsThirdPartyAgreement() {
        Account account = legacyAccount(true);

        var missing = post(account, body(true, null));
        var declined = post(account, body(true, false));

        assertThat(missing.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(declined.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        Account saved = accountRepository.findById(account.getId()).orElseThrow();
        assertThat(saved.isProfileCompleted()).isFalse();
        assertThat(saved.getDiscordNickname()).isEqualTo("신청 때 적은 별명");
        assertThat(consent(account, ConsentType.PRIVACY_ADDITIONAL)).isNull();
    }

    @Test
    @DisplayName("성공 - 연동 회원의 같은 버전 THIRD_PARTY_TRANSFER 행이 이미 있으면 행은 그대로, 동의 시각만 저장 시각으로 갱신한다")
    void reaffirmsExistingThirdPartyRow() {
        Account account = legacyAccount(true);
        AccountConsent old =
                consentRepository.save(
                        new AccountConsent(
                                account.getId(),
                                ConsentType.THIRD_PARTY_TRANSFER,
                                true,
                                Instant.parse("2020-01-01T00:00:00Z"),
                                ConsentType.THIRD_PARTY_TRANSFER.currentVersion()));

        var res = post(account, body(true, true));

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        AccountConsent after = consent(account, ConsentType.THIRD_PARTY_TRANSFER);
        assertThat(after.getId()).isEqualTo(old.getId());
        assertThat(after.isAgreed()).isTrue();
        assertThat(after.getAgreedAt()).isAfter(Instant.parse("2021-01-01T00:00:00Z"));
    }

    @Test
    @DisplayName("400 - additionalPrivacyAgreed 가 없거나 false 면 거절")
    void requiresAdditionalPrivacy() {
        Account account = legacyAccount(false);

        assertThat(post(account, body(null, null)).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(post(account, body(false, null)).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(accountRepository.findById(account.getId()).orElseThrow().isProfileCompleted())
                .isFalse();
    }

    @Test
    @DisplayName("400 - 네 값은 온보딩과 같은 검증기를 쓴다: 다른 나라 도시 · 이모지 이름 · 11자 직군")
    void sharesValidation() {
        Account account = legacyAccount(false);
        Map<String, Object> bad = body(true, null);
        bad.put("realName", "홍길동😀");
        bad.put("jobTitle", "가".repeat(11));
        bad.put("countryCode", "KR");
        bad.put("city", "Seattle");

        var res = post(account, bad);

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(res.getBody()).containsEntry("errorCode", "INVALID_INPUT");
        assertThat((String) res.getBody().get("errorMessage"))
                .contains("realName:", "jobTitle:", "city:");
        assertThat(accountRepository.findById(account.getId()).orElseThrow().isProfileCompleted())
                .isFalse();
    }

    @Test
    @DisplayName("400 - 이름 끝의 줄바꿈 · 직군 앞의 탭은 trim 전 원문에서 거절하고 아무것도 저장하지 않는다")
    void rejectsControlCharsAtEdgesOfRawValue() {
        Account account = legacyAccount(false);
        Map<String, Object> bad = body(true, null);
        bad.put("realName", "홍길동\n");
        bad.put("jobTitle", "\t백엔드");

        var res = post(account, bad);

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat((String) res.getBody().get("errorMessage")).contains("realName:", "jobTitle:");
        Account saved = accountRepository.findById(account.getId()).orElseThrow();
        assertThat(saved.isProfileCompleted()).isFalse();
        assertThat(saved.getRealName()).isNull();
    }

    @Test
    @DisplayName("400 - NBSP · BOM 만 있는 이름은 빈 값으로 거절한다 (화면의 trim() 과 같은 기준)")
    void rejectsNameOfOnlyNonBreakingSpaces() {
        Account account = legacyAccount(false);
        Map<String, Object> bad = body(true, null);
        bad.put("realName", "\u00A0\u202F\uFEFF");

        var res = post(account, bad);

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat((String) res.getBody().get("errorMessage")).contains("realName:");
        assertThat(accountRepository.findById(account.getId()).orElseThrow().isProfileCompleted())
                .isFalse();
    }

    @Test
    @DisplayName("200 - 이미 완성된 계정이 다른 값으로 호출하면 현재 상태를 돌려주고 값은 바뀌지 않는다 (검증보다 먼저)")
    void completedAccountIsIdempotent() {
        Account account = legacyAccount(false);
        assertThat(post(account, body(true, null)).getStatusCode()).isEqualTo(HttpStatus.OK);

        Map<String, Object> other = body(null, null);
        other.put("realName", "다른사람");
        var res = post(account, other);

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(res.getBody()).containsEntry("realName", "진중");
        assertThat(accountRepository.findById(account.getId()).orElseThrow().getRealName())
                .isEqualTo("진중");
    }

    @Test
    @DisplayName("403 ONBOARDING_REQUIRED - 온보딩 미완료 계정")
    void notOnboarded() {
        Account account =
                accountRepository.save(
                        new Account(
                                "fresh-" + UUID.randomUUID() + "@example.com",
                                "account_" + UUID.randomUUID().toString().substring(0, 12),
                                null,
                                SystemRole.MEMBER));

        var res = post(account, body(true, null));

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(res.getBody()).containsEntry("errorCode", "ONBOARDING_REQUIRED");
    }

    @Test
    @DisplayName("401 - 토큰 없음")
    void unauthorized() {
        assertThat(post(null, body(true, null)).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    @DisplayName("동시에 두 번 호출해도 한 번만 저장하고 동의 행은 중복되지 않는다")
    void concurrentCallsSaveOnce() throws Exception {
        Account account = legacyAccount(false);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CyclicBarrier barrier = new CyclicBarrier(2);
        try {
            List<Future<HttpStatus>> futures = new ArrayList<>();
            for (int i = 0; i < 2; i++) {
                futures.add(
                        pool.submit(
                                () -> {
                                    barrier.await();
                                    return HttpStatus.valueOf(
                                            post(account, body(true, null))
                                                    .getStatusCode()
                                                    .value());
                                }));
            }
            for (Future<HttpStatus> f : futures) {
                assertThat(f.get()).isEqualTo(HttpStatus.OK);
            }
        } finally {
            pool.shutdownNow();
        }

        assertThat(
                        consentRepository.findByAccountId(account.getId()).stream()
                                .filter(c -> c.getConsentType() == ConsentType.PRIVACY_ADDITIONAL)
                                .count())
                .isEqualTo(1);
    }

    @Test
    @DisplayName("연동하지 않은 회원의 보충 입력 별명은 사용자 사이트에는 안 보이고 본인 응답에는 실린다")
    void nicknameVisibleOnlyWhenLinked() {
        Account account = legacyAccount(false);
        post(account, body(true, null));

        Account saved = accountRepository.findById(account.getId()).orElseThrow();
        assertThat(saved.visibleDiscordNickname()).isNull();
        assertThat(saved.getDiscordNickname()).isEqualTo("진중/SWE/밴쿠버");
    }
}
