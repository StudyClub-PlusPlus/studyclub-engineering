package com.studyclub.api.study;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.api.auth.JwtService;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.study.StudyCategory;
import com.studyclub.domain.study.StudyRecruitmentRepository;
import com.studyclub.domain.study.StudyRepository;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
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
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
class StudyUpdateIntegrationTest {

    private static final Long ADMIN_ID = 8010L;
    private static final Long LEADER_ID = 8011L;

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwtService;
    @Autowired AccountRepository accountRepository;
    @Autowired StudyRepository studyRepository;
    @Autowired StudyRecruitmentRepository recruitmentRepository;
    @Autowired JdbcTemplate jdbcTemplate;

    @BeforeEach
    void setUp() {
        rest.getRestTemplate().setRequestFactory(new JdkClientHttpRequestFactory());
        Timestamp now = Timestamp.from(Instant.now());
        insertAccountIfAbsent(ADMIN_ID, "admin-update-study@example.test", SystemRole.ADMIN, now);
        insertAccountIfAbsent(
                LEADER_ID, "leader-update-study@example.test", SystemRole.MEMBER, now);
    }

    @Test
    @DisplayName("성공 - ADMIN 이 전체 필드를 수정하면 204 + DB 값이 변경된다")
    void adminUpdatesAllFields() {
        Long studyId = createStudy("수정 전 제목", "수정 전 소개", "SOFTWARE");
        String futureDeadline =
                Instant.now().plusSeconds(86400).truncatedTo(ChronoUnit.MICROS).toString();

        Map<String, Object> body =
                Map.of(
                        "title", "수정 후 제목",
                        "oneLineSummary", "수정 후 소개",
                        "description", "상세 설명",
                        "category", "AI_ML",
                        "schedule", "매주 월 20:00",
                        "recruitDeadline", futureDeadline);

        var response =
                rest.exchange(
                        "/api/studies/" + studyId,
                        HttpMethod.PATCH,
                        authenticated(ADMIN_ID, body),
                        Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);

        var study = studyRepository.findById(studyId).orElseThrow();
        assertThat(study.getTitle()).isEqualTo("수정 후 제목");
        assertThat(study.getOneLineSummary()).isEqualTo("수정 후 소개");
        assertThat(study.getDescription()).isEqualTo("상세 설명");
        assertThat(study.getCategory()).isEqualTo(StudyCategory.AI_ML);
        assertThat(study.getSchedule()).isEqualTo("매주 월 20:00");

        var recruitment = recruitmentRepository.findFirstByStudyIdOrderByIdDesc(studyId);
        assertThat(recruitment).isPresent();
        assertThat(recruitment.get().getRecruitDeadlineAt())
                .isEqualTo(Instant.parse(futureDeadline));
    }

    @Test
    @DisplayName("성공 - 일부 필드만 전송하면 나머지 필드는 기존 값을 유지한다")
    void adminUpdatesPartialFields() {
        Long studyId = createStudy("원래 제목", "원래 소개", "ALGORITHM");

        Map<String, Object> body = Map.of("title", "바뀐 제목", "oneLineSummary", "원래 소개");

        var response =
                rest.exchange(
                        "/api/studies/" + studyId,
                        HttpMethod.PATCH,
                        authenticated(ADMIN_ID, body),
                        Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);

        var study = studyRepository.findById(studyId).orElseThrow();
        assertThat(study.getTitle()).isEqualTo("바뀐 제목");
        assertThat(study.getCategory()).isEqualTo(StudyCategory.ALGORITHM);
    }

    @Test
    @DisplayName("성공 - LEADER 도 수정 가능하다")
    void leaderCanUpdate() {
        Long studyId = createStudy("리더 수정 전", "소개", "SOFTWARE");
        insertParticipantIfAbsent(studyId, LEADER_ID, ParticipantRole.LEADER);

        Map<String, Object> body = Map.of("title", "리더 수정 후", "oneLineSummary", "소개");

        var response =
                rest.exchange(
                        "/api/studies/" + studyId,
                        HttpMethod.PATCH,
                        authenticated(LEADER_ID, body),
                        Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(studyRepository.findById(studyId).orElseThrow().getTitle()).isEqualTo("리더 수정 후");
    }

    @Test
    @DisplayName("성공 - recruitDeadline 을 수정하면 STUDY_RECRUITMENT 행이 업데이트된다")
    void adminUpdatesRecruitDeadline() {
        Long studyId = createStudy("마감일 수정", "소개", "DATA");
        String newDeadline =
                Instant.now().plusSeconds(172800).truncatedTo(ChronoUnit.MICROS).toString();

        Map<String, Object> body =
                Map.of(
                        "title", "마감일 수정",
                        "oneLineSummary", "소개",
                        "recruitDeadline", newDeadline);

        var response =
                rest.exchange(
                        "/api/studies/" + studyId,
                        HttpMethod.PATCH,
                        authenticated(ADMIN_ID, body),
                        Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        var recruitment = recruitmentRepository.findFirstByStudyIdOrderByIdDesc(studyId);
        assertThat(recruitment).isPresent();
        assertThat(recruitment.get().getRecruitDeadlineAt()).isEqualTo(Instant.parse(newDeadline));
    }

    @Test
    @DisplayName("성공 - 정원·진행 시작일·디스코드·드라이브 주소를 저장한다")
    void adminUpdatesOperationalFields() {
        Long studyId = createStudy("운영 필드", "소개", "DATA");

        Map<String, Object> body = new HashMap<>();
        body.put("capacity", 12);
        body.put("startAt", "2026-11-02T00:00:00Z");
        body.put("discordChannelUrl", "https://discord.com/channels/1/2");
        body.put("driveUrl", "https://drive.google.com/drive/folders/abc");

        var response = patch(studyId, body);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        var study = studyRepository.findById(studyId).orElseThrow();
        var recruitment =
                recruitmentRepository.findFirstByStudyIdOrderByIdDesc(studyId).orElseThrow();
        assertThat(recruitment.getRecruitmentCapacity()).isEqualTo(12);
        assertThat(study.getStartAt()).isEqualTo(Instant.parse("2026-11-02T00:00:00Z"));
        assertThat(study.getDiscordChannelUrl()).isEqualTo("https://discord.com/channels/1/2");
        assertThat(study.getDriveUrl()).isEqualTo("https://drive.google.com/drive/folders/abc");
    }

    @Test
    @DisplayName("성공 - null 을 보내면 정원·시작일·주소를 비우고, 키를 안 보낸 필드는 유지한다")
    void explicitNullClearsButMissingKeyKeeps() {
        Long studyId = createStudy("비우기", "소개", "DATA");
        Map<String, Object> fill = new HashMap<>();
        fill.put("capacity", 8);
        fill.put("startAt", "2026-11-02T00:00:00Z");
        fill.put("discordChannelUrl", "https://discord.com/channels/1/2");
        fill.put("driveUrl", "https://drive.google.com/drive/folders/abc");
        patch(studyId, fill);

        Map<String, Object> clear = new HashMap<>();
        clear.put("capacity", null);
        clear.put("discordChannelUrl", null);

        var response = patch(studyId, clear);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        var recruitment =
                recruitmentRepository.findFirstByStudyIdOrderByIdDesc(studyId).orElseThrow();
        assertThat(recruitment.getRecruitmentCapacity()).isNull();
        var study = studyRepository.findById(studyId).orElseThrow();
        assertThat(study.getDiscordChannelUrl()).isNull();
        assertThat(study.getStartAt()).isEqualTo(Instant.parse("2026-11-02T00:00:00Z"));
        assertThat(study.getDriveUrl()).isEqualTo("https://drive.google.com/drive/folders/abc");
    }

    @Test
    @DisplayName("실패 - 정원이 1 미만이면 400 INVALID_INPUT")
    void capacityBelowOneIsRejected() {
        Long studyId = createStudy("정원 0", "소개", "DATA");

        var response = patchForError(studyId, Map.of("capacity", 0));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
        var recruitment =
                recruitmentRepository.findFirstByStudyIdOrderByIdDesc(studyId).orElseThrow();
        assertThat(recruitment.getRecruitmentCapacity()).isNull();
    }

    @Test
    @DisplayName("실패 - http(s) 가 아닌 주소면 400 INVALID_INPUT")
    void nonHttpUrlIsRejected() {
        Long studyId = createStudy("주소 오류", "소개", "DATA");

        var response = patchForError(studyId, Map.of("driveUrl", "drive.google.com/abc"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
    }

    @Test
    @DisplayName("실패 - 사이트 경로는 종료일을 받지 않는다 (null 도) — 400 INVALID_INPUT, 값은 그대로")
    void siteRejectsEndAt() {
        Long studyId = createStudy("사이트 종료일", "소개", "DATA");
        Instant end = Instant.now().plus(30, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
        jdbcTemplate.update(
                "UPDATE STUDY SET END_AT = ? WHERE ID = ?", Timestamp.from(end), studyId);

        Map<String, Object> clear = new HashMap<>();
        clear.put("endAt", null);
        for (Map<String, Object> body :
                List.of(
                        Map.<String, Object>of(
                                "endAt", end.plus(10, ChronoUnit.DAYS).toString(), "title", "바꿈"),
                        clear)) {
            var response = patchForError(studyId, body);

            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
            assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
            var study = studyRepository.findById(studyId).orElseThrow();
            assertThat(study.getEndAt()).isEqualTo(end);
            assertThat(study.getTitle()).isEqualTo("사이트 종료일");
        }
    }

    @Test
    @DisplayName("실패 - 사이트 경로도 시작일을 종료일과 같거나 늦게 옮기면 400 INVALID_INPUT `startAt:`, 값은 그대로")
    void siteRejectsStartAtNotBeforeEndAt() {
        Long studyId = createStudy("사이트 시작일", "소개", "DATA");
        Instant end = Instant.now().plus(30, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
        // 시작일이 비어 있는 옛 기수 — 거절한 뒤에도 비어 있어야 한다
        jdbcTemplate.update(
                "UPDATE STUDY SET END_AT = ?, START_AT = NULL WHERE ID = ?",
                Timestamp.from(end),
                studyId);

        for (Instant startAt : List.of(end, end.plus(1, ChronoUnit.DAYS))) {
            var response = patchForError(studyId, Map.of("startAt", startAt.toString()));

            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
            assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
            assertThat((String) response.getBody().get("errorMessage")).startsWith("startAt:");
            var study = studyRepository.findById(studyId).orElseThrow();
            assertThat(study.getStartAt()).isNull();
            assertThat(study.getEndAt()).isEqualTo(end);
        }
    }

    @Test
    @DisplayName("실패 - 네비게이터가 아닌 회원은 403 FORBIDDEN")
    void memberCannotUpdate() {
        Long studyId = createStudy("권한 없음", "소개", "DATA");

        var response =
                rest.exchange(
                        "/api/studies/" + studyId,
                        HttpMethod.PATCH,
                        authenticated(LEADER_ID, Map.of("title", "바꿈")),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
    }

    private org.springframework.http.ResponseEntity<Void> patch(
            Long studyId, Map<String, Object> body) {
        return rest.exchange(
                "/api/studies/" + studyId,
                HttpMethod.PATCH,
                authenticated(ADMIN_ID, body),
                Void.class);
    }

    private org.springframework.http.ResponseEntity<Map> patchForError(
            Long studyId, Map<String, Object> body) {
        return rest.exchange(
                "/api/studies/" + studyId,
                HttpMethod.PATCH,
                authenticated(ADMIN_ID, body),
                Map.class);
    }

    private Long createStudy(String title, String oneLineSummary, String category) {
        Map<String, Object> body =
                Map.of(
                        "title",
                        title,
                        "recruitDeadline",
                        java.time.Instant.now().plusSeconds(86_400).toString(),
                        "oneLineSummary",
                        oneLineSummary,
                        "category",
                        category,
                        "programTitle",
                        "클럽",
                        "studyKind",
                        "CLUB",
                        "startAt",
                        "2099-01-01",
                        "endAt",
                        "2099-01-31");
        var response =
                rest.postForEntity("/api/admin/studies", authenticated(ADMIN_ID, body), Void.class);
        String path = response.getHeaders().getLocation().getPath();
        return Long.parseLong(path.substring(path.lastIndexOf('/') + 1));
    }

    private HttpEntity<Map<String, Object>> authenticated(
            Long accountId, Map<String, Object> body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.setBearerAuth(tokenFor(accountId));
        return new HttpEntity<>(body, headers);
    }

    private String tokenFor(Long accountId) {
        String email = accountRepository.findById(accountId).orElseThrow().getEmail();
        return jwtService.issueAccess(String.valueOf(accountId), email);
    }

    private void insertAccountIfAbsent(Long id, String email, SystemRole role, Timestamp now) {
        if (accountRepository.findById(id).isPresent()) {
            return;
        }
        jdbcTemplate.update(
                "INSERT INTO ACCOUNT (REAL_NAME, JOB_TITLE, COUNTRY_CODE, CITY, ID, EMAIL, NICKNAME, SYSTEM_ROLE, TIME_ZONE,"
                        + " ONBOARDING_COMPLETED_AT, CREATED_AT, UPDATED_AT)"
                        + " VALUES ('홍길동', 'BE', 'KR', 'Seoul', ?, ?, ?, ?, ?, ?, ?, ?)",
                id,
                email,
                "update_study_" + id,
                role.name(),
                "Asia/Seoul",
                now,
                now,
                now);
    }

    private void insertParticipantIfAbsent(Long studyId, Long accountId, ParticipantRole role) {
        int count =
                jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM STUDY_PARTICIPANT WHERE STUDY_ID = ? AND ACCOUNT_ID = ?",
                        Integer.class,
                        studyId,
                        accountId);
        if (count > 0) {
            return;
        }
        Timestamp now = Timestamp.from(Instant.now());
        jdbcTemplate.update(
                "INSERT INTO STUDY_PARTICIPANT (ACCOUNT_ID, STUDY_GROUP_ID, STUDY_ID, STATUS,"
                        + " PARTICIPANT_ROLE, JOINED_AT, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                accountId,
                0L,
                studyId,
                ParticipantStatus.ACTIVE.name(),
                role.name(),
                now,
                now,
                now);
    }
}
