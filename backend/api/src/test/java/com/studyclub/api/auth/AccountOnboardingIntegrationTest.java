package com.studyclub.api.auth;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.AccountConsentRepository;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.ConsentType;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.account.UserRegisteredEvent;
import com.studyclub.notification.NotificationChannel;
import com.studyclub.notification.NotificationEventType;
import com.studyclub.notification.NotificationTemplate;
import com.studyclub.notification.NotificationTemplateRepository;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.JdkClientHttpRequestFactory;

/**
 * POST /accounts/onboarding — 성공 1건 + 실패 코어 (testing-guide.md). 조합 폭발(닉네임 규칙 세부 등)은 {@link
 * NicknamePolicyTest} 가 단위로 덮는다.
 *
 * <p>{@code UserRegisteredEvent} 발행 검증에 Spring 의 {@code ApplicationEvents} 테스트 유틸을 쓰지 않는다 — 그건
 * "테스트를 실행한 스레드"에서 발행된 이벤트만 기록하는데, {@code TestRestTemplate}(RANDOM_PORT)은 실제 서블릿 컨테이너 스레드에서 요청을
 * 처리하므로 이벤트가 그 스레드에서 발행돼 기록되지 않는다. 대신 진짜 리스너 빈을 등록해 스레드와 무관하게 기록한다.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
@Import(AccountOnboardingIntegrationTest.RecordingConfig.class)
class AccountOnboardingIntegrationTest {

    @Autowired TestRestTemplate rest;

    @Autowired JwtService jwt;

    @Autowired AccountRepository accountRepository;

    @Autowired AccountConsentRepository accountConsentRepository;

    @Autowired RecordingUserRegisteredEventListener eventRecorder;

    @Autowired NotificationTemplateRepository notificationTemplateRepository;

    @TestConfiguration
    static class RecordingConfig {
        @Bean
        RecordingUserRegisteredEventListener recordingUserRegisteredEventListener() {
            return new RecordingUserRegisteredEventListener();
        }
    }

    static class RecordingUserRegisteredEventListener {
        private final List<UserRegisteredEvent> received = new CopyOnWriteArrayList<>();

        @EventListener
        void on(UserRegisteredEvent event) {
            received.add(event);
        }

        List<UserRegisteredEvent> received() {
            return received;
        }
    }

    @BeforeEach
    void useModernHttpClient() {
        // ApiIntegrationTest 의 이유와 동일 — 바디 있는 POST 에 4xx 가 오면 레거시 클라이언트가 못 읽는다.
        rest.getRestTemplate().setRequestFactory(new JdkClientHttpRequestFactory());
    }

    /**
     * Flyway 가 꺼진 테스트 환경(H2, ddl-auto=create-drop)이라 마이그레이션이 시딩하는 웰컴메일 템플릿이 없다 — 직접 심는다 ({@code
     * WelcomeEmailNotificationIntegrationTest} 와 동일). 없으면 온보딩 완료마다 {@code
     * NotificationCreationService} 가 "템플릿을 찾을 수 없다" ERROR 로그를 남긴다 — 이 테스트는 알림 생성 자체를 검증하지 않지만, 온보딩
     * 완료 이벤트가 실제로 그 리스너를 거치므로 시딩이 필요하다.
     */
    @BeforeEach
    void seedWelcomeEmailTemplateIfMissing() {
        boolean missing =
                notificationTemplateRepository
                        .findAllByEventTypeAndChannelOrderByIdAsc(
                                NotificationEventType.USER_REGISTERED, NotificationChannel.EMAIL)
                        .isEmpty();
        if (missing) {
            notificationTemplateRepository.save(
                    new NotificationTemplate(
                            NotificationEventType.USER_REGISTERED,
                            NotificationChannel.EMAIL,
                            "StudyClub에 오신 걸 환영합니다",
                            "안녕하세요, {{nickname}}님."));
        }
    }

    private Account seedUnonboardedAccount() {
        String email = "onboarding-" + UUID.randomUUID() + "@example.com";
        String tempNickname =
                "account_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        return accountRepository.save(new Account(email, tempNickname, null, SystemRole.MEMBER));
    }

    /** 테스트마다 겹치지 않는 닉네임 — DB(H2)는 테스트 사이에 초기화되지 않으므로 리터럴을 공유하면 순서에 따라 409가 섞여 든다. */
    private String uniqueNickname() {
        return "n" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
    }

    private HttpEntity<Map<String, Object>> authenticatedBody(
            Account account, Map<String, Object> body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(jwt.issueAccess(String.valueOf(account.getId()), account.getEmail()));
        return new HttpEntity<>(body, headers);
    }

    private Map<String, Object> validRequest(String nickname) {
        return Map.of(
                "age14Confirmed",
                true,
                "termsOfServiceAgreed",
                true,
                "privacyPolicyAgreed",
                true,
                "marketingAgreed",
                false,
                "realName",
                "홍길동",
                "nickname",
                nickname,
                "jobTitle",
                "BE",
                "countryCode",
                "KR",
                "city",
                "Seoul",
                "timeZone",
                "Asia/Seoul");
    }

    @Test
    @DisplayName("성공 - 유효한 요청은 닉네임·타임존·완료시각을 반영하고 동의 3행을 남기고 이벤트를 정확히 1회 낸다")
    void completesOnboarding() {
        Account account = seedUnonboardedAccount();
        String nickname = uniqueNickname();

        var response =
                rest.exchange(
                        "/accounts/onboarding",
                        HttpMethod.POST,
                        authenticatedBody(account, validRequest(nickname)),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).containsEntry("nickname", nickname);
        assertThat(response.getBody()).containsEntry("timeZone", "Asia/Seoul");
        assertThat(response.getBody().get("onboardingCompletedAt")).isNotNull();

        var savedConsents = accountConsentRepository.findByAccountId(account.getId());
        assertThat(savedConsents).hasSize(3);
        assertThat(savedConsents)
                .anySatisfy(
                        c -> {
                            assertThat(c.getConsentType()).isEqualTo(ConsentType.MARKETING);
                            assertThat(c.isAgreed()).isFalse();
                        });
        assertThat(savedConsents)
                .allSatisfy(
                        c ->
                                assertThat(c.getConsentVersion())
                                        .isEqualTo(c.getConsentType().currentVersion()));
        // 게시한 약관 버전을 코드가 아니라 값으로 못 박는다 — 문안을 개정하고 버전을 안 올리거나 반대로 올리는 실수를 잡는다
        assertThat(savedConsents)
                .filteredOn(c -> c.getConsentType() == ConsentType.TERMS_OF_SERVICE)
                .singleElement()
                .satisfies(c -> assertThat(c.getConsentVersion()).isEqualTo("1.1"));
        assertThat(savedConsents)
                .filteredOn(c -> c.getConsentType() == ConsentType.PRIVACY_POLICY)
                .singleElement()
                .satisfies(c -> assertThat(c.getConsentVersion()).isEqualTo("2.0"));

        assertThat(
                        eventRecorder.received().stream()
                                .filter(e -> e.accountId().equals(account.getId())))
                .singleElement()
                .satisfies(
                        e -> {
                            // 공통 계약 메타 (specs/domain-events/spec.md)
                            assertThat(e.eventId()).isNotNull();
                            assertThat(e.occurredAt()).isNotNull();
                            assertThat(e.name()).isEqualTo("user.registered");
                            assertThat(e.aggregateType()).isEqualTo("account");
                            assertThat(e.aggregateId()).isEqualTo(account.getId().toString());
                            assertThat(e.actorId()).isEqualTo(account.getId().toString());
                        });
    }

    @Test
    @DisplayName("실패 - 토큰 없이 온보딩을 완료하려 하면 401 + errorCode UNAUTHORIZED")
    void rejectsUnauthenticated() {
        var response =
                rest.postForEntity(
                        "/accounts/onboarding", validRequest(uniqueNickname()), Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(response.getBody()).containsEntry("errorCode", "UNAUTHORIZED");
    }

    @Test
    @DisplayName("실패 - 약관 미동의는 400 + errorCode INVALID_INPUT, 어느 필드인지 메시지에 담긴다")
    void rejectsWithoutTermsAgreement() {
        Account account = seedUnonboardedAccount();
        Map<String, Object> body = new HashMap<>(validRequest(uniqueNickname()));
        body.put("termsOfServiceAgreed", false);

        var response =
                rest.exchange(
                        "/accounts/onboarding",
                        HttpMethod.POST,
                        authenticatedBody(account, body),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
        assertThat(response.getBody().get("errorMessage"))
                .asString()
                .contains("termsOfServiceAgreed");
    }

    @ParameterizedTest
    @ValueSource(strings = {"termsOfServiceAgreed", "privacyPolicyAgreed"})
    @DisplayName("필수 boolean 동의값 누락은 400 — 본문 변환 실패로 500 을 내거나 가입을 완료하지 않는다")
    void rejectsMissingConsentWithoutSideEffects(String missingField) {
        Account account = seedUnonboardedAccount();
        Map<String, Object> body = new HashMap<>(validRequest(uniqueNickname()));
        body.remove(missingField);

        var response =
                rest.exchange(
                        "/accounts/onboarding",
                        HttpMethod.POST,
                        authenticatedBody(account, body),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
        Account saved = accountRepository.findById(account.getId()).orElseThrow();
        assertThat(saved.getNickname()).isEqualTo(account.getNickname());
        assertThat(saved.getOnboardingCompletedAt()).isNull();
        assertThat(accountConsentRepository.findByAccountId(account.getId())).isEmpty();
        assertThat(
                        eventRecorder.received().stream()
                                .filter(e -> e.accountId().equals(account.getId())))
                .isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {"false", "null", "missing"})
    @DisplayName("실패 - 만 14세 확인이 false·null·누락이면 가입 상태·동의·이벤트를 남기지 않는다")
    void rejectsUnconfirmedAgeWithoutSideEffects(String ageInput) {
        Account account = seedUnonboardedAccount();
        String originalNickname = account.getNickname();
        Map<String, Object> body = new HashMap<>(validRequest(uniqueNickname()));
        setAgeInput(body, ageInput);

        var response =
                rest.exchange(
                        "/accounts/onboarding",
                        HttpMethod.POST,
                        authenticatedBody(account, body),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
        assertThat(response.getBody().get("errorMessage")).asString().contains("age14Confirmed");
        Account saved = accountRepository.findById(account.getId()).orElseThrow();
        assertThat(saved.getNickname()).isEqualTo(originalNickname);
        assertThat(saved.getTimeZone()).isNull();
        assertThat(saved.getOnboardingCompletedAt()).isNull();
        assertThat(accountConsentRepository.findByAccountId(account.getId())).isEmpty();
        assertThat(
                        eventRecorder.received().stream()
                                .filter(e -> e.accountId().equals(account.getId())))
                .isEmpty();
    }

    private void setAgeInput(Map<String, Object> body, String input) {
        switch (input) {
            case "false" -> body.put("age14Confirmed", false);
            case "null" -> body.put("age14Confirmed", null);
            case "missing" -> body.remove("age14Confirmed");
            default -> throw new IllegalArgumentException(input);
        }
    }

    @Test
    @DisplayName("실패 - 닉네임이 1자면 400 + errorCode INVALID_INPUT")
    void rejectsTooShortNickname() {
        Account account = seedUnonboardedAccount();

        var response =
                rest.exchange(
                        "/accounts/onboarding",
                        HttpMethod.POST,
                        authenticatedBody(account, validRequest("a")),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
        assertThat(response.getBody().get("errorMessage")).asString().contains("nickname");
    }

    @Test
    @DisplayName("실패 - 유효하지 않은 타임존은 400 + errorCode INVALID_INPUT")
    void rejectsInvalidTimeZone() {
        Account account = seedUnonboardedAccount();
        Map<String, Object> body = new HashMap<>(validRequest(uniqueNickname()));
        body.put("timeZone", "Not/AZone");

        var response =
                rest.exchange(
                        "/accounts/onboarding",
                        HttpMethod.POST,
                        authenticatedBody(account, body),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
        assertThat(response.getBody().get("errorMessage")).asString().contains("timeZone");
    }

    @Test
    @DisplayName("성공 - 네 개 목록 밖의 IANA(도쿄)도 받는다. deprecated 링크는 정본 ID 로 저장한다")
    void acceptsAnyIanaAndNormalizes() {
        Account tokyo = seedUnonboardedAccount();
        Map<String, Object> tokyoBody = new HashMap<>(validRequest(uniqueNickname()));
        tokyoBody.put("timeZone", "Asia/Tokyo");
        Account pacific = seedUnonboardedAccount();
        Map<String, Object> pacificBody = new HashMap<>(validRequest(uniqueNickname()));
        pacificBody.put("timeZone", "US/Pacific");

        var tokyoResponse =
                rest.exchange(
                        "/accounts/onboarding",
                        HttpMethod.POST,
                        authenticatedBody(tokyo, tokyoBody),
                        Map.class);
        var pacificResponse =
                rest.exchange(
                        "/accounts/onboarding",
                        HttpMethod.POST,
                        authenticatedBody(pacific, pacificBody),
                        Map.class);

        assertThat(tokyoResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(tokyoResponse.getBody()).containsEntry("timeZone", "Asia/Tokyo");
        assertThat(pacificResponse.getBody()).containsEntry("timeZone", "America/Los_Angeles");
        assertThat(accountRepository.findById(pacific.getId()).orElseThrow().getTimeZone())
                .isEqualTo("America/Los_Angeles");
    }

    @Test
    @DisplayName("실패 - 오프셋만 있는 시간대(+09:00)는 400 — 서울과 도쿄를 가를 수 없다")
    void rejectsOffsetOnlyTimeZone() {
        Account account = seedUnonboardedAccount();
        Map<String, Object> body = new HashMap<>(validRequest(uniqueNickname()));
        body.put("timeZone", "+09:00");

        var response =
                rest.exchange(
                        "/accounts/onboarding",
                        HttpMethod.POST,
                        authenticatedBody(account, body),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
        assertThat(response.getBody().get("errorMessage")).asString().contains("timeZone");
        assertThat(accountRepository.findById(account.getId()).orElseThrow().getTimeZone())
                .isNull();
    }

    @Test
    @DisplayName("성공 - 네 값과 서버 별명을 저장하고 PRIVACY_POLICY 새 버전 행을 남긴다 (PRIVACY_ADDITIONAL 은 없다)")
    void savesProfileFieldsAndConsentVersions() {
        Account account = seedUnonboardedAccount();

        var response =
                rest.exchange(
                        "/accounts/onboarding",
                        HttpMethod.POST,
                        authenticatedBody(account, validRequest(uniqueNickname())),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody())
                .containsEntry("realName", "홍길동")
                .containsEntry("jobTitle", "BE")
                .containsEntry("countryCode", "KR")
                .containsEntry("city", "Seoul")
                .containsEntry("profileCompleted", true)
                .containsEntry("discordNickname", "홍길동/BE/서울");
        var consents = accountConsentRepository.findByAccountId(account.getId());
        assertThat(consents)
                .filteredOn(c -> c.getConsentType() == ConsentType.PRIVACY_POLICY)
                .singleElement()
                .satisfies(c -> assertThat(c.getConsentVersion()).isEqualTo("2.0"));
        assertThat(consents).noneMatch(c -> c.getConsentType() == ConsentType.PRIVACY_ADDITIONAL);
    }

    @Test
    @DisplayName("실패 - 새 필드 네 개 중 하나라도 없으면 400, 아무것도 저장하지 않고 가입 이벤트도 없다")
    void rejectsMissingProfileFields() {
        for (String missing : List.of("realName", "jobTitle", "countryCode", "city")) {
            Account account = seedUnonboardedAccount();
            Map<String, Object> body = new java.util.HashMap<>(validRequest(uniqueNickname()));
            body.remove(missing);

            var response =
                    rest.exchange(
                            "/accounts/onboarding",
                            HttpMethod.POST,
                            authenticatedBody(account, body),
                            Map.class);

            assertThat(response.getStatusCode()).as(missing).isEqualTo(HttpStatus.BAD_REQUEST);
            assertThat((String) response.getBody().get("errorMessage")).contains(missing);
            Account saved = accountRepository.findById(account.getId()).orElseThrow();
            assertThat(saved.getOnboardingCompletedAt()).isNull();
            assertThat(accountConsentRepository.findByAccountId(account.getId())).isEmpty();
            assertThat(
                            eventRecorder.received().stream()
                                    .filter(e -> e.accountId().equals(account.getId())))
                    .isEmpty();
        }
    }

    @Test
    @DisplayName(
            "실패 - 형식 위반은 필드마다 사유를 모아 400: 이름 13자 · '/' · 줄바꿈 · 이모지, 직군 11자 · '/', 소문자 · 없는 국가, 다른 나라 · 한국어 · 별칭 도시")
    void rejectsInvalidProfileFields() {
        List<Map<String, Object>> cases =
                List.of(
                        Map.of("realName", "가".repeat(13)),
                        Map.of("realName", "홍/길동"),
                        Map.of("realName", "홍\n길동"),
                        Map.of("realName", "홍길동\n"),
                        Map.of("jobTitle", "\t백엔드"),
                        Map.of("jobTitle", "BE\n"),
                        Map.of("realName", "홍길동😀"),
                        Map.of("realName", "   "),
                        Map.of("jobTitle", "가".repeat(11)),
                        Map.of("jobTitle", "백/엔드"),
                        Map.of("countryCode", "kr"),
                        Map.of("countryCode", "ZZ"),
                        Map.of("countryCode", "KR", "city", "Seattle"),
                        Map.of("countryCode", "US", "city", "시애틀"),
                        Map.of("countryCode", "US", "city", "LA"));
        for (Map<String, Object> override : cases) {
            Account account = seedUnonboardedAccount();
            Map<String, Object> body = new java.util.HashMap<>(validRequest(uniqueNickname()));
            body.putAll(override);

            var response =
                    rest.exchange(
                            "/accounts/onboarding",
                            HttpMethod.POST,
                            authenticatedBody(account, body),
                            Map.class);

            assertThat(response.getStatusCode())
                    .as(override.toString())
                    .isEqualTo(HttpStatus.BAD_REQUEST);
            assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
            assertThat(accountRepository.findById(account.getId()).orElseThrow().getRealName())
                    .isNull();
        }
    }

    @Test
    @DisplayName("성공 - 직군 프리셋 · 직접 입력 · 직접 입력 10자 · Washington, D.C. · 앞뒤 공백은 trim 해서 저장")
    void acceptsValidProfileVariants() {
        List<Map<String, Object>> cases =
                List.of(
                        Map.of("jobTitle", "백엔드"),
                        Map.of("jobTitle", "가".repeat(10)),
                        Map.of("countryCode", "US", "city", "Washington, D.C."),
                        Map.of("realName", "  홍길동  ", "jobTitle", " PM "));
        for (Map<String, Object> override : cases) {
            Account account = seedUnonboardedAccount();
            Map<String, Object> body = new java.util.HashMap<>(validRequest(uniqueNickname()));
            body.putAll(override);

            var response =
                    rest.exchange(
                            "/accounts/onboarding",
                            HttpMethod.POST,
                            authenticatedBody(account, body),
                            Map.class);

            assertThat(response.getStatusCode()).as(override.toString()).isEqualTo(HttpStatus.OK);
            Account saved = accountRepository.findById(account.getId()).orElseThrow();
            assertThat(saved.getRealName()).isEqualTo(saved.getRealName().strip());
            assertThat(saved.getJobTitle()).isEqualTo(saved.getJobTitle().strip());
        }
    }

    @Test
    @DisplayName("멱등 - 이미 완료된 계정이 다른 네 값을 담아 다시 불러도 200 현재 상태이고 값은 저장되지 않는다")
    void completedAccountKeepsProfileOnRecall() {
        Account account = seedUnonboardedAccount();
        String nickname = uniqueNickname();
        rest.exchange(
                "/accounts/onboarding",
                HttpMethod.POST,
                authenticatedBody(account, validRequest(nickname)),
                Map.class);
        Map<String, Object> other = new java.util.HashMap<>(validRequest(uniqueNickname()));
        other.put("realName", "다른사람");
        other.put("city", "Busan");

        var response =
                rest.exchange(
                        "/accounts/onboarding",
                        HttpMethod.POST,
                        authenticatedBody(account, other),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody())
                .containsEntry("realName", "홍길동")
                .containsEntry("city", "Seoul");
    }

    @Test
    @DisplayName("실패 - 이미 다른 계정이 쓰는 닉네임(대소문자 무시)이면 409 + errorCode CONFLICT")
    void rejectsDuplicateNicknameIgnoringCase() {
        String baseNickname = uniqueNickname();
        Account taken = seedUnonboardedAccount();
        taken.completeOnboarding(
                "홍길동",
                baseNickname.toUpperCase(java.util.Locale.ROOT),
                "BE",
                "KR",
                "Seoul",
                "Asia/Seoul",
                Instant.now());
        accountRepository.save(taken);

        Account account = seedUnonboardedAccount();

        var response =
                rest.exchange(
                        "/accounts/onboarding",
                        HttpMethod.POST,
                        authenticatedBody(account, validRequest(baseNickname)),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorCode", "CONFLICT");
    }

    @Test
    @DisplayName("실패 - 사전 조회 후 다른 회원이 선점하면 최종 가입에서 409로 막는다")
    void rejectsNicknameClaimedAfterAvailabilityCheck() {
        Account account = seedUnonboardedAccount();
        String nickname = uniqueNickname();
        var availability =
                rest.exchange(
                        "/api/nicknames/availability?value={value}",
                        HttpMethod.GET,
                        authenticatedBody(account, null),
                        Map.class,
                        nickname);
        assertThat(availability.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(availability.getBody()).containsEntry("available", true);

        Account other = seedUnonboardedAccount();
        var claimed =
                rest.exchange(
                        "/accounts/onboarding",
                        HttpMethod.POST,
                        authenticatedBody(other, validRequest(nickname)),
                        Map.class);
        assertThat(claimed.getStatusCode()).isEqualTo(HttpStatus.OK);

        var response =
                rest.exchange(
                        "/accounts/onboarding",
                        HttpMethod.POST,
                        authenticatedBody(account, validRequest(nickname)),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorCode", "CONFLICT");
        assertThat(
                        accountRepository
                                .findById(account.getId())
                                .orElseThrow()
                                .getOnboardingCompletedAt())
                .isNull();
        assertThat(accountConsentRepository.findByAccountId(account.getId())).isEmpty();
        assertThat(
                        eventRecorder.received().stream()
                                .filter(e -> e.accountId().equals(account.getId())))
                .isEmpty();
    }

    @Test
    @DisplayName("멱등 - 이미 완료된 계정이 다시 호출하면 요청 바디를 무시하고 현재 상태 그대로 200")
    void idempotentOnSecondCall() {
        Account account = seedUnonboardedAccount();
        String originalNickname = uniqueNickname();
        rest.exchange(
                "/accounts/onboarding",
                HttpMethod.POST,
                authenticatedBody(account, validRequest(originalNickname)),
                Map.class);

        // 이미 완료됐으니 다른 사람이 쓰는 닉네임이라도 검증·중복 체크 없이 그대로 통과해야 한다.
        String takenByOther = uniqueNickname();
        Account other = seedUnonboardedAccount();
        other.completeOnboarding("홍길동", takenByOther, "BE", "KR", "Seoul", "UTC", Instant.now());
        accountRepository.save(other);

        var response =
                rest.exchange(
                        "/accounts/onboarding",
                        HttpMethod.POST,
                        authenticatedBody(account, validRequest(takenByOther)),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).containsEntry("nickname", originalNickname);

        assertThat(accountConsentRepository.findByAccountId(account.getId())).hasSize(3);
    }

    @ParameterizedTest
    @ValueSource(strings = {"false", "null", "missing"})
    @DisplayName(
            "멱등 - 이미 완료된 계정은 연령 확인·약관 등 입력이 틀려도 검증 없이 그대로 200 "
                    + "— 로컬 기능 테스트에서 실제로 걸렸던 회귀: 컨트롤러의 @Valid 가 서비스의 멱등 체크보다 먼저 돌면 "
                    + "이미 완료된 계정도 400 을 받는다")
    void idempotentEvenWithInvalidBody(String ageInput) {
        Account account = seedUnonboardedAccount();
        String originalNickname = uniqueNickname();
        rest.exchange(
                "/accounts/onboarding",
                HttpMethod.POST,
                authenticatedBody(account, validRequest(originalNickname)),
                Map.class);

        Map<String, Object> invalidBody = new HashMap<>(validRequest("a"));
        setAgeInput(invalidBody, ageInput);
        invalidBody.put("termsOfServiceAgreed", false);
        invalidBody.put("privacyPolicyAgreed", false);
        invalidBody.put("timeZone", "Not/AZone");

        var response =
                rest.exchange(
                        "/accounts/onboarding",
                        HttpMethod.POST,
                        authenticatedBody(account, invalidBody),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).containsEntry("nickname", originalNickname);
        assertThat(accountConsentRepository.findByAccountId(account.getId())).hasSize(3);
        assertThat(
                        eventRecorder.received().stream()
                                .filter(e -> e.accountId().equals(account.getId())))
                .hasSize(1);
    }

    @Test
    @DisplayName(
            "동시성 - 같은 계정에 동시에 완료 요청이 들어와도 한쪽만 실제로 저장되고 나머지는 그 결과를 그대로 받는다 "
                    + "— 리뷰에서 지적된 회귀: 락 없는 findByEmail 을 먼저 부르면 Hibernate 1차 캐시가 이후의 "
                    + "findByIdForUpdate 결과를 무시해 두 요청 다 '미완료'로 착각하고 409 로 충돌한다")
    void concurrentCompletionRequestsAreConsistent() throws Exception {
        Account account = seedUnonboardedAccount();
        String nickname = uniqueNickname();

        ExecutorService pool = Executors.newFixedThreadPool(2);
        CyclicBarrier barrier = new CyclicBarrier(2);
        Callable<ResponseEntity<Map>> callOnboarding =
                () -> {
                    barrier.await(5, TimeUnit.SECONDS);
                    return rest.exchange(
                            "/accounts/onboarding",
                            HttpMethod.POST,
                            authenticatedBody(account, validRequest(nickname)),
                            Map.class);
                };

        try {
            List<Future<ResponseEntity<Map>>> futures =
                    pool.invokeAll(List.of(callOnboarding, callOnboarding));
            List<ResponseEntity<Map>> responses = new ArrayList<>();
            for (Future<ResponseEntity<Map>> future : futures) {
                responses.add(future.get(10, TimeUnit.SECONDS));
            }

            assertThat(responses)
                    .allSatisfy(r -> assertThat(r.getStatusCode()).isEqualTo(HttpStatus.OK));
            assertThat(responses)
                    .allSatisfy(r -> assertThat(r.getBody()).containsEntry("nickname", nickname));
        } finally {
            pool.shutdown();
        }

        assertThat(accountConsentRepository.findByAccountId(account.getId())).hasSize(3);
        assertThat(
                        eventRecorder.received().stream()
                                .filter(e -> e.accountId().equals(account.getId())))
                .hasSize(1);
    }
}
