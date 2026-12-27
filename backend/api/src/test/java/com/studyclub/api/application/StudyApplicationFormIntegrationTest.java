package com.studyclub.api.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.api.auth.JwtService;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.study.StudyRepository;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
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
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
class StudyApplicationFormIntegrationTest {

    private static final Long CAPTAIN_ID = 9600L;
    private static final Long LEADER_ID = 9601L;
    private static final Long MEMBER_ID = 9602L;
    private static final Long APPLICANT_ID = 9603L;
    private static final Long OTHER_CAPTAIN_ID = 9605L;
    private static final Long PUBLIC_STUDY_ID = 9701L;
    private static final Long EDITABLE_STUDY_ID = 9702L;
    private static final Long DRAFT_STUDY_ID = 9703L;
    private static final Long APPLIED_STUDY_ID = 9704L;
    private static final Long PUBLIC_RECRUITMENT_ID = 9801L;
    private static final Long EDITABLE_RECRUITMENT_ID = 9802L;
    private static final Long APPLIED_RECRUITMENT_ID = 9804L;

    @Autowired TestRestTemplate rest;

    @Autowired JwtService jwtService;

    @Autowired AccountRepository accountRepository;

    @Autowired JdbcTemplate jdbcTemplate;

    @Autowired StudyRepository studyRepository;

    @Autowired StudyApplicationFormService formService;

    @BeforeEach
    void seed() {
        Timestamp now = Timestamp.from(Instant.now());
        cleanSeedRows();
        insertAccount(CAPTAIN_ID, "application-form-captain@example.com", SystemRole.ADMIN, now);
        insertAccount(LEADER_ID, "application-form-leader@example.com", SystemRole.MEMBER, now);
        insertAccount(MEMBER_ID, "application-form-member@example.com", SystemRole.MEMBER, now);
        insertAccount(
                APPLICANT_ID, "application-form-applicant@example.com", SystemRole.MEMBER, now);
        insertAccount(
                OTHER_CAPTAIN_ID,
                "application-form-other-captain@example.com",
                SystemRole.ADMIN,
                now);
        insertStudy(
                PUBLIC_STUDY_ID,
                "OPEN",
                """
                {"title":"저장된 신청 제목","description":"저장된 설명","questions":[{"id":"reason","label":"지원 사유","type":"TEXT","required":true,"placeholder":"내 답변","description":null}]}
                """,
                now);
        insertStudy(EDITABLE_STUDY_ID, "OPEN", null, now);
        insertStudy(DRAFT_STUDY_ID, "DRAFT", null, now);
        insertStudy(
                APPLIED_STUDY_ID,
                "OPEN",
                """
                {"title":"신청","questions":[{"id":"reason","label":"지원 사유","type":"RADIO","required":true,"options":["논문","실습"],"allowOther":true}]}
                """,
                now);
        insertRecruitment(
                PUBLIC_RECRUITMENT_ID,
                PUBLIC_STUDY_ID,
                Instant.now().minusSeconds(3600),
                Instant.now().plusSeconds(3600),
                now);
        insertRecruitment(
                EDITABLE_RECRUITMENT_ID,
                EDITABLE_STUDY_ID,
                Instant.now().plusSeconds(3600),
                Instant.now().plusSeconds(7200),
                now);
        insertRecruitment(
                APPLIED_RECRUITMENT_ID,
                APPLIED_STUDY_ID,
                Instant.now().plusSeconds(3600),
                Instant.now().plusSeconds(7200),
                now);
        insertParticipant(LEADER_ID, EDITABLE_STUDY_ID, "LEADER", now);
        insertParticipant(LEADER_ID, DRAFT_STUDY_ID, "LEADER", now);
        insertParticipant(LEADER_ID, APPLIED_STUDY_ID, "LEADER", now);
        insertApplication(APPLIED_RECRUITMENT_ID, now);
    }

    @Test
    @DisplayName("성공 - 공개 스터디 신청 폼은 토큰 없이 조회한다")
    void publicFormIsReadableWithoutToken() {
        var response =
                rest.getForEntity(
                        "/api/studies/" + PUBLIC_STUDY_ID + "/application-form", Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).containsEntry("studyId", PUBLIC_STUDY_ID.intValue());
        assertThat(response.getBody()).containsEntry("title", "저장된 신청 제목");
        assertThat(response.getBody()).containsEntry("description", "저장된 설명");
        assertThat(response.getBody()).containsEntry("category", "SOFTWARE");
        assertThat(response.getBody()).containsKey("recruitDeadline");
        assertThat(response.getBody().get("questions")).asList().hasSize(1);
    }

    @Test
    @DisplayName("실패 - 사용자 사이트 PUT은 삭제되어 존재하지 않는다 (4xx — 메서드 불일치)")
    void sitePutIsRemoved() {
        var response =
                rest.exchange(
                        "/api/studies/" + EDITABLE_STUDY_ID + "/application-form",
                        HttpMethod.PUT,
                        authenticatedJsonRequest(LEADER_ID, validRequest()),
                        Map.class);

        assertThat(response.getStatusCode().is4xxClientError()).isTrue();
    }

    @Test
    @DisplayName("실패 - DRAFT 스터디 신청 폼은 미로그인 사용자가 조회할 수 없다")
    void draftFormRequiresAuthentication() {
        var response =
                rest.getForEntity(
                        "/api/studies/" + DRAFT_STUDY_ID + "/application-form", Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(response.getBody()).containsEntry("errorCode", "UNAUTHORIZED");
    }

    @Test
    @DisplayName("실패 - 일반 멤버는 백오피스로 신청 폼을 저장할 수 없다")
    void rejectsOutsider() {
        var response =
                rest.exchange(
                        "/api/admin/studies/" + EDITABLE_STUDY_ID + "/application-form",
                        HttpMethod.PUT,
                        authenticatedJsonRequest(MEMBER_ID, validRequest()),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(response.getBody()).containsEntry("errorCode", "FORBIDDEN");
    }

    @Test
    @DisplayName("성공 - 캡틴은 백오피스에서 신청 폼을 저장한다")
    void captainReplacesFormFromBackOffice() {
        var response =
                rest.exchange(
                        "/api/admin/studies/" + EDITABLE_STUDY_ID + "/application-form",
                        HttpMethod.PUT,
                        authenticatedJsonRequest(CAPTAIN_ID, validRequest()),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).containsEntry("title", "새 신청 폼");
    }

    @Test
    @DisplayName("실패 - 네비게이터는 백오피스로 신청 폼을 저장할 수 없다 (POL-0001)")
    void navigatorCannotUseBackOffice() {
        var response =
                rest.exchange(
                        "/api/admin/studies/" + EDITABLE_STUDY_ID + "/application-form",
                        HttpMethod.PUT,
                        authenticatedJsonRequest(LEADER_ID, validRequest()),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(response.getBody()).containsEntry("errorCode", "FORBIDDEN");
    }

    @Test
    @DisplayName("성공 - 신청서가 들어온 뒤에도 고치고, 사본이 없던 신청에는 저장 전 질문을 사본으로 남긴다")
    void editsFormAfterApplicationsAndKeepsOldQuestions() {
        var response =
                rest.exchange(
                        "/api/admin/studies/" + APPLIED_STUDY_ID + "/application-form",
                        HttpMethod.PUT,
                        authenticatedJsonRequest(CAPTAIN_ID, validRequest()),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody())
                .doesNotContainKeys("locked", "lockReason")
                .containsKey("questionVersion");
        assertThat(
                        new ObjectMapper()
                                .readValue(applicationSnapshot(APPLIED_RECRUITMENT_ID), List.class))
                .containsExactly(
                        Map.of(
                                "id",
                                "reason",
                                "label",
                                "지원 사유",
                                "type",
                                "RADIO",
                                "required",
                                true,
                                "options",
                                List.of("논문", "실습"),
                                "allowOther",
                                true,
                                "showInRoster",
                                false));
    }

    @Test
    @DisplayName("성공 - 이미 사본이 있는 신청은 폼을 다시 저장해도 사본이 그대로다")
    void keepsExistingSnapshotOnLaterSave() {
        rest.exchange(
                "/api/admin/studies/" + APPLIED_STUDY_ID + "/application-form",
                HttpMethod.PUT,
                authenticatedJsonRequest(CAPTAIN_ID, validRequest()),
                Map.class);
        String first = applicationSnapshot(APPLIED_RECRUITMENT_ID);

        var response =
                rest.exchange(
                        "/api/admin/studies/" + APPLIED_STUDY_ID + "/application-form",
                        HttpMethod.PUT,
                        authenticatedJsonRequest(
                                CAPTAIN_ID,
                                Map.of(
                                        "questions",
                                        List.of(
                                                Map.of(
                                                        "id",
                                                        "level",
                                                        "label",
                                                        "경험 수준",
                                                        "type",
                                                        "TEXT",
                                                        "required",
                                                        false)))),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(applicationSnapshot(APPLIED_RECRUITMENT_ID)).isEqualTo(first);
    }

    @Test
    @DisplayName("성공 - 모집이 시작된 스터디도 담당 캡틴이 신청 폼을 고친다")
    void editsFormAfterRecruitmentStarted() {
        var response =
                rest.exchange(
                        "/api/admin/studies/" + PUBLIC_STUDY_ID + "/application-form",
                        HttpMethod.PUT,
                        authenticatedJsonRequest(CAPTAIN_ID, validRequest()),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody().get("questions"))
                .asList()
                .singleElement()
                .satisfies(
                        question ->
                                assertThat((Map<String, Object>) question)
                                        .containsEntry("id", "motivation"));
    }

    @Test
    @DisplayName("실패 - 토큰 없이 신청 폼을 저장하면 401이다")
    void rejectsUnauthenticatedSave() {
        var response =
                rest.exchange(
                        "/api/admin/studies/" + EDITABLE_STUDY_ID + "/application-form",
                        HttpMethod.PUT,
                        new HttpEntity<>(validRequest()),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(response.getBody()).containsEntry("errorCode", "UNAUTHORIZED");
    }

    @Test
    @DisplayName("실패 - 없는 스터디의 신청 폼을 저장하면 404이다")
    void rejectsUnknownStudy() {
        var response =
                rest.exchange(
                        "/api/admin/studies/99999999/application-form",
                        HttpMethod.PUT,
                        authenticatedJsonRequest(CAPTAIN_ID, validRequest()),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(response.getBody()).containsEntry("errorCode", "NOT_FOUND");
    }

    @Test
    @DisplayName("실패 - 담당이 아닌 캡틴은 신청 폼을 저장할 수 없고 신청 사본도 채우지 않는다")
    void rejectsNonOwnerCaptain() {
        jdbcTemplate.update(
                "UPDATE STUDY SET OWNER_CAPTAIN_ID = ? WHERE ID = ?", CAPTAIN_ID, APPLIED_STUDY_ID);

        var response =
                rest.exchange(
                        "/api/admin/studies/" + APPLIED_STUDY_ID + "/application-form",
                        HttpMethod.PUT,
                        authenticatedJsonRequest(OTHER_CAPTAIN_ID, validRequest()),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(response.getBody()).containsEntry("errorCode", "FORBIDDEN");
        assertThat(applicationSnapshot(APPLIED_RECRUITMENT_ID)).isNull();
    }

    @Test
    @DisplayName("실패 - 플랫폼 기본 문항 id를 추가 질문에 넣으면 INVALID_INPUT이다")
    void rejectsReservedQuestionId() {
        Map<String, Object> request =
                Map.of(
                        "title",
                        "새 신청 폼",
                        "description",
                        "설명",
                        "questions",
                        List.of(
                                Map.of(
                                        "id",
                                        "discord",
                                        "label",
                                        "디스코드 서버 별명",
                                        "type",
                                        "TEXT",
                                        "required",
                                        true)));

        var response =
                rest.exchange(
                        "/api/admin/studies/" + EDITABLE_STUDY_ID + "/application-form",
                        HttpMethod.PUT,
                        authenticatedJsonRequest(CAPTAIN_ID, request),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
    }

    @Test
    @DisplayName("실패 - 기타 입력을 지원하지 않는 타입은 allowOther=false도 보내지 않는다")
    void rejectsAllowOtherOnUnsupportedType() {
        Map<String, Object> request =
                Map.of(
                        "questions",
                        List.of(
                                Map.of(
                                        "id",
                                        "motivation",
                                        "label",
                                        "지원 동기",
                                        "type",
                                        "TEXT",
                                        "required",
                                        true,
                                        "allowOther",
                                        false)));

        var response =
                rest.exchange(
                        "/api/admin/studies/" + EDITABLE_STUDY_ID + "/application-form",
                        HttpMethod.PUT,
                        authenticatedJsonRequest(CAPTAIN_ID, request),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
    }

    @Test
    @DisplayName("성공 - 시각 질문을 저장하고 자리 표시 문구는 버린다")
    void savesTimeQuestion() {
        Map<String, Object> request =
                Map.of(
                        "questions",
                        List.of(
                                Map.of(
                                        "id",
                                        "wakeUp",
                                        "label",
                                        "목표 시각",
                                        "type",
                                        "TIME",
                                        "required",
                                        true,
                                        "placeholder",
                                        "버려진다")));

        var response =
                rest.exchange(
                        "/api/admin/studies/" + EDITABLE_STUDY_ID + "/application-form",
                        HttpMethod.PUT,
                        authenticatedJsonRequest(CAPTAIN_ID, request),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody().get("questions"))
                .asList()
                .singleElement()
                .asInstanceOf(org.assertj.core.api.InstanceOfAssertFactories.MAP)
                .containsEntry("type", "TIME")
                .containsEntry("placeholder", null);
    }

    @Test
    @DisplayName("성공 - 출석부에 표시는 질문 2개까지 켤 수 있다")
    void acceptsTwoRosterQuestions() {
        var response =
                rest.exchange(
                        "/api/admin/studies/" + EDITABLE_STUDY_ID + "/application-form",
                        HttpMethod.PUT,
                        authenticatedJsonRequest(CAPTAIN_ID, rosterRequest(2)),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    @DisplayName("실패 - 출석부에 표시를 질문 3개에 켜면 INVALID_INPUT이다")
    void rejectsThreeRosterQuestions() {
        var response =
                rest.exchange(
                        "/api/admin/studies/" + EDITABLE_STUDY_ID + "/application-form",
                        HttpMethod.PUT,
                        authenticatedJsonRequest(CAPTAIN_ID, rosterRequest(3)),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
    }

    @Test
    @DisplayName("성공 - 요일 문항을 끄면 저장되고, 필드 없이 다시 저장해도 꺼진 채다")
    void keepsAvailableDaysSwitchedOff() {
        assertThat(saveForm(EDITABLE_STUDY_ID, Map.of("questions", List.of())).getBody())
                .containsEntry("askAvailableDays", true);
        assertThat(
                        saveForm(
                                        EDITABLE_STUDY_ID,
                                        Map.of("questions", List.of(), "askAvailableDays", false))
                                .getBody())
                .containsEntry("askAvailableDays", false);
        assertThat(saveForm(EDITABLE_STUDY_ID, Map.of("questions", List.of())).getBody())
                .containsEntry("askAvailableDays", false);
    }

    @Test
    @DisplayName("성공 - 요일 문항을 끈 폼은 신청에 실려 온 요일을 검사하지 않고 버린다")
    void ignoresAvailableDaysWhenSwitchedOff() {
        saveForm(PUBLIC_STUDY_ID, Map.of("questions", List.of(), "askAvailableDays", false));
        jdbcTemplate.update("UPDATE ACCOUNT SET DISCORD_ID = ? WHERE ID = ?", "960201", MEMBER_ID);

        var response =
                rest.exchange(
                        "/api/studies/" + PUBLIC_STUDY_ID + "/applications",
                        HttpMethod.POST,
                        authenticatedJsonRequest(
                                MEMBER_ID,
                                Map.of(
                                        "discordNickname",
                                        "크루",
                                        "availableDays",
                                        List.of("mon", "없는요일"),
                                        "scheduleAgreed",
                                        true,
                                        "answers",
                                        Map.of())),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        String stored =
                jdbcTemplate.queryForObject(
                        "SELECT FORM_ANSWER FROM STUDY_APPLICATION"
                                + " WHERE RECRUITMENT_ID = ? AND ACCOUNT_ID = ?",
                        String.class,
                        PUBLIC_RECRUITMENT_ID,
                        MEMBER_ID);
        assertThat(stored).doesNotContain("mon").contains("availableDays");
    }

    @Test
    @DisplayName("성공 - 기수를 복제하면 요일 문항 끔 설정도 따라간다")
    void copiesAvailableDaysSwitch() {
        saveForm(EDITABLE_STUDY_ID, Map.of("questions", List.of(), "askAvailableDays", false));
        var source = studyRepository.findById(EDITABLE_STUDY_ID).orElseThrow();
        var destination = studyRepository.findById(DRAFT_STUDY_ID).orElseThrow();

        formService.copyQuestions(source, destination);

        assertThat(destination.getApplicationForm()).contains("\"askAvailableDays\":false");
    }

    @Test
    @DisplayName("실패 - 장문형 질문에 출석부에 표시를 켜면 INVALID_INPUT이다")
    void rejectsRosterOnTextarea() {
        var response =
                saveForm(
                        EDITABLE_STUDY_ID,
                        Map.of(
                                "questions",
                                List.of(
                                        Map.of(
                                                "id",
                                                "essay",
                                                "label",
                                                "소감",
                                                "type",
                                                "TEXTAREA",
                                                "required",
                                                true,
                                                "showInRoster",
                                                true))));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
    }

    @Test
    @DisplayName("성공 - 클럽 신청 폼은 저장 요청이 true 여도 요일을 묻지 않는다 (POL-0012)")
    void clubFormNeverAsksAvailableDays() {
        makeClub(EDITABLE_STUDY_ID);

        var saved =
                saveForm(
                        EDITABLE_STUDY_ID,
                        Map.of("questions", List.of(), "askAvailableDays", true));

        assertThat(saved.getBody()).containsEntry("askAvailableDays", false);
    }

    @Test
    @DisplayName("성공 - 클럽 신청에 실려 온 요일은 저장하지 않는다 (POL-0012)")
    void ignoresAvailableDaysForClub() {
        makeClub(PUBLIC_STUDY_ID);
        jdbcTemplate.update("UPDATE ACCOUNT SET DISCORD_ID = ? WHERE ID = ?", "960202", MEMBER_ID);

        var response =
                rest.exchange(
                        "/api/studies/" + PUBLIC_STUDY_ID + "/applications",
                        HttpMethod.POST,
                        authenticatedJsonRequest(
                                MEMBER_ID,
                                Map.of(
                                        "discordNickname",
                                        "크루",
                                        "availableDays",
                                        List.of("mon"),
                                        "scheduleAgreed",
                                        true,
                                        "answers",
                                        Map.of("reason", "참여"))),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        String stored =
                jdbcTemplate.queryForObject(
                        "SELECT FORM_ANSWER FROM STUDY_APPLICATION"
                                + " WHERE RECRUITMENT_ID = ? AND ACCOUNT_ID = ?",
                        String.class,
                        PUBLIC_RECRUITMENT_ID,
                        MEMBER_ID);
        assertThat(stored).doesNotContain("mon").contains("availableDays");
    }

    private void makeClub(Long studyId) {
        jdbcTemplate.update("UPDATE STUDY_PROGRAM SET STUDY_KIND = 'CLUB' WHERE ID = ?", studyId);
    }

    private ResponseEntity<Map> saveForm(Long studyId, Map<String, Object> body) {
        return rest.exchange(
                "/api/admin/studies/" + studyId + "/application-form",
                HttpMethod.PUT,
                authenticatedJsonRequest(CAPTAIN_ID, body),
                Map.class);
    }

    private Map<String, Object> rosterRequest(int rosterCount) {
        List<Map<String, Object>> questions = new ArrayList<>();
        for (int i = 0; i < 3; i++) {
            questions.add(
                    Map.of(
                            "id",
                            "goal" + i,
                            "label",
                            "목표 " + i,
                            "type",
                            "TEXT",
                            "required",
                            true,
                            "showInRoster",
                            i < rosterCount));
        }
        return Map.of("questions", questions);
    }

    private Map<String, Object> validRequest() {
        return Map.of(
                "title",
                "새 신청\n폼",
                "description",
                "마크다운 **원문**",
                "questions",
                List.of(
                        Map.of(
                                "id",
                                "motivation",
                                "label",
                                "지원 동기",
                                "type",
                                "TEXTAREA",
                                "required",
                                true,
                                "placeholder",
                                "자유롭게 적어주세요",
                                "description",
                                "여러 줄 설명")));
    }

    private String applicationSnapshot(Long recruitmentId) {
        return jdbcTemplate.queryForObject(
                "SELECT QUESTIONS_SNAPSHOT FROM STUDY_APPLICATION WHERE RECRUITMENT_ID = ?",
                String.class,
                recruitmentId);
    }

    private HttpEntity<Map<String, Object>> authenticatedJsonRequest(
            Long accountId, Map<String, Object> body) {
        String email = accountRepository.findById(accountId).orElseThrow().getEmail();
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(jwtService.issueAccess(String.valueOf(accountId), email));
        return new HttpEntity<>(body, headers);
    }

    private void insertAccount(Long id, String email, SystemRole role, Timestamp now) {
        if (accountRepository.findById(id).isPresent()) {
            return;
        }
        jdbcTemplate.update(
                "INSERT INTO ACCOUNT (REAL_NAME, JOB_TITLE, COUNTRY_CODE, CITY, ID, EMAIL, NICKNAME, SYSTEM_ROLE, TIME_ZONE,"
                        + " ONBOARDING_COMPLETED_AT, CREATED_AT, UPDATED_AT)"
                        + " VALUES ('홍길동', 'BE', 'KR', 'Seoul', ?, ?, ?, ?, ?, ?, ?, ?)",
                id,
                email,
                "form_" + id,
                role.name(),
                "Asia/Seoul",
                now,
                now,
                now);
    }

    private void cleanSeedRows() {
        jdbcTemplate.update(
                "DELETE FROM STUDY_APPLICATION WHERE RECRUITMENT_ID IN (?, ?, ?)",
                PUBLIC_RECRUITMENT_ID,
                EDITABLE_RECRUITMENT_ID,
                APPLIED_RECRUITMENT_ID);
        jdbcTemplate.update(
                "DELETE FROM STUDY_PARTICIPANT WHERE STUDY_ID IN (?, ?, ?, ?)",
                PUBLIC_STUDY_ID,
                EDITABLE_STUDY_ID,
                DRAFT_STUDY_ID,
                APPLIED_STUDY_ID);
        jdbcTemplate.update(
                "DELETE FROM STUDY_RECRUITMENT WHERE ID IN (?, ?, ?)",
                PUBLIC_RECRUITMENT_ID,
                EDITABLE_RECRUITMENT_ID,
                APPLIED_RECRUITMENT_ID);
        jdbcTemplate.update(
                "DELETE FROM STUDY WHERE ID IN (?, ?, ?, ?)",
                PUBLIC_STUDY_ID,
                EDITABLE_STUDY_ID,
                DRAFT_STUDY_ID,
                APPLIED_STUDY_ID);
        jdbcTemplate.update(
                "DELETE FROM STUDY_PROGRAM WHERE ID IN (?, ?, ?, ?)",
                PUBLIC_STUDY_ID,
                EDITABLE_STUDY_ID,
                DRAFT_STUDY_ID,
                APPLIED_STUDY_ID);
    }

    private void insertStudy(Long id, String status, String applicationForm, Timestamp now) {
        // 종류는 프로그램이 갖는다 — 기수에는 컬럼이 없다. 프로그램 ID 는 기수 ID 와 같게 둔다
        jdbcTemplate.update(
                "INSERT INTO STUDY_PROGRAM (ID, TITLE, STUDY_KIND, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, 'STUDY', ?, ?)",
                id,
                "프로그램",
                now,
                now);
        jdbcTemplate.update(
                "INSERT INTO STUDY (ID, PROGRAM_ID, TITLE, ONE_LINE_SUMMARY, DESCRIPTION,"
                        + " CATEGORY, STATUS,"
                        + " APPLICATION_FORM, SCHEDULE, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, ?, ?, ?, ?, ?, CAST(? AS JSON), ?, ?, ?)",
                id,
                id,
                "신청 폼 스터디",
                "신청 폼 한 줄 소개",
                "신청 폼 상세 소개",
                "SOFTWARE",
                status,
                applicationForm,
                "매주 목 20:00",
                now,
                now);
    }

    private void insertRecruitment(
            Long id, Long studyId, Instant startAt, Instant recruitDeadlineAt, Timestamp now) {
        jdbcTemplate.update(
                "INSERT INTO STUDY_RECRUITMENT (ID, STUDY_ID, TITLE, DESCRIPTION, START_AT,"
                        + " RECRUIT_DEADLINE_AT, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                id,
                studyId,
                "1차 모집",
                "모집 설명",
                Timestamp.from(startAt),
                Timestamp.from(recruitDeadlineAt),
                now,
                now);
    }

    private void insertParticipant(Long accountId, Long studyId, String role, Timestamp now) {
        jdbcTemplate.update(
                "INSERT INTO STUDY_PARTICIPANT (ACCOUNT_ID, STUDY_GROUP_ID, STUDY_ID, STATUS,"
                        + " PARTICIPANT_ROLE, JOINED_AT, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                accountId,
                studyId,
                studyId,
                "ACTIVE",
                role,
                now,
                now,
                now);
    }

    private void insertApplication(Long recruitmentId, Timestamp now) {
        jdbcTemplate.update(
                "INSERT INTO STUDY_APPLICATION (ACCOUNT_ID, RECRUITMENT_ID, FORM_ANSWER,"
                        + " CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, CAST(? AS JSON), ?, ?)",
                APPLICANT_ID,
                recruitmentId,
                "{\"discordNickname\":\"홍길동/SWE/서울/백엔드\",\"answers\":{}}",
                now,
                now);
    }
}
