package com.studyclub.api.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.api.auth.JwtService;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.StudyParticipantJoined;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.event.TransactionalEventListener;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
class StudyApplicationSubmissionIntegrationTest {

    private static final Long LINKED_ACCOUNT_ID = 10_600L;
    private static final Long UNLINKED_ACCOUNT_ID = 10_601L;
    private static final Long STUDY_ID = 10_610L;
    private static final Long RECRUITMENT_ID = 10_620L;
    private static final Long GROUP_ID = 10_630L;
    private static final Long PAST_RECRUITMENT_ID = 10_621L;
    private static final Instant SUBMITTED_AT = Instant.parse("2026-09-19T12:00:00Z");

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwtService;
    @Autowired AccountRepository accountRepository;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired JoinedEvents joinedEvents;

    @BeforeEach
    void seed() {
        rest.getRestTemplate().setRequestFactory(new JdkClientHttpRequestFactory());
        clean();
        joinedEvents.received.clear();
        Timestamp now = Timestamp.from(Instant.now());
        insertAccount(LINKED_ACCOUNT_ID, "submit-linked@example.com", "discord-linked", now);
        insertAccount(UNLINKED_ACCOUNT_ID, "submit-unlinked@example.com", null, now);
        insertStudy(now);
        insertRecruitment(now);
        insertGroup(now);
    }

    @Test
    @DisplayName("성공 - 신청 제출은 신청서를 저장하고 기본 반 명부에 넣으며, 별명이 없던 계정에는 입력한 별명을 저장한다")
    void submitsApplicationAndJoinsDefaultGroup() {
        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(response.getHeaders().getLocation().toString())
                .startsWith("/api/studies/" + STUDY_ID + "/applications/");
        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT COUNT(*) FROM STUDY_APPLICATION WHERE RECRUITMENT_ID = ? AND ACCOUNT_ID = ?",
                                Long.class,
                                RECRUITMENT_ID,
                                LINKED_ACCOUNT_ID))
                .isEqualTo(1L);
        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT DISCORD_NICKNAME FROM ACCOUNT WHERE ID = ?",
                                String.class,
                                LINKED_ACCOUNT_ID))
                .isEqualTo("새 별명");
        assertThat(
                        jdbcTemplate.queryForList(
                                "SELECT STUDY_GROUP_ID, STATUS, PARTICIPANT_ROLE FROM STUDY_PARTICIPANT"
                                        + " WHERE STUDY_ID = ? AND ACCOUNT_ID = ?",
                                STUDY_ID,
                                LINKED_ACCOUNT_ID))
                .singleElement()
                .satisfies(
                        row -> {
                            assertThat(((Number) row.get("STUDY_GROUP_ID")).longValue())
                                    .isEqualTo(GROUP_ID);
                            assertThat(row.get("STATUS")).isEqualTo("ACTIVE");
                            assertThat(row.get("PARTICIPANT_ROLE")).isEqualTo("MEMBER");
                        });
        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT FORM_ANSWER FROM STUDY_APPLICATION WHERE RECRUITMENT_ID = ? AND ACCOUNT_ID = ?",
                                String.class,
                                RECRUITMENT_ID,
                                LINKED_ACCOUNT_ID))
                .contains("\"discordNickname\":\"새 별명\"")
                .contains("\"availableDays\":[\"mon\",\"wed\"]")
                .contains("\"scheduleAgreed\":true")
                .contains("\"reason\":\"함께 읽고 싶습니다.\"");
    }

    @Test
    @DisplayName("성공 - 신청 폼을 저장한 적 없는 스터디는 추가 질문 없이 신청을 받는다 (ZAPP #113)")
    void acceptsApplicationWhenFormWasNeverSaved() {
        jdbcTemplate.update("UPDATE STUDY SET APPLICATION_FORM = NULL WHERE ID = ?", STUDY_ID);

        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(
                                LINKED_ACCOUNT_ID,
                                Map.of(
                                        "discordNickname",
                                        "새 별명",
                                        "availableDays",
                                        List.of("mon"),
                                        "scheduleAgreed",
                                        true,
                                        "answers",
                                        Map.of())),
                        Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(applicationCount()).isEqualTo(1L);
    }

    @Test
    @DisplayName("성공 - 신청 당시 질문 사본을 신청 행에 함께 저장한다")
    void storesQuestionsSnapshot() {
        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(questionsSnapshot())
                .containsExactly(
                        Map.of(
                                "id",
                                "reason",
                                "label",
                                "지원 사유",
                                "type",
                                "TEXTAREA",
                                "required",
                                true,
                                "options",
                                List.of(),
                                "allowOther",
                                false,
                                "showInRoster",
                                false));
    }

    @Test
    @DisplayName("성공 - 신청 폼 조회에서 받은 질문 버전을 그대로 보내면 신청한다")
    void acceptsCurrentQuestionVersion() {
        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(
                                LINKED_ACCOUNT_ID, withQuestionVersion(currentQuestionVersion())),
                        Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(applicationCount()).isEqualTo(1L);
    }

    @Test
    @DisplayName("실패 - 신청서를 쓰는 동안 질문이 바뀌면 409 APPLICATION_FORM_CHANGED 이고 신청을 저장하지 않는다")
    void rejectsStaleQuestionVersion() {
        String staleVersion = currentQuestionVersion();
        relabelReasonQuestion("지원 동기");

        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, withQuestionVersion(staleVersion)),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorCode", "APPLICATION_FORM_CHANGED");
        assertThat(applicationCount()).isZero();
    }

    @Test
    @DisplayName("실패 - 이미 신청한 사람의 재시도는 폼이 바뀌었어도 409 이미 신청이다")
    void duplicateBeatsStaleQuestionVersion() {
        String staleVersion = currentQuestionVersion();
        rest.postForEntity(
                "/api/studies/" + STUDY_ID + "/applications",
                authenticatedRequest(LINKED_ACCOUNT_ID, withQuestionVersion(staleVersion)),
                Void.class);
        relabelReasonQuestion("지원 동기");

        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, withQuestionVersion(staleVersion)),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody())
                .containsEntry("errorCode", "CONFLICT")
                .containsEntry("errorMessage", "이미 신청한 스터디입니다.");
    }

    @Test
    @DisplayName("성공 - 계정 별명이 공백뿐이면 없는 것으로 보고 입력한 별명을 저장한다")
    void savesNicknameToAccountWhoseNicknameIsBlank() {
        jdbcTemplate.update(
                "UPDATE ACCOUNT SET DISCORD_NICKNAME = ? WHERE ID = ?", " ", LINKED_ACCOUNT_ID);

        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(accountNickname()).isEqualTo("새 별명");
    }

    @Test
    @DisplayName("실패 - 별명이 비어 있으면 400이고 계정 별명은 비어 있는 채다")
    void keepsAccountNicknameEmptyWhenSubmissionFails() {
        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(
                                LINKED_ACCOUNT_ID,
                                Map.of(
                                        "discordNickname",
                                        "  ",
                                        "availableDays",
                                        List.of("mon"),
                                        "scheduleAgreed",
                                        true,
                                        "answers",
                                        Map.of("reason", "함께 읽고 싶습니다."))),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(accountNickname()).isNull();
    }

    private String accountNickname() {
        return jdbcTemplate.queryForObject(
                "SELECT DISCORD_NICKNAME FROM ACCOUNT WHERE ID = ?",
                String.class,
                LINKED_ACCOUNT_ID);
    }

    @Test
    @DisplayName("성공 - 지원자가 고친 별명은 신청서에만 저장하고 계정 별명은 그대로 둔다")
    void savesRequestNicknameWithoutChangingAccount() {
        jdbcTemplate.update(
                "UPDATE ACCOUNT SET DISCORD_NICKNAME = ? WHERE ID = ?",
                "서버별명/SWE",
                LINKED_ACCOUNT_ID);

        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT FORM_ANSWER FROM STUDY_APPLICATION WHERE RECRUITMENT_ID = ? AND ACCOUNT_ID = ?",
                                String.class,
                                RECRUITMENT_ID,
                                LINKED_ACCOUNT_ID))
                .contains("\"discordNickname\":\"새 별명\"")
                .doesNotContain("서버별명/SWE");
        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT DISCORD_NICKNAME FROM ACCOUNT WHERE ID = ?",
                                String.class,
                                LINKED_ACCOUNT_ID))
                .isEqualTo("서버별명/SWE");
    }

    @Test
    @DisplayName("성공 - 명부에 들어온 행마다 study_participant.joined 를 커밋 뒤 한 번 낸다")
    void publishesJoinedForNewRosterRow() {
        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        Long participantId =
                jdbcTemplate.queryForObject(
                        "SELECT ID FROM STUDY_PARTICIPANT WHERE STUDY_ID = ? AND ACCOUNT_ID = ?",
                        Long.class,
                        STUDY_ID,
                        LINKED_ACCOUNT_ID);
        assertThat(joinedEvents.received)
                .singleElement()
                .satisfies(
                        event -> {
                            assertThat(event.name()).isEqualTo("study_participant.joined");
                            assertThat(event.studyId()).isEqualTo(STUDY_ID);
                            assertThat(event.participantId()).isEqualTo(participantId);
                            assertThat(event.aggregateId())
                                    .isEqualTo(String.valueOf(participantId));
                            assertThat(event.accountId()).isEqualTo(LINKED_ACCOUNT_ID);
                            assertThat(event.participantRole()).isEqualTo(ParticipantRole.MEMBER);
                            assertThat(event.meta().actorId())
                                    .isEqualTo(String.valueOf(LINKED_ACCOUNT_ID));
                        });
    }

    @Test
    @DisplayName("성공 - 빠졌던 옛 명부 행을 되살려도 그 행으로 joined 를 낸다")
    void publishesJoinedForRejoinedRosterRow() {
        insertParticipant(LINKED_ACCOUNT_ID, "COMPLETED", "LEADER");
        Long formerId =
                jdbcTemplate.queryForObject(
                        "SELECT ID FROM STUDY_PARTICIPANT WHERE STUDY_ID = ? AND ACCOUNT_ID = ?",
                        Long.class,
                        STUDY_ID,
                        LINKED_ACCOUNT_ID);

        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        // 되살리면 역할은 크루로 돌아간다 — 네비게이터 role 은 캡틴이 다시 정할 때 붙는다
        assertThat(joinedEvents.received)
                .singleElement()
                .satisfies(
                        event -> {
                            assertThat(event.participantId()).isEqualTo(formerId);
                            assertThat(event.participantRole()).isEqualTo(ParticipantRole.MEMBER);
                        });
    }

    @Test
    @DisplayName("실패 - 신청이 거절되면 명부가 그대로라 joined 를 내지 않는다")
    void doesNotPublishJoinedWhenRejected() {
        var unlinked =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(UNLINKED_ACCOUNT_ID, validRequest()),
                        Void.class);
        assertThat(unlinked.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(joinedEvents.received).isEmpty();

        rest.postForEntity(
                "/api/studies/" + STUDY_ID + "/applications",
                authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                Void.class);
        joinedEvents.received.clear();
        var duplicate =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Void.class);
        assertThat(duplicate.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(joinedEvents.received).isEmpty();
    }

    @Test
    @DisplayName("실패 - 신청이 명부를 채우므로 정원(2)이 차면 세 번째 신청은 409이다")
    void applicationsFillCapacity() {
        List<HttpStatus> statuses = new ArrayList<>();
        for (long accountId = 10_650L; accountId < 10_653L; accountId++) {
            insertAccount(
                    accountId,
                    "capacity-" + accountId + "@example.com",
                    "discord-" + accountId,
                    Timestamp.from(Instant.now()));
            var response =
                    rest.postForEntity(
                            "/api/studies/" + STUDY_ID + "/applications",
                            authenticatedRequest(accountId, validRequest()),
                            Void.class);
            statuses.add(HttpStatus.valueOf(response.getStatusCode().value()));
        }
        assertThat(statuses)
                .containsExactly(HttpStatus.CREATED, HttpStatus.CREATED, HttpStatus.CONFLICT);
        assertThat(applicationCount()).isEqualTo(2L);
        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT COUNT(*) FROM STUDY_PARTICIPANT WHERE STUDY_GROUP_ID = ?",
                                Long.class,
                                GROUP_ID))
                .isEqualTo(2L);
    }

    @Test
    @DisplayName("성공 - 킥오프 반에는 신청자를 넣지 않는다 — 일반 반이 없으면 기본반을 만들어 넣는다")
    void skipsKickoffGroupWhenJoining() {
        // 킥오프 반이 ID 가 가장 작은 반이 되게 한다
        jdbcTemplate.update("UPDATE STUDY_GROUP SET GROUP_TYPE = 'KICKOFF' WHERE ID = ?", GROUP_ID);

        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        Long joinedGroupId =
                jdbcTemplate.queryForObject(
                        "SELECT STUDY_GROUP_ID FROM STUDY_PARTICIPANT WHERE STUDY_ID = ? AND ACCOUNT_ID = ?",
                        Long.class,
                        STUDY_ID,
                        LINKED_ACCOUNT_ID);
        assertThat(joinedGroupId).isNotEqualTo(GROUP_ID);
        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT GROUP_TYPE FROM STUDY_GROUP WHERE ID = ?",
                                String.class,
                                joinedGroupId))
                .isEqualTo("REGULAR");
    }

    @Test
    @DisplayName("성공 - 반이 없는 옛 스터디는 첫 신청 때 기본반을 만들어 넣는다")
    void createsDefaultGroupForStudyWithoutGroup() {
        jdbcTemplate.update("DELETE FROM STUDY_GROUP WHERE STUDY_ID = ?", STUDY_ID);

        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(
                        jdbcTemplate.queryForList(
                                "SELECT ID FROM STUDY_GROUP WHERE STUDY_ID = ? AND NAME = '기본반'",
                                Long.class,
                                STUDY_ID))
                .singleElement()
                .satisfies(
                        groupId ->
                                assertThat(
                                                jdbcTemplate.queryForObject(
                                                        "SELECT STUDY_GROUP_ID FROM STUDY_PARTICIPANT"
                                                                + " WHERE STUDY_ID = ? AND ACCOUNT_ID = ?",
                                                        Long.class,
                                                        STUDY_ID,
                                                        LINKED_ACCOUNT_ID))
                                        .isEqualTo(groupId));
    }

    @Test
    @DisplayName("실패 - 토큰 없이 신청하면 시큐리티도 401 + UNAUTHORIZED 계약을 지킨다")
    void rejectsUnauthenticatedApplicant() {
        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications", validRequest(), Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(response.getBody()).containsEntry("errorCode", "UNAUTHORIZED");
    }

    @Test
    @DisplayName("실패 - 디스코드를 연동하지 않은 회원은 화면을 우회해도 403이다")
    void rejectsUnlinkedDiscordAccount() {
        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(UNLINKED_ACCOUNT_ID, validRequest()),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(response.getBody()).containsEntry("errorCode", "FORBIDDEN");
        assertThat(applicationCount()).isZero();
    }

    @Test
    @DisplayName("실패 - 없는 스터디에 신청하면 404이고 신청 행을 만들지 않는다")
    void rejectsUnknownStudy() {
        var response =
                rest.postForEntity(
                        "/api/studies/999999/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(response.getBody()).containsEntry("errorCode", "NOT_FOUND");
        assertThat(applicationCount()).isZero();
    }

    @Test
    @DisplayName("실패 - 필수 추가 질문이 비면 400이고 어떤 답도 저장하지 않는다")
    void rejectsEmptyRequiredAnswer() {
        Map<String, Object> request =
                Map.of(
                        "discordNickname",
                        "새 별명",
                        "availableDays",
                        List.of("mon"),
                        "scheduleAgreed",
                        true,
                        "answers",
                        Map.of());

        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, request),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
        assertThat(response.getBody().get("errorMessage").toString())
                .contains("answers.reason")
                .doesNotContain("함께 읽고 싶습니다");
        assertThat(applicationCount()).isZero();
    }

    @Test
    @DisplayName("실패 - 같은 모집 회차에 다시 신청하면 기존 신청을 덮지 않고 409이다")
    void rejectsDuplicateApplication() {
        rest.postForEntity(
                "/api/studies/" + STUDY_ID + "/applications",
                authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                Void.class);

        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorMessage", "이미 신청한 스터디입니다.");
        assertThat(applicationCount()).isEqualTo(1L);
    }

    @Test
    @DisplayName("실패 - 저장 후 모집이 마감돼도 재시도는 이미 신청한 것으로 응답한다")
    void retryAfterDeadlineReportsExistingApplication() {
        var first =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Void.class);
        assertThat(first.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        jdbcTemplate.update(
                "UPDATE STUDY_RECRUITMENT SET RECRUIT_DEADLINE_AT = ? WHERE ID = ?",
                Timestamp.from(Instant.now().minusSeconds(60)),
                RECRUITMENT_ID);

        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorMessage", "이미 신청한 스터디입니다.");
        assertThat(applicationCount()).isEqualTo(1L);
    }

    @Test
    @DisplayName("실패 - 모집 정원이 찼으면 신청서와 별명을 바꾸지 않는다")
    void rejectsFullRecruitmentWithoutSideEffects() {
        Timestamp now = Timestamp.from(Instant.now());
        jdbcTemplate.update(
                "INSERT INTO STUDY_APPLICATION (ACCOUNT_ID, RECRUITMENT_ID, FORM_ANSWER, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, CAST(? AS JSON), ?, ?)",
                UNLINKED_ACCOUNT_ID,
                RECRUITMENT_ID,
                "{\"discordNickname\":\"기존 신청자\",\"availableDays\":[\"mon\"],\"scheduleAgreed\":true,\"answers\":{\"reason\":\"기존\"}}",
                now,
                now);
        jdbcTemplate.update(
                "UPDATE STUDY_RECRUITMENT SET RECRUITMENT_CAPACITY = 1 WHERE ID = ?",
                RECRUITMENT_ID);
        jdbcTemplate.update(
                "INSERT INTO STUDY_PARTICIPANT (ACCOUNT_ID, STUDY_GROUP_ID, STUDY_ID, STATUS,"
                        + " PARTICIPANT_ROLE, JOINED_AT, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                UNLINKED_ACCOUNT_ID,
                GROUP_ID,
                STUDY_ID,
                "ACTIVE",
                "MEMBER",
                now,
                now,
                now);

        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorMessage", "정원이 가득 찼습니다.");
        assertThat(applicationCount()).isEqualTo(1L);
        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT DISCORD_NICKNAME FROM ACCOUNT WHERE ID = ?",
                                String.class,
                                LINKED_ACCOUNT_ID))
                .isNull();
        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT COUNT(*) FROM STUDY_PARTICIPANT WHERE STUDY_ID = ? AND ACCOUNT_ID = ?",
                                Long.class,
                                STUDY_ID,
                                LINKED_ACCOUNT_ID))
                .isZero();
    }

    @Test
    @DisplayName("실패 - 모집 기한이 지나면 409이고 신청 행을 만들지 않는다")
    void rejectsClosedRecruitment() {
        jdbcTemplate.update(
                "UPDATE STUDY_RECRUITMENT SET RECRUIT_DEADLINE_AT = ? WHERE ID = ?",
                Timestamp.from(Instant.now().minusSeconds(1)),
                RECRUITMENT_ID);

        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorMessage", "모집이 마감되었습니다.");
        assertThat(applicationCount()).isZero();
    }

    @Test
    @DisplayName("성공 - 모집 마감일이 없는 상시 모집에는 신청할 수 있다")
    void acceptsRecruitmentWithoutDeadline() {
        jdbcTemplate.update(
                "UPDATE STUDY_RECRUITMENT SET RECRUIT_DEADLINE_AT = NULL WHERE ID = ?",
                RECRUITMENT_ID);

        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
    }

    @Test
    @DisplayName("실패 - 끝난 스터디(END_AT 경과)는 모집이 열려 있어도 409 이고, 신청서 없는 완료 행을 되살리지 않는다")
    void rejectsEndedStudy() {
        jdbcTemplate.update(
                "UPDATE STUDY_RECRUITMENT SET RECRUIT_DEADLINE_AT = NULL WHERE ID = ?",
                RECRUITMENT_ID);
        jdbcTemplate.update(
                "UPDATE STUDY SET END_AT = ? WHERE ID = ?",
                Timestamp.from(Instant.now().minusSeconds(60)),
                STUDY_ID);
        insertParticipant(LINKED_ACCOUNT_ID, "COMPLETED", "LEADER");

        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorMessage", "모집이 마감되었습니다.");
        assertThat(applicationCount()).isZero();
        assertThat(
                        jdbcTemplate.queryForList(
                                "SELECT STATUS FROM STUDY_PARTICIPANT WHERE STUDY_ID = ?",
                                String.class,
                                STUDY_ID))
                .containsExactly("COMPLETED");
    }

    @Test
    @DisplayName("실패 - 모든 비공개 상태는 404로 응답하고 신청을 저장하지 않는다")
    void rejectsNonOpenStudies() {
        for (String status : List.of("DRAFT", "ONGOING", "ENDED", "CLOSED")) {
            jdbcTemplate.update("UPDATE STUDY SET STATUS = ? WHERE ID = ?", status, STUDY_ID);
            var response =
                    rest.postForEntity(
                            "/api/studies/" + STUDY_ID + "/applications",
                            authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                            Map.class);
            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
            assertThat(applicationCount()).isZero();
        }
    }

    @Test
    @DisplayName("실패 - ACTIVE 명부 참여자는 마감 후에도 참여 중으로 응답한다")
    void rejectsExistingRosterBeforeDeadlineCheck() {
        jdbcTemplate.update(
                "UPDATE STUDY_RECRUITMENT SET RECRUIT_DEADLINE_AT = ? WHERE ID = ?",
                Timestamp.from(Instant.now().minusSeconds(60)),
                RECRUITMENT_ID);
        insertParticipant(LINKED_ACCOUNT_ID, "ACTIVE", "MEMBER");
        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Map.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorMessage", "이미 참여 중인 스터디입니다.");
        assertThat(applicationCount()).isZero();
        assertThat(accountRepository.findById(LINKED_ACCOUNT_ID).orElseThrow().getDiscordNickname())
                .isNull();
    }

    @Test
    @DisplayName("성공 - 수료·탈퇴로 명부에서 빠진 참여자는 기존 신청이 없으면 제출할 수 있다")
    void acceptsFormerParticipantWithoutApplication() {
        for (String status : List.of("COMPLETED", "DELETED")) {
            jdbcTemplate.update(
                    "DELETE FROM STUDY_APPLICATION WHERE RECRUITMENT_ID = ?", RECRUITMENT_ID);
            jdbcTemplate.update("DELETE FROM STUDY_PARTICIPANT WHERE STUDY_ID = ?", STUDY_ID);
            insertParticipant(LINKED_ACCOUNT_ID, status, "MEMBER");
            var response =
                    rest.postForEntity(
                            "/api/studies/" + STUDY_ID + "/applications",
                            authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                            Void.class);
            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
            assertThat(applicationCount()).isEqualTo(1L);
            // 옛 명부 행을 되살린다 — 같은 반에 새 행을 만들면 유니크 제약에 걸린다
            assertThat(
                            jdbcTemplate.queryForList(
                                    "SELECT STATUS FROM STUDY_PARTICIPANT WHERE STUDY_ID = ?",
                                    String.class,
                                    STUDY_ID))
                    .containsExactly("ACTIVE");
        }
    }

    @Test
    @DisplayName("실패 - 참여 중단된 사람이 다시 신청하면 409 STUDY_WITHDRAWN 이고 명부를 되살리지 않는다")
    void rejectsWithdrawnParticipant() {
        insertApplication(10_640L, RECRUITMENT_ID, LINKED_ACCOUNT_ID, SUBMITTED_AT);
        insertParticipant(LINKED_ACCOUNT_ID, "WITHDRAWN", "MEMBER");

        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody())
                .containsEntry("errorCode", "STUDY_WITHDRAWN")
                .containsEntry("errorMessage", "참여 중단된 스터디는 다시 신청할 수 없어요.");
        assertThat(applicationCount()).isEqualTo(1L);
        assertThat(
                        jdbcTemplate.queryForList(
                                "SELECT STATUS FROM STUDY_PARTICIPANT WHERE STUDY_ID = ?",
                                String.class,
                                STUDY_ID))
                .containsExactly("WITHDRAWN");
        assertThat(joinedEvents.received).isEmpty();
    }

    @Test
    @DisplayName("실패 - 신청서가 지워졌어도 참여 중단된 사람은 다시 신청할 수 없다")
    void rejectsWithdrawnParticipantWithoutApplication() {
        insertParticipant(LINKED_ACCOUNT_ID, "WITHDRAWN", "MEMBER");

        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorCode", "STUDY_WITHDRAWN");
        assertThat(applicationCount()).isZero();
    }

    @Test
    @DisplayName("실패 - 정원 집계에는 ACTIVE MEMBER와 네비게이터를 포함한다")
    void countsNavigatorsInCapacity() {
        jdbcTemplate.update("DELETE FROM STUDY_PARTICIPANT WHERE STUDY_ID = ?", STUDY_ID);
        insertParticipant(UNLINKED_ACCOUNT_ID, "ACTIVE", "MEMBER");
        insertParticipant(10650L, "ACTIVE", "LEADER");
        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Map.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorMessage", "정원이 가득 찼습니다.");
        assertThat(applicationCount()).isZero();
    }

    @Test
    @DisplayName("실패 - 과거 모집 회차에 신청했으면 현재 회차에도 신청할 수 없다")
    void rejectsApplicationFromEarlierRecruitment() {
        var first =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Void.class);
        assertThat(first.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        Long currentRecruitmentId = RECRUITMENT_ID + 1;
        Timestamp now = Timestamp.from(Instant.now());
        jdbcTemplate.update(
                "UPDATE STUDY_RECRUITMENT SET RECRUIT_DEADLINE_AT = ? WHERE ID = ?",
                Timestamp.from(Instant.now().minusSeconds(60)),
                RECRUITMENT_ID);
        jdbcTemplate.update(
                "INSERT INTO STUDY_RECRUITMENT (ID, STUDY_ID, TITLE, DESCRIPTION, START_AT, RECRUIT_DEADLINE_AT, RECRUITMENT_CAPACITY, CREATED_AT, UPDATED_AT) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                currentRecruitmentId,
                STUDY_ID,
                "추가 모집",
                "모집 설명",
                now,
                Timestamp.from(Instant.now().plusSeconds(3600)),
                2,
                now,
                now);
        try {
            var response =
                    rest.postForEntity(
                            "/api/studies/" + STUDY_ID + "/applications",
                            authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                            Map.class);
            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
            assertThat(response.getBody()).containsEntry("errorMessage", "이미 신청한 스터디입니다.");
            assertThat(applicationCount()).isEqualTo(1L);
            assertThat(
                            jdbcTemplate.queryForObject(
                                    "SELECT COUNT(*) FROM STUDY_APPLICATION WHERE RECRUITMENT_ID = ?",
                                    Long.class,
                                    currentRecruitmentId))
                    .isZero();
        } finally {
            jdbcTemplate.update("DELETE FROM STUDY_RECRUITMENT WHERE ID = ?", currentRecruitmentId);
        }
    }

    @Test
    @DisplayName("성공 - 두 질문 답변은 질문 순서로 직렬화한다")
    void serializesAnswersInQuestionOrder() {
        jdbcTemplate.update(
                "UPDATE STUDY SET APPLICATION_FORM = CAST(? AS JSON) WHERE ID = ?",
                "{\"questions\":[{\"id\":\"second\",\"type\":\"TEXT\",\"required\":true},{\"id\":\"first\",\"type\":\"TEXT\",\"required\":true}]}",
                STUDY_ID);
        Map<String, Object> body = new HashMap<>(validRequest());
        body.put("answers", Map.of("first", "하나", "second", "둘"));
        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, body),
                        Void.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        String stored =
                jdbcTemplate.queryForObject(
                        "SELECT FORM_ANSWER FROM STUDY_APPLICATION WHERE RECRUITMENT_ID = ?",
                        String.class,
                        RECRUITMENT_ID);
        assertThat(stored.indexOf("\"second\""))
                .isGreaterThanOrEqualTo(0)
                .isLessThan(stored.indexOf("\"first\""));
    }

    @Test
    @DisplayName("동일 계정의 동시 제출은 하나만 저장하고 나머지는 이미 신청으로 응답한다")
    void serializesConcurrentSubmissionsForAccount() throws Exception {
        var request = authenticatedRequest(LINKED_ACCOUNT_ID, validRequest());
        var start = new java.util.concurrent.CountDownLatch(1);
        try (var executor = java.util.concurrent.Executors.newFixedThreadPool(2)) {
            java.util.concurrent.Callable<org.springframework.http.ResponseEntity<Map>> submit =
                    () -> {
                        start.await();
                        return rest.postForEntity(
                                "/api/studies/" + STUDY_ID + "/applications", request, Map.class);
                    };
            var first = executor.submit(submit);
            var second = executor.submit(submit);
            start.countDown();
            var responses =
                    List.of(
                            first.get(15, java.util.concurrent.TimeUnit.SECONDS),
                            second.get(15, java.util.concurrent.TimeUnit.SECONDS));
            assertThat(
                            responses.stream()
                                    .map(org.springframework.http.ResponseEntity::getStatusCode)
                                    .toList())
                    .containsExactlyInAnyOrder(HttpStatus.CREATED, HttpStatus.CONFLICT);
            var rejected =
                    responses.stream()
                            .filter(
                                    response ->
                                            response.getStatusCode().equals(HttpStatus.CONFLICT))
                            .findFirst()
                            .orElseThrow();
            assertThat(rejected.getBody()).containsEntry("errorMessage", "이미 신청한 스터디입니다.");
            assertThat(applicationCount()).isEqualTo(1L);
        }
    }

    @Test
    @DisplayName("서로 다른 두 계정이 마지막 한 자리에 동시에 신청하면 하나만 들어가고 나머지는 정원 409이다")
    void serializesConcurrentSubmissionsForLastSeat() throws Exception {
        insertParticipant(UNLINKED_ACCOUNT_ID, "ACTIVE", "MEMBER"); // 정원 2 중 1 자리
        List<HttpEntity<Map<String, Object>>> requests = new ArrayList<>();
        for (long accountId = 10_650L; accountId < 10_652L; accountId++) {
            insertAccount(
                    accountId,
                    "last-seat-" + accountId + "@example.com",
                    "discord-" + accountId,
                    Timestamp.from(Instant.now()));
            requests.add(authenticatedRequest(accountId, validRequest()));
        }
        var start = new java.util.concurrent.CountDownLatch(1);
        try (var executor = java.util.concurrent.Executors.newFixedThreadPool(2)) {
            var futures =
                    requests.stream()
                            .map(
                                    request ->
                                            executor.submit(
                                                    () -> {
                                                        start.await();
                                                        return rest.postForEntity(
                                                                "/api/studies/"
                                                                        + STUDY_ID
                                                                        + "/applications",
                                                                request,
                                                                Map.class);
                                                    }))
                            .toList();
            start.countDown();
            List<org.springframework.http.ResponseEntity<Map>> responses = new ArrayList<>();
            for (var future : futures) {
                responses.add(future.get(15, java.util.concurrent.TimeUnit.SECONDS));
            }
            assertThat(
                            responses.stream()
                                    .map(org.springframework.http.ResponseEntity::getStatusCode)
                                    .toList())
                    .containsExactlyInAnyOrder(HttpStatus.CREATED, HttpStatus.CONFLICT);
            assertThat(
                            responses.stream()
                                    .filter(r -> r.getStatusCode().equals(HttpStatus.CONFLICT))
                                    .findFirst()
                                    .orElseThrow()
                                    .getBody())
                    .containsEntry("errorMessage", "정원이 가득 찼습니다.");
        }
        assertThat(applicationCount()).isEqualTo(1L);
        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT COUNT(*) FROM STUDY_PARTICIPANT WHERE STUDY_ID = ? AND STATUS = 'ACTIVE'",
                                Long.class,
                                STUDY_ID))
                .isEqualTo(2L);
    }

    private void insertParticipant(Long accountId, String status, String role) {
        Timestamp now = Timestamp.from(Instant.now());
        jdbcTemplate.update(
                "INSERT INTO STUDY_PARTICIPANT (ACCOUNT_ID, STUDY_GROUP_ID, STUDY_ID, STATUS, PARTICIPANT_ROLE, JOINED_AT, CREATED_AT, UPDATED_AT) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                accountId,
                GROUP_ID,
                STUDY_ID,
                status,
                role,
                now,
                now,
                now);
    }

    private Map<String, Object> validRequest() {
        return Map.of(
                "discordNickname",
                " 새\n별명 ",
                "availableDays",
                List.of("mon", "wed"),
                "scheduleAgreed",
                true,
                "answers",
                Map.of("reason", " 함께 읽고 싶습니다. "));
    }

    private Map<String, Object> withQuestionVersion(String questionVersion) {
        Map<String, Object> request = new HashMap<>(validRequest());
        request.put("questionVersion", questionVersion);
        return request;
    }

    private void relabelReasonQuestion(String label) {
        jdbcTemplate.update(
                "UPDATE STUDY SET APPLICATION_FORM = CAST(? AS JSON) WHERE ID = ?",
                "{\"questions\":[{\"id\":\"reason\",\"label\":\""
                        + label
                        + "\",\"type\":\"TEXTAREA\",\"required\":true}]}",
                STUDY_ID);
    }

    private List<Map<String, Object>> questionsSnapshot() {
        return new ObjectMapper()
                .readValue(
                        jdbcTemplate.queryForObject(
                                "SELECT QUESTIONS_SNAPSHOT FROM STUDY_APPLICATION WHERE RECRUITMENT_ID = ?",
                                String.class,
                                RECRUITMENT_ID),
                        new TypeReference<>() {});
    }

    private String currentQuestionVersion() {
        Map<?, ?> form =
                rest.getForObject("/api/studies/" + STUDY_ID + "/application-form", Map.class);
        return (String) form.get("questionVersion");
    }

    private HttpEntity<Map<String, Object>> authenticatedRequest(
            Long accountId, Map<String, Object> body) {
        String email = accountRepository.findById(accountId).orElseThrow().getEmail();
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(jwtService.issueAccess(String.valueOf(accountId), email));
        return new HttpEntity<>(body, headers);
    }

    private long applicationCount() {
        return jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM STUDY_APPLICATION WHERE RECRUITMENT_ID = ?",
                Long.class,
                RECRUITMENT_ID);
    }

    @Test
    @DisplayName("실패 - 필수값 누락과 요일 상한 및 null 항목도 도메인 사유 코드로 응답한다")
    void usesConsistentDomainValidationMessages() {
        List<Map<String, Object>> invalidBodies = new ArrayList<>();
        List<String> errors =
                List.of(
                        "discordNickname: empty",
                        "answers: empty",
                        "availableDays: max",
                        "availableDays: enum");
        for (String missing : List.of("discordNickname", "answers")) {
            Map<String, Object> body = new HashMap<>(validRequest());
            body.remove(missing);
            invalidBodies.add(body);
        }
        Map<String, Object> tooMany = new HashMap<>(validRequest());
        tooMany.put("availableDays", java.util.Collections.nCopies(8, "mon"));
        invalidBodies.add(tooMany);
        Map<String, Object> nullDay = new HashMap<>(validRequest());
        nullDay.put("availableDays", java.util.Arrays.asList("mon", null));
        invalidBodies.add(nullDay);
        for (int i = 0; i < invalidBodies.size(); i++) {
            var response =
                    rest.postForEntity(
                            "/api/studies/" + STUDY_ID + "/applications",
                            authenticatedRequest(LINKED_ACCOUNT_ID, invalidBodies.get(i)),
                            Map.class);
            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
            assertThat(response.getBody())
                    .containsEntry("errorCode", "INVALID_INPUT")
                    .containsEntry("errorMessage", errors.get(i));
        }
        assertThat(applicationCount()).isZero();
    }

    @Test
    @DisplayName("성공 - 클럽은 진행 일정이 있어도 일정 확인을 요구하지 않는다 (POL-0012)")
    void clubNeedsNoScheduleAgreement() {
        jdbcTemplate.update("UPDATE STUDY_PROGRAM SET STUDY_KIND = 'CLUB' WHERE ID = ?", STUDY_ID);
        var form =
                rest.exchange(
                        "/api/studies/" + STUDY_ID + "/application-form",
                        org.springframework.http.HttpMethod.GET,
                        authenticatedRequest(LINKED_ACCOUNT_ID, null),
                        Map.class);
        assertThat(form.getBody())
                .containsEntry("schedule", "매주 수 20:00")
                .containsEntry("scheduleConfirmRequired", false);

        Map<String, Object> body = new HashMap<>(validRequest());
        body.remove("scheduleAgreed");
        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, body),
                        Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
    }

    @Test
    @DisplayName("성공 - 예전 화면이 클럽에 동의값을 보내도 받고 저장하지 않는다")
    void clubIgnoresScheduleAgreement() {
        jdbcTemplate.update("UPDATE STUDY_PROGRAM SET STUDY_KIND = 'CLUB' WHERE ID = ?", STUDY_ID);

        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT FORM_ANSWER FROM STUDY_APPLICATION WHERE RECRUITMENT_ID = ?"
                                        + " AND ACCOUNT_ID = ?",
                                String.class,
                                RECRUITMENT_ID,
                                LINKED_ACCOUNT_ID))
                .doesNotContain("scheduleAgreed");
    }

    @Test
    @DisplayName("성공 - 일정 없는 폼의 false 동의값은 답변 JSON에 저장하지 않는다")
    void omitsFalseAgreementWithoutSchedule() {
        jdbcTemplate.update("UPDATE STUDY SET SCHEDULE = NULL WHERE ID = ?", STUDY_ID);
        Map<String, Object> body = new HashMap<>(validRequest());
        body.put("scheduleAgreed", false);
        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, body),
                        Void.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        String stored =
                jdbcTemplate.queryForObject(
                        "SELECT FORM_ANSWER FROM STUDY_APPLICATION WHERE RECRUITMENT_ID = ? AND ACCOUNT_ID = ?",
                        String.class,
                        RECRUITMENT_ID,
                        LINKED_ACCOUNT_ID);
        assertThat(stored).doesNotContain("scheduleAgreed");
    }

    @Test
    @DisplayName("성공 - 신청을 제출해도 본인 계정의 서버 별명은 바뀌지 않는다")
    void submissionKeepsOwnAccountNickname() {
        jdbcTemplate.update(
                "UPDATE ACCOUNT SET DISCORD_NICKNAME = ? WHERE ID = ?",
                "서버별명/SWE",
                LINKED_ACCOUNT_ID);
        var submitted =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Void.class);
        assertThat(submitted.getStatusCode()).isEqualTo(HttpStatus.CREATED);

        var response =
                rest.exchange(
                        "/api/me",
                        org.springframework.http.HttpMethod.GET,
                        authenticatedRequest(LINKED_ACCOUNT_ID, Map.of()),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).containsEntry("discordNickname", "서버별명/SWE");

        var other =
                rest.exchange(
                        "/api/me",
                        org.springframework.http.HttpMethod.GET,
                        authenticatedRequest(UNLINKED_ACCOUNT_ID, Map.of()),
                        Map.class);
        assertThat(other.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(other.getBody()).containsEntry("discordNickname", null);
    }

    @Test
    @DisplayName("실패 - 잘못 저장된 질문 배열은 질문 없는 폼으로 취급하지 않는다")
    void rejectsMalformedStoredForm() {
        jdbcTemplate.update(
                "UPDATE STUDY SET APPLICATION_FORM = CAST(? AS JSON) WHERE ID = ?",
                "{\"questions\":\"invalid\"}",
                STUDY_ID);

        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, validRequest()),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        assertThat(applicationCount()).isZero();
    }

    @Test
    @DisplayName("성공 - 정상적으로 비어 있는 질문 배열에는 기본 답변만 제출한다")
    void acceptsEmptyQuestionArray() {
        jdbcTemplate.update(
                "UPDATE STUDY SET APPLICATION_FORM = CAST(? AS JSON) WHERE ID = ?",
                "{\"questions\":[]}",
                STUDY_ID);
        Map<String, Object> body = new HashMap<>(validRequest());
        body.put("answers", Map.of());

        var response =
                rest.postForEntity(
                        "/api/studies/" + STUDY_ID + "/applications",
                        authenticatedRequest(LINKED_ACCOUNT_ID, body),
                        Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
    }

    @Test
    @DisplayName("성공 - 신청한 회원의 내 신청 여부는 신청서 ID와 행 생성 시각을 준다")
    void findsMyApplication() {
        insertApplication(10_640L, RECRUITMENT_ID, LINKED_ACCOUNT_ID, SUBMITTED_AT);

        var response = getMyApplication(STUDY_ID, LINKED_ACCOUNT_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody())
                .containsEntry("applied", true)
                .containsEntry("applicationId", 10_640)
                .containsEntry("submittedAt", "2026-09-19T12:00:00Z");
    }

    @Test
    @DisplayName("성공 - 신청하지 않은 회원은 applied=false 이고 ID·제출 시각은 null이다")
    void reportsNotApplied() {
        var response = getMyApplication(STUDY_ID, UNLINKED_ACCOUNT_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody())
                .containsEntry("applied", false)
                .containsEntry("applicationId", null)
                .containsEntry("submittedAt", null)
                .containsEntry("withdrawn", false);
    }

    @Test
    @DisplayName("성공 - 더 늦게 시작한 마감 회차가 있어도 열린 모집 회차의 신청을 본다")
    void prefersOpenRecruitment() {
        Instant now = Instant.now();
        insertRecruitment(PAST_RECRUITMENT_ID, now.minusSeconds(30), now.minusSeconds(10));
        insertApplication(10_640L, RECRUITMENT_ID, LINKED_ACCOUNT_ID, SUBMITTED_AT);
        insertApplication(10_641L, PAST_RECRUITMENT_ID, LINKED_ACCOUNT_ID, SUBMITTED_AT);

        var response = getMyApplication(STUDY_ID, LINKED_ACCOUNT_ID);

        assertThat(response.getBody()).containsEntry("applicationId", 10_640);
    }

    @Test
    @DisplayName("성공 - 열린 모집 회차가 없으면 시작이 가장 늦은 회차의 신청을 본다")
    void fallsBackToLatestRecruitmentAfterDeadline() {
        Instant now = Instant.now();
        jdbcTemplate.update(
                "UPDATE STUDY_RECRUITMENT SET RECRUIT_DEADLINE_AT = ? WHERE ID = ?",
                Timestamp.from(now.minusSeconds(1)),
                RECRUITMENT_ID);
        // ID 는 더 크지만 시작이 더 이른 회차 — ID 순으로 고르면 틀린다
        insertRecruitment(PAST_RECRUITMENT_ID, now.minusSeconds(7200), now.minusSeconds(3600));
        insertApplication(10_640L, RECRUITMENT_ID, LINKED_ACCOUNT_ID, SUBMITTED_AT);
        insertApplication(10_641L, PAST_RECRUITMENT_ID, LINKED_ACCOUNT_ID, SUBMITTED_AT);

        var response = getMyApplication(STUDY_ID, LINKED_ACCOUNT_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).containsEntry("applicationId", 10_640);
    }

    @Test
    @DisplayName("성공 - 참여 중단된 회원의 내 신청 여부는 withdrawn=true 이다")
    void reportsWithdrawn() {
        insertApplication(10_640L, RECRUITMENT_ID, LINKED_ACCOUNT_ID, SUBMITTED_AT);
        insertParticipant(LINKED_ACCOUNT_ID, "WITHDRAWN", "MEMBER");

        var response = getMyApplication(STUDY_ID, LINKED_ACCOUNT_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody())
                .containsEntry("applied", true)
                .containsEntry("withdrawn", true);
    }

    @Test
    @DisplayName("성공 - 참여 중인 회원은 withdrawn=false 이다")
    void reportsNotWithdrawnForActiveParticipant() {
        insertApplication(10_640L, RECRUITMENT_ID, LINKED_ACCOUNT_ID, SUBMITTED_AT);
        insertParticipant(LINKED_ACCOUNT_ID, "ACTIVE", "MEMBER");

        var response = getMyApplication(STUDY_ID, LINKED_ACCOUNT_ID);

        assertThat(response.getBody())
                .containsEntry("applied", true)
                .containsEntry("withdrawn", false);
    }

    @Test
    @DisplayName("성공 - 지난 회차에만 신청했어도 제출이 막히는 것과 같이 applied=true 이다")
    void reportsAppliedInEarlierRecruitment() {
        Instant now = Instant.now();
        insertRecruitment(PAST_RECRUITMENT_ID, now.minusSeconds(7200), now.minusSeconds(3600));
        insertApplication(10_641L, PAST_RECRUITMENT_ID, LINKED_ACCOUNT_ID, SUBMITTED_AT);

        var response = getMyApplication(STUDY_ID, LINKED_ACCOUNT_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody())
                .containsEntry("applied", true)
                .containsEntry("applicationId", 10_641);
    }

    @Test
    @DisplayName("실패 - 탈퇴로 계정이 지워진 토큰은 남은 신청서를 조회하지 못하고 401이다")
    void rejectsDeletedAccount() {
        insertApplication(10_640L, RECRUITMENT_ID, LINKED_ACCOUNT_ID, SUBMITTED_AT);
        var issuedBeforeLeave = authenticatedRequest(LINKED_ACCOUNT_ID, Map.of());
        jdbcTemplate.update("DELETE FROM ACCOUNT WHERE ID = ?", LINKED_ACCOUNT_ID);

        var response =
                rest.exchange(
                        "/api/studies/" + STUDY_ID + "/applications/me",
                        org.springframework.http.HttpMethod.GET,
                        issuedBeforeLeave,
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(response.getBody()).containsEntry("errorCode", "UNAUTHORIZED");
    }

    @Test
    @DisplayName("실패 - 토큰 없이 내 신청 여부를 물으면 401 + UNAUTHORIZED 이다")
    void rejectsUnauthenticatedMyApplication() {
        var response =
                rest.getForEntity("/api/studies/" + STUDY_ID + "/applications/me", Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(response.getBody()).containsEntry("errorCode", "UNAUTHORIZED");
    }

    @Test
    @DisplayName("실패 - 없는 스터디의 내 신청 여부는 404이다")
    void rejectsMyApplicationOfUnknownStudy() {
        var response = getMyApplication(999_999L, LINKED_ACCOUNT_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(response.getBody()).containsEntry("errorCode", "NOT_FOUND");
    }

    private org.springframework.http.ResponseEntity<Map> getMyApplication(
            Long studyId, Long accountId) {
        return rest.exchange(
                "/api/studies/" + studyId + "/applications/me",
                org.springframework.http.HttpMethod.GET,
                authenticatedRequest(accountId, Map.of()),
                Map.class);
    }

    private void insertAccount(Long id, String email, String discordId, Timestamp now) {
        jdbcTemplate.update(
                "INSERT INTO ACCOUNT (ID, EMAIL, NICKNAME, SYSTEM_ROLE, TIME_ZONE, DISCORD_ID,"
                        + " ONBOARDING_COMPLETED_AT, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                id,
                email,
                "submit_" + id,
                "MEMBER",
                "Asia/Seoul",
                discordId,
                now,
                now,
                now);
    }

    private void insertStudy(Timestamp now) {
        jdbcTemplate.update(
                "INSERT INTO STUDY_PROGRAM (ID, TITLE, STUDY_KIND, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, 'STUDY', ?, ?)",
                STUDY_ID,
                "신청 저장 프로그램",
                now,
                now);

        if (hasStudyColumn("IS_HIDDEN")) {
            insertStudyWithLegacyColumns(now);
            return;
        }

        jdbcTemplate.update(
                "INSERT INTO STUDY (ID, PROGRAM_ID, TITLE, ONE_LINE_SUMMARY, DESCRIPTION,"
                        + " CATEGORY, STATUS,"
                        + " APPLICATION_FORM, SCHEDULE, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, ?, ?, ?, ?, ?, CAST(? AS JSON), ?, ?, ?)",
                STUDY_ID,
                STUDY_ID,
                "신청 저장 스터디",
                "한 줄 소개",
                "상세 소개",
                "SOFTWARE",
                "OPEN",
                """
                {"title":"신청","description":null,"questions":[{"id":"reason","label":"지원 사유","type":"TEXTAREA","required":true,"options":null,"allowOther":null}]}
                """,
                "매주 수 20:00",
                now,
                now);
    }

    private boolean hasStudyColumn(String columnName) {
        Integer count =
                jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS"
                                + " WHERE TABLE_NAME = 'STUDY' AND COLUMN_NAME = ?",
                        Integer.class,
                        columnName);
        return count != null && count > 0;
    }

    private void insertStudyWithLegacyColumns(Timestamp now) {
        jdbcTemplate.update(
                "INSERT INTO STUDY (ID, PROGRAM_ID, TITLE, SLUG, ONE_LINE_SUMMARY, DESCRIPTION,"
                        + " CATEGORY, IS_HIDDEN, STUDY_DELIVERY_FORMAT, STATUS,"
                        + " APPLICATION_FORM, SCHEDULE, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS JSON), ?, ?, ?)",
                STUDY_ID,
                STUDY_ID,
                "신청 저장 스터디",
                "application-submission-test",
                "한 줄 소개",
                "상세 소개",
                "SOFTWARE",
                false,
                "ONLINE",
                "OPEN",
                """
                {"title":"신청","description":null,"questions":[{"id":"reason","label":"지원 사유","type":"TEXTAREA","required":true,"options":null,"allowOther":null}]}
                """,
                "매주 수 20:00",
                now,
                now);
    }

    private void insertRecruitment(Timestamp now) {
        jdbcTemplate.update(
                "INSERT INTO STUDY_RECRUITMENT (ID, STUDY_ID, TITLE, DESCRIPTION, START_AT,"
                        + " RECRUIT_DEADLINE_AT, RECRUITMENT_CAPACITY, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                RECRUITMENT_ID,
                STUDY_ID,
                "1차 모집",
                "모집 설명",
                Timestamp.from(Instant.now().minusSeconds(60)),
                Timestamp.from(Instant.now().plusSeconds(3600)),
                2,
                now,
                now);
    }

    private void insertRecruitment(Long id, Instant startAt, Instant deadlineAt) {
        Timestamp now = Timestamp.from(Instant.now());
        jdbcTemplate.update(
                "INSERT INTO STUDY_RECRUITMENT (ID, STUDY_ID, TITLE, DESCRIPTION, START_AT,"
                        + " RECRUIT_DEADLINE_AT, RECRUITMENT_CAPACITY, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                id,
                STUDY_ID,
                "다른 모집",
                "모집 설명",
                Timestamp.from(startAt),
                Timestamp.from(deadlineAt),
                2,
                now,
                now);
    }

    private void insertApplication(Long id, Long recruitmentId, Long accountId, Instant createdAt) {
        jdbcTemplate.update(
                "INSERT INTO STUDY_APPLICATION (ID, ACCOUNT_ID, RECRUITMENT_ID, FORM_ANSWER,"
                        + " CREATED_AT, UPDATED_AT) VALUES (?, ?, ?, CAST(? AS JSON), ?, ?)",
                id,
                accountId,
                recruitmentId,
                "{}",
                Timestamp.from(createdAt),
                Timestamp.from(createdAt));
    }

    private void insertGroup(Timestamp now) {
        jdbcTemplate.update(
                "INSERT INTO STUDY_GROUP (ID, STUDY_ID, NAME, START_AT, TIMEZONE, CAPACITY,"
                        + " GROUP_TYPE, CREATED_AT, UPDATED_AT) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                GROUP_ID,
                STUDY_ID,
                "기본 분반",
                null,
                "Asia/Seoul",
                null,
                "REGULAR",
                now,
                now);
    }

    private void clean() {
        jdbcTemplate.update("DELETE FROM STUDY_PARTICIPANT WHERE STUDY_ID = ?", STUDY_ID);
        jdbcTemplate.update(
                "DELETE FROM STUDY_APPLICATION WHERE RECRUITMENT_ID IN (?, ?)",
                RECRUITMENT_ID,
                PAST_RECRUITMENT_ID);
        jdbcTemplate.update("DELETE FROM STUDY_GROUP WHERE STUDY_ID = ?", STUDY_ID);
        jdbcTemplate.update("DELETE FROM STUDY_RECRUITMENT WHERE STUDY_ID = ?", STUDY_ID);
        jdbcTemplate.update("DELETE FROM STUDY WHERE ID = ?", STUDY_ID);
        jdbcTemplate.update("DELETE FROM STUDY_PROGRAM WHERE ID = ?", STUDY_ID);
        jdbcTemplate.update(
                "DELETE FROM ACCOUNT WHERE ID IN (?, ?, 10650, 10651, 10652)",
                LINKED_ACCOUNT_ID,
                UNLINKED_ACCOUNT_ID);
    }

    @TestConfiguration
    static class EventCapture {
        @Bean
        JoinedEvents joinedEvents() {
            return new JoinedEvents();
        }
    }

    static class JoinedEvents {
        final List<StudyParticipantJoined> received = new CopyOnWriteArrayList<>();

        @TransactionalEventListener
        void on(StudyParticipantJoined event) {
            received.add(event);
        }
    }
}
