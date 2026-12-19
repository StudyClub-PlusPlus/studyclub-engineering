package com.studyclub.api.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.AccountConsent;
import com.studyclub.domain.account.AccountConsentRepository;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.ConsentType;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyCategory;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyKind;
import com.studyclub.domain.study.StudyProgram;
import com.studyclub.domain.study.StudyProgramRepository;
import com.studyclub.domain.study.StudyRepository;
import com.studyclub.domain.study.StudyStatus;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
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
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/** POST · DELETE /api/me/discord/link — 성공 1건 + 실패 코어 (testing-guide.md). 디스코드 왕복만 가짜다. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
class AccountDiscordLinkIntegrationTest {

    private static final String PATH = "/api/me/discord/link";

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwt;
    @Autowired AccountRepository accountRepository;
    @Autowired StudyProgramRepository studyProgramRepository;
    @Autowired StudyRepository studyRepository;
    @Autowired StudyGroupRepository studyGroupRepository;
    @Autowired StudyParticipantRepository studyParticipantRepository;
    @Autowired AccountConsentRepository accountConsentRepository;
    @MockitoBean DiscordOAuthClient discordOAuthClient;

    @BeforeEach
    void useModernHttpClient() {
        // AccountDeletionIntegrationTest 와 같은 이유 — 바디 있는 요청에 4xx/204 가 오면 레거시 클라이언트가 못 읽는다
        rest.getRestTemplate().setRequestFactory(new JdkClientHttpRequestFactory());
    }

    private Account seedAccount() {
        String nickname = "n" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        Account account =
                new Account(
                        "discord-" + UUID.randomUUID() + "@example.com",
                        nickname,
                        null,
                        SystemRole.MEMBER);
        account.completeOnboarding(
                "홍길동", nickname, "BE", "KR", "Seoul", "Asia/Seoul", Instant.now());
        return accountRepository.save(account);
    }

    private static Map<String, Object> linkBody() {
        return Map.of("code", "good-code", "thirdPartyTransferAgreed", true);
    }

    private static String randomSnowflake() {
        return String.valueOf(ThreadLocalRandom.current().nextLong(1L << 56, Long.MAX_VALUE));
    }

    private ResponseEntity<Map> post(Account account, Object body) {
        HttpHeaders headers = new HttpHeaders();
        if (account != null) {
            headers.setBearerAuth(
                    jwt.issueAccess(String.valueOf(account.getId()), account.getEmail()));
        }
        return rest.postForEntity(PATH, new HttpEntity<>(body, headers), Map.class);
    }

    @Test
    @DisplayName("성공 - 디스코드가 준 ID·핸들을 저장하고, 바디의 discordId 는 무시한다")
    void linksDiscordFromServerSideExchange() {
        Account account = seedAccount();
        String discordId = randomSnowflake();
        when(discordOAuthClient.exchange("good-code"))
                .thenReturn(
                        new DiscordOAuthClient.DiscordUser(
                                discordId, "jiwon_dev", "지원/SWE/서울", false));

        ResponseEntity<Map> res =
                post(
                        account,
                        Map.of(
                                "code",
                                "good-code",
                                "thirdPartyTransferAgreed",
                                true,
                                "discordId",
                                "1",
                                "handle",
                                "fake"));

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        Account saved = accountRepository.findById(account.getId()).orElseThrow();
        assertThat(saved.getDiscordId()).isEqualTo(discordId);
        assertThat(saved.getDiscordHandle()).isEqualTo("jiwon_dev");
        assertThat(saved.getDiscordNickname()).isEqualTo("홍길동/BE/서울");
        assertThat(res.getBody()).containsEntry("joinedGuild", false);
        assertThat(thirdPartyConsent(account)).isPresent();
    }

    private java.util.Optional<AccountConsent> thirdPartyConsent(Account account) {
        return accountConsentRepository.findByAccountIdAndConsentTypeAndConsentVersion(
                account.getId(),
                ConsentType.THIRD_PARTY_TRANSFER,
                ConsentType.THIRD_PARTY_TRANSFER.currentVersion());
    }

    @Test
    @DisplayName("연동해도 서버 별명을 덮어쓰지 않고, 같은 버전 재연동이면 동의 시각만 새로 쓴다")
    void keepsServerNicknameAndRefreshesConsentTimeOnRelink() {
        Account account = seedAccount();
        String nicknameBefore = account.getDiscordNickname();
        String discordId = randomSnowflake();
        when(discordOAuthClient.exchange(anyString()))
                .thenReturn(
                        new DiscordOAuthClient.DiscordUser(
                                discordId, "handle", "디스코드에서 보이는 이름", false));
        post(account, linkBody());
        AccountConsent first = thirdPartyConsent(account).orElseThrow();
        first.reaffirm(Instant.parse("2020-01-01T00:00:00Z"));
        accountConsentRepository.save(first);

        ResponseEntity<Map> res = post(account, linkBody());

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        Account saved = accountRepository.findById(account.getId()).orElseThrow();
        assertThat(saved.getDiscordNickname()).isEqualTo(nicknameBefore).isEqualTo("홍길동/BE/서울");
        AccountConsent again = thirdPartyConsent(account).orElseThrow();
        assertThat(again.getId()).isEqualTo(first.getId());
        assertThat(again.getAgreedAt()).isAfter(Instant.parse("2021-01-01T00:00:00Z"));
    }

    @Test
    @DisplayName("400 - thirdPartyTransferAgreed 가 없거나 false 면 연결도 동의 행도 없다")
    void badRequestWithoutThirdPartyAgreement() {
        Account account = seedAccount();
        when(discordOAuthClient.exchange(anyString()))
                .thenReturn(new DiscordOAuthClient.DiscordUser(randomSnowflake(), "h", "h", false));

        ResponseEntity<Map> missing = post(account, Map.of("code", "good-code"));
        ResponseEntity<Map> declined =
                post(account, Map.of("code", "good-code", "thirdPartyTransferAgreed", false));

        assertThat(missing.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(declined.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(accountRepository.findById(account.getId()).orElseThrow().isDiscordLinked())
                .isFalse();
        assertThat(thirdPartyConsent(account)).isEmpty();
    }

    @Test
    @DisplayName("403 PROFILE_REQUIRED - 프로필이 비어 있으면 연결할 수 없다")
    void forbiddenWhenProfileIncomplete() {
        Account legacy =
                accountRepository.save(
                        new Account(
                                "legacy-" + UUID.randomUUID() + "@example.com",
                                "l"
                                        + UUID.randomUUID()
                                                .toString()
                                                .replace("-", "")
                                                .substring(0, 10),
                                null,
                                SystemRole.MEMBER));
        legacy.completeOnboarding(
                "홍길동", legacy.getNickname(), "BE", "KR", "Seoul", "Asia/Seoul", Instant.now());
        // 개편 전 가입자: 온보딩은 했지만 이름 · 직군 · 지역이 비어 있다
        org.springframework.test.util.ReflectionTestUtils.setField(legacy, "realName", null);
        accountRepository.save(legacy);

        ResponseEntity<Map> res = post(legacy, linkBody());

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(res.getBody()).containsEntry("errorCode", "PROFILE_REQUIRED");
    }

    @Test
    @DisplayName("409 - 그 디스코드 ID 가 다른 계정에 있으면 저장하지 않는다")
    void conflictWhenAnotherAccountOwnsId() {
        String discordId = randomSnowflake();
        Account owner = seedAccount();
        owner.linkDiscord(discordId, "owner");
        accountRepository.save(owner);
        Account account = seedAccount();
        when(discordOAuthClient.exchange(anyString()))
                .thenReturn(
                        new DiscordOAuthClient.DiscordUser(discordId, "someone", "someone", false));

        ResponseEntity<Map> res = post(account, linkBody());

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(res.getBody()).containsEntry("errorCode", "CONFLICT");
        assertThat(accountRepository.findById(account.getId()).orElseThrow().getDiscordId())
                .isNull();
    }

    @Test
    @DisplayName("400 - code 가 없으면 INVALID_INPUT")
    void badRequestWithoutCode() {
        ResponseEntity<Map> res = post(seedAccount(), Map.of("thirdPartyTransferAgreed", true));

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(res.getBody()).containsEntry("errorCode", "INVALID_INPUT");
    }

    @Test
    @DisplayName("401 - 로그인하지 않으면 UNAUTHORIZED")
    void unauthorizedWithoutLogin() {
        ResponseEntity<Map> res = post(null, linkBody());

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    private Account seedLinkedAccount() {
        Account account = seedAccount();
        account.linkDiscord(randomSnowflake(), "crew_handle");
        return accountRepository.save(account);
    }

    private void seedParticipant(Account account, ParticipantStatus status) {
        StudyProgram program =
                studyProgramRepository.save(
                        StudyProgram.builder().title("해제 테스트").studyKind(StudyKind.STUDY).build());
        Study study =
                studyRepository.save(
                        Study.builder()
                                .programId(program.getId())
                                .title("해제 테스트 스터디")
                                .oneLineSummary("테스트용")
                                .category(StudyCategory.ALGORITHM)
                                .description("설명")
                                .status(StudyStatus.ONGOING)
                                .startAt(Instant.now())
                                .build());
        StudyGroup group = studyGroupRepository.save(StudyGroup.defaultOf(study.getId()));
        studyParticipantRepository.save(
                StudyParticipant.builder()
                        .accountId(account.getId())
                        .studyId(study.getId())
                        .studyGroupId(group.getId())
                        .status(status)
                        .participantRole(ParticipantRole.MEMBER)
                        .joinedAt(Instant.now())
                        .build());
    }

    private ResponseEntity<Map> delete(Account account) {
        HttpHeaders headers = new HttpHeaders();
        if (account != null) {
            headers.setBearerAuth(
                    jwt.issueAccess(String.valueOf(account.getId()), account.getEmail()));
        }
        return rest.exchange(PATH, HttpMethod.DELETE, new HttpEntity<>(headers), Map.class);
    }

    @Test
    @DisplayName("해제 성공 - 참여가 끝난 스터디만 있으면 ID·핸들을 지우고 서버 별명은 남긴다")
    void unlinksWhenNoOngoingParticipation() {
        Account account = seedLinkedAccount();
        seedParticipant(account, ParticipantStatus.WITHDRAWN);

        ResponseEntity<Map> res = delete(account);

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        Account saved = accountRepository.findById(account.getId()).orElseThrow();
        assertThat(saved.getDiscordId()).isNull();
        assertThat(saved.getDiscordHandle()).isNull();
        assertThat(saved.getDiscordNickname()).isEqualTo("홍길동/BE/서울");
    }

    @Test
    @DisplayName("해제 성공 - 연동하지 않은 계정도 204 (멱등)")
    void unlinkIsIdempotent() {
        ResponseEntity<Map> res = delete(seedAccount());

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
    }

    @Test
    @DisplayName("해제 409 - 참여 중인 스터디가 있으면 DISCORD_UNLINK_BLOCKED, 연동은 그대로")
    void blocksUnlinkWhileParticipating() {
        Account account = seedLinkedAccount();
        seedParticipant(account, ParticipantStatus.ACTIVE);

        ResponseEntity<Map> res = delete(account);

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(res.getBody()).containsEntry("errorCode", "DISCORD_UNLINK_BLOCKED");
        assertThat(accountRepository.findById(account.getId()).orElseThrow().getDiscordId())
                .isEqualTo(account.getDiscordId());
    }

    @Test
    @DisplayName("갈아타기 409 - 참여 중이면 다른 디스코드 ID 로 덮어쓰지 못한다, 연동은 그대로")
    void blocksRelinkToAnotherIdWhileParticipating() {
        Account account = seedLinkedAccount();
        seedParticipant(account, ParticipantStatus.ACTIVE);
        when(discordOAuthClient.exchange(anyString()))
                .thenReturn(
                        new DiscordOAuthClient.DiscordUser(
                                randomSnowflake(), "new_handle", "new_handle", false));

        ResponseEntity<Map> res = post(account, linkBody());

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(res.getBody()).containsEntry("errorCode", "DISCORD_UNLINK_BLOCKED");
        Account saved = accountRepository.findById(account.getId()).orElseThrow();
        assertThat(saved.getDiscordId()).isEqualTo(account.getDiscordId());
        assertThat(saved.getDiscordHandle()).isEqualTo("crew_handle");
        assertThat(thirdPartyConsent(account)).isEmpty();
    }

    @Test
    @DisplayName("다시 연동 성공 - 참여 중이어도 같은 디스코드 ID 면 핸들만 새로 쓴다")
    void relinkSameIdWhileParticipatingRefreshesHandle() {
        Account account = seedLinkedAccount();
        seedParticipant(account, ParticipantStatus.ACTIVE);
        when(discordOAuthClient.exchange(anyString()))
                .thenReturn(
                        new DiscordOAuthClient.DiscordUser(
                                account.getDiscordId(), "renamed", "renamed", false));

        ResponseEntity<Map> res = post(account, linkBody());

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(accountRepository.findById(account.getId()).orElseThrow().getDiscordHandle())
                .isEqualTo("renamed");
    }

    @Test
    @DisplayName("갈아타기 성공 - 참여가 끝났으면 다른 디스코드 ID 로 바꿀 수 있다")
    void relinksToAnotherIdWhenNotParticipating() {
        Account account = seedLinkedAccount();
        seedParticipant(account, ParticipantStatus.WITHDRAWN);
        String newId = randomSnowflake();
        when(discordOAuthClient.exchange(anyString()))
                .thenReturn(
                        new DiscordOAuthClient.DiscordUser(
                                newId, "new_handle", "new_handle", false));

        ResponseEntity<Map> res = post(account, linkBody());

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(accountRepository.findById(account.getId()).orElseThrow().getDiscordId())
                .isEqualTo(newId);
    }

    @Test
    @DisplayName("해제 204 - 캡틴도 해제할 수 있다 (2026-10-27, 캡틴에게 연동은 필수가 아니다)")
    void unlinksCaptain() {
        Account account = seedLinkedAccount();
        account.changeSystemRole(SystemRole.ADMIN);
        accountRepository.save(account);

        ResponseEntity<Map> res = delete(account);

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(accountRepository.findById(account.getId()).orElseThrow().getDiscordId())
                .isNull();
    }

    @Test
    @DisplayName("해제 401 - 로그인하지 않으면 UNAUTHORIZED")
    void unlinkUnauthorizedWithoutLogin() {
        ResponseEntity<Map> res = delete(null);

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }
}
