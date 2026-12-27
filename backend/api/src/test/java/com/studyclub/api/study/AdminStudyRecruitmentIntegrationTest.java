package com.studyclub.api.study;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.api.auth.JwtService;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantRepository;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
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
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * 모집 즉시 마감 · 추가 모집 ({@code POST /api/admin/studies/{id}/recruitment/close} · {@code
 * /recruitments}). 진행 중에도 모집을 열고 닫을 수 있다 (specs/study-recruit-status/spec.md).
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
class AdminStudyRecruitmentIntegrationTest {

    private static final Long ADMIN_ID = 8530L;
    private static final AtomicLong ACCOUNT_SEQ = new AtomicLong(985_300L);

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwtService;
    @Autowired AccountRepository accountRepository;
    @Autowired StudyParticipantRepository participantRepository;
    @Autowired JdbcTemplate jdbcTemplate;

    @BeforeEach
    void setUp() {
        rest.getRestTemplate().setRequestFactory(new JdkClientHttpRequestFactory());
        insertAccountIfAbsent(ADMIN_ID, "admin-recruitment@example.test");
    }

    // ── 즉시 마감 ─────────────────────────────────────────────────────────────

    @Test
    @DisplayName("성공(즉시 마감) - 모집 중인 공개 스터디 → 204, 최신 회차 마감이 지금으로 당겨져 신청할 수 없다")
    void closeNow() {
        Long studyId = publishedStudy("즉시 마감 성공");
        setDeadline(studyId, Instant.now().plus(10, ChronoUnit.DAYS));

        var response = post("/api/admin/studies/" + studyId + "/recruitment/close", null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(latestDeadline(studyId)).isBeforeOrEqualTo(Instant.now());
        assertThat(publicItem("즉시 마감 성공")).containsEntry("canApply", false);
    }

    @Test
    @DisplayName("성공(즉시 마감) - 진행 중에 추가 모집하던 스터디도 닫는다")
    void closeNow_whileOngoing() {
        Long studyId = publishedStudy("진행 중 마감");
        setPeriod(
                studyId,
                Instant.now().minus(3, ChronoUnit.DAYS),
                Instant.now().plus(30, ChronoUnit.DAYS));
        setDeadline(studyId, Instant.now().plus(5, ChronoUnit.DAYS));

        var response = post("/api/admin/studies/" + studyId + "/recruitment/close", null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(publicItem("진행 중 마감"))
                .containsEntry("phase", "ONGOING")
                .containsEntry("canApply", false);
    }

    @Test
    @DisplayName("실패(즉시 마감) - 이미 마감됐으면 409 RECRUITMENT_ALREADY_CLOSED")
    void closeNow_alreadyClosed() {
        Long studyId = publishedStudy("이미 마감");
        setDeadline(studyId, Instant.now().minus(1, ChronoUnit.DAYS));

        var response = post("/api/admin/studies/" + studyId + "/recruitment/close", null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorCode", "RECRUITMENT_ALREADY_CLOSED");
    }

    @Test
    @DisplayName("실패(즉시 마감) - 작성 중이면 409 STUDY_NOT_PUBLISHED, 끝났으면 409 STUDY_ENDED")
    void closeNow_draftOrEnded() {
        Long draftId = createStudy("작성 중 마감");
        assertThat(post("/api/admin/studies/" + draftId + "/recruitment/close", null).getBody())
                .containsEntry("errorCode", "STUDY_NOT_PUBLISHED");

        Long endedId = publishedStudy("끝난 마감");
        setPeriod(
                endedId,
                Instant.now().minus(30, ChronoUnit.DAYS),
                Instant.now().minus(1, ChronoUnit.DAYS));
        assertThat(post("/api/admin/studies/" + endedId + "/recruitment/close", null).getBody())
                .containsEntry("errorCode", "STUDY_ENDED");
    }

    // ── 추가 모집 ─────────────────────────────────────────────────────────────

    @Test
    @DisplayName("성공(추가 모집) - 진행 중이고 마감된 스터디에 2차 회차를 연다 → 201, 목록은 진행 중이면서 신청 가능")
    void reopen_whileOngoing() {
        Long studyId = publishedStudy("진행 중 추가 모집");
        setPeriod(
                studyId,
                Instant.now().minus(3, ChronoUnit.DAYS),
                Instant.now().plus(30, ChronoUnit.DAYS));
        setDeadline(studyId, Instant.now().minus(5, ChronoUnit.DAYS));
        LocalDate deadline = LocalDate.now(ZoneId.of("Asia/Seoul")).plusDays(7);

        var response =
                post(
                        "/api/admin/studies/"
                                + studyId
                                + "/recruitments?displayTimeZone=Asia/Seoul",
                        Map.of("recruitDeadline", deadline.toString(), "capacity", 10));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        Map<String, Object> latest =
                jdbcTemplate.queryForMap(
                        "SELECT TITLE, RECRUITMENT_CAPACITY, START_AT FROM STUDY_RECRUITMENT"
                                + " WHERE STUDY_ID = ? ORDER BY ID DESC LIMIT 1",
                        studyId);
        assertThat(latest)
                .containsEntry("TITLE", "2차 모집")
                .containsEntry("RECRUITMENT_CAPACITY", 10);
        assertThat(latest.get("START_AT")).isNotNull();
        assertThat(publicItem("진행 중 추가 모집"))
                .containsEntry("phase", "ONGOING")
                .containsEntry("recruitStatus", "RECRUITING")
                .containsEntry("canApply", true)
                .containsEntry("capacity", 10);
    }

    @Test
    @DisplayName("실패(추가 모집) - 모집이 열려 있으면 409 RECRUITMENT_STILL_OPEN")
    void reopen_stillOpen() {
        Long studyId = publishedStudy("열린 모집");
        setDeadline(studyId, Instant.now().plus(3, ChronoUnit.DAYS));

        var response =
                post(
                        "/api/admin/studies/" + studyId + "/recruitments",
                        Map.of(
                                "recruitDeadline",
                                Instant.now().plus(10, ChronoUnit.DAYS).toString()));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorCode", "RECRUITMENT_STILL_OPEN");
    }

    @Test
    @DisplayName("실패(추가 모집) - 정원이 지금 인원 이하 · 마감이 과거 · 마감이 마지막 진행일 이후면 400")
    void reopen_invalidInput() {
        Long studyId = publishedStudy("추가 모집 검증");
        setPeriod(
                studyId,
                Instant.now().minus(3, ChronoUnit.DAYS),
                Instant.now().plus(10, ChronoUnit.DAYS));
        setDeadline(studyId, Instant.now().minus(5, ChronoUnit.DAYS));
        activeMembers(studyId, 2);
        String url = "/api/admin/studies/" + studyId + "/recruitments";

        var capacity =
                post(
                        url,
                        Map.of(
                                "recruitDeadline",
                                Instant.now().plus(3, ChronoUnit.DAYS).toString(),
                                "capacity",
                                2));
        assertThat(capacity.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat((String) capacity.getBody().get("errorMessage")).contains("capacity");

        var past =
                post(
                        url,
                        Map.of(
                                "recruitDeadline",
                                Instant.now().minus(1, ChronoUnit.HOURS).toString()));
        assertThat(past.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        var afterEnd =
                post(
                        url,
                        Map.of(
                                "recruitDeadline",
                                Instant.now().plus(20, ChronoUnit.DAYS).toString()));
        assertThat(afterEnd.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat((String) afterEnd.getBody().get("errorMessage")).contains("recruitDeadline");

        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT COUNT(*) FROM STUDY_RECRUITMENT WHERE STUDY_ID = ?",
                                Long.class,
                                studyId))
                .isEqualTo(1L);
    }

    // ── helpers ──────────────────────────────────────────────────────────────

    private Long createStudy(String title) {
        var response =
                rest.postForEntity(
                        "/api/admin/studies",
                        authenticated(
                                Map.of(
                                        "title",
                                        title,
                                        "recruitDeadline",
                                        java.time.Instant.now().plusSeconds(86_400).toString(),
                                        "oneLineSummary",
                                        "소개",
                                        "category",
                                        "DATA",
                                        "programTitle",
                                        title,
                                        "studyKind",
                                        "CLUB",
                                        "startAt",
                                        "2099-01-01",
                                        "endAt",
                                        "2099-01-31")),
                        Void.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        String path = response.getHeaders().getLocation().getPath();
        return Long.parseLong(path.substring(path.lastIndexOf('/') + 1));
    }

    private Long publishedStudy(String title) {
        Long studyId = createStudy(title);
        jdbcTemplate.update(
                "UPDATE STUDY SET APPLICATION_FORM = CAST(? AS JSON) WHERE ID = ?",
                "{\"questions\":[{\"id\":\"q1\",\"label\":\"intro\",\"type\":\"TEXT\"}]}",
                studyId);
        assertThat(post("/api/admin/studies/" + studyId + "/publish", null).getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
        return studyId;
    }

    private void setPeriod(Long studyId, Instant startAt, Instant endAt) {
        jdbcTemplate.update(
                "UPDATE STUDY SET START_AT = ?, END_AT = ? WHERE ID = ?",
                Timestamp.from(startAt),
                Timestamp.from(endAt),
                studyId);
    }

    private void setDeadline(Long studyId, Instant deadline) {
        jdbcTemplate.update(
                "UPDATE STUDY_RECRUITMENT SET RECRUIT_DEADLINE_AT = ? WHERE STUDY_ID = ?",
                Timestamp.from(deadline),
                studyId);
    }

    private Instant latestDeadline(Long studyId) {
        return jdbcTemplate.queryForObject(
                "SELECT RECRUIT_DEADLINE_AT FROM STUDY_RECRUITMENT WHERE STUDY_ID = ?"
                        + " ORDER BY ID DESC LIMIT 1",
                Instant.class,
                studyId);
    }

    private void activeMembers(Long studyId, int count) {
        for (int i = 0; i < count; i++) {
            participantRepository.save(
                    StudyParticipant.builder()
                            .accountId(ACCOUNT_SEQ.getAndIncrement())
                            .studyGroupId(studyId)
                            .studyId(studyId)
                            .status(ParticipantStatus.ACTIVE)
                            .participantRole(ParticipantRole.MEMBER)
                            .joinedAt(Instant.now())
                            .build());
        }
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> publicItem(String title) {
        var body = rest.getForEntity("/api/studies?keyword=" + title, Map.class).getBody();
        var items = (List<Map<String, Object>>) body.get("items");
        return items.stream()
                .filter(item -> title.equals(item.get("title")))
                .findFirst()
                .orElseThrow();
    }

    @SuppressWarnings("rawtypes")
    private ResponseEntity<Map> post(String url, Map<String, Object> body) {
        return rest.exchange(url, HttpMethod.POST, authenticated(body), Map.class);
    }

    private HttpEntity<Map<String, Object>> authenticated(Map<String, Object> body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        String email = accountRepository.findById(ADMIN_ID).orElseThrow().getEmail();
        headers.setBearerAuth(jwtService.issueAccess(String.valueOf(ADMIN_ID), email));
        return new HttpEntity<>(body, headers);
    }

    private void insertAccountIfAbsent(Long id, String email) {
        if (accountRepository.findById(id).isPresent()) {
            return;
        }
        Timestamp now = Timestamp.from(Instant.now());
        jdbcTemplate.update(
                "INSERT INTO ACCOUNT (REAL_NAME, JOB_TITLE, COUNTRY_CODE, CITY, ID, EMAIL, NICKNAME, SYSTEM_ROLE, TIME_ZONE,"
                        + " ONBOARDING_COMPLETED_AT, CREATED_AT, UPDATED_AT)"
                        + " VALUES ('홍길동', 'BE', 'KR', 'Seoul', ?, ?, ?, ?, ?, ?, ?, ?)",
                id,
                email,
                "recruit_" + id,
                SystemRole.ADMIN.name(),
                "Asia/Seoul",
                now,
                now,
                now);
    }
}
