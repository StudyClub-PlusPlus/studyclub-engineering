package com.studyclub.api.study;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.api.auth.JwtService;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyRepository;
import com.studyclub.domain.study.StudyStatus;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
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

/** 스터디 공개·공개 취소 ({@code POST /api/admin/studies/{id}/publish·unpublish}). */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
class AdminStudyPublishIntegrationTest {

    private static final Long ADMIN_ID = 8520L;
    private static final long MISSING_STUDY_ID = 999_999_998L;

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwtService;
    @Autowired AccountRepository accountRepository;
    @Autowired StudyRepository studyRepository;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired StudyGroupRepository studyGroupRepository;
    @Autowired StudyParticipantRepository studyParticipantRepository;

    @BeforeEach
    void setUp() {
        rest.getRestTemplate().setRequestFactory(new JdkClientHttpRequestFactory());
        Timestamp now = Timestamp.from(Instant.now());
        insertAccountIfAbsent(ADMIN_ID, "admin-publish@example.test", SystemRole.ADMIN, now);
    }

    // ── publish 성공 ──────────────────────────────────────────────────────────

    @Test
    @DisplayName("성공(publish) - DRAFT+폼 있음 → 204, STATUS=OPEN, 최신 회차 START_AT 채워짐")
    void publish_draftWithForm() {
        Long studyId = createStudy("공개 테스트");
        setApplicationFormJson(
                studyId, "{\"questions\":[{\"id\":\"q1\",\"label\":\"intro\",\"type\":\"TEXT\"}]}");

        var response = postNoBody("/api/admin/studies/" + studyId + "/publish", ADMIN_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(studyRepository.findById(studyId).orElseThrow().getStatus())
                .isEqualTo(StudyStatus.OPEN);
        // 최신 모집 회차 START_AT 이 null 이 아니어야 한다
        Instant startAt =
                jdbcTemplate.queryForObject(
                        "SELECT START_AT FROM STUDY_RECRUITMENT WHERE STUDY_ID = ?"
                                + " ORDER BY ID DESC LIMIT 1",
                        Instant.class,
                        studyId);
        assertThat(startAt).isNotNull();
    }

    // ── 공개하면 바로 마감되는가 ──────────────────────────────────────────────

    @ParameterizedTest(name = "정원 {0} · 이어받은 2명 → {1}")
    @CsvSource(
            nullValues = "null",
            value = {"2, true", "1, true", "3, false", "null, false"})
    @DisplayName("성공(상세) - 이어받은 인원이 정원 이상이면 closesOnPublish, 미만 · 제한 없음이면 아니다. 공개는 막지 않는다")
    void detailWarnsWhenPublishCloses(Integer capacity, boolean expected) {
        Long studyId = createStudy("정원 경고 " + capacity);
        setApplicationFormJson(
                studyId, "{\"questions\":[{\"id\":\"q1\",\"label\":\"intro\",\"type\":\"TEXT\"}]}");
        jdbcTemplate.update(
                "UPDATE STUDY_RECRUITMENT SET RECRUITMENT_CAPACITY = ? WHERE STUDY_ID = ?",
                capacity,
                studyId);
        Long groupId = studyGroupRepository.save(StudyGroup.create(studyId, "이어받은 반")).getId();
        for (long accountId : new long[] {ADMIN_ID + 100_000, ADMIN_ID + 100_001}) {
            studyParticipantRepository.save(
                    StudyParticipant.builder()
                            .accountId(accountId)
                            .studyGroupId(groupId)
                            .studyId(studyId)
                            .status(ParticipantStatus.ACTIVE)
                            .participantRole(ParticipantRole.MEMBER)
                            .joinedAt(Instant.now())
                            .build());
        }

        var detail =
                rest.exchange(
                        "/api/admin/studies/" + studyId,
                        HttpMethod.GET,
                        authenticated(ADMIN_ID, null),
                        Map.class);

        assertThat(detail.getBody()).containsEntry("closesOnPublish", expected);
        assertThat(
                        postNoBody("/api/admin/studies/" + studyId + "/publish", ADMIN_ID)
                                .getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
    }

    // ── publish 실패 ──────────────────────────────────────────────────────────

    @Test
    @DisplayName("실패(publish) - 없는 studyId 는 404 NOT_FOUND")
    void publish_notFound() {
        var response = postNoBody("/api/admin/studies/" + MISSING_STUDY_ID + "/publish", ADMIN_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(response.getBody()).containsEntry("errorCode", "NOT_FOUND");
    }

    @Test
    @DisplayName("실패(publish) - 이미 OPEN 이면 409 CONFLICT")
    void publish_alreadyOpen() {
        Long studyId = createStudy("OPEN 재공개");
        setApplicationFormJson(
                studyId, "{\"questions\":[{\"id\":\"q1\",\"label\":\"intro\",\"type\":\"TEXT\"}]}");
        postNoBody("/api/admin/studies/" + studyId + "/publish", ADMIN_ID);

        var response = postNoBody("/api/admin/studies/" + studyId + "/publish", ADMIN_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorCode", "CONFLICT");
    }

    @Test
    @DisplayName("실패(publish) - 신청 폼 없으면 409 APPLICATION_FORM_REQUIRED")
    void publish_noApplicationForm() {
        Long studyId = createStudy("폼 없음 공개");

        var response = postNoBody("/api/admin/studies/" + studyId + "/publish", ADMIN_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorCode", "APPLICATION_FORM_REQUIRED");
    }

    @Test
    @DisplayName("실패(publish) - questions 0개면 409 APPLICATION_FORM_REQUIRED")
    void publish_emptyQuestions() {
        Long studyId = createStudy("빈 질문 공개");
        setApplicationFormJson(studyId, "{\"questions\":[]}");

        var response = postNoBody("/api/admin/studies/" + studyId + "/publish", ADMIN_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorCode", "APPLICATION_FORM_REQUIRED");
    }

    @Test
    @DisplayName("실패(publish) - 종료일이 지난 DRAFT 는 409 CONFLICT, DRAFT 그대로 — 공개하면 바로 끝나 명부가 완료로 바뀐다")
    void publish_endAtPassed() {
        Long studyId = createStudy("종료일 지난 공개");
        setApplicationFormJson(
                studyId, "{\"questions\":[{\"id\":\"q1\",\"label\":\"intro\",\"type\":\"TEXT\"}]}");
        setPeriod(
                studyId,
                Instant.now().minus(30, ChronoUnit.DAYS),
                Instant.now().minus(1, ChronoUnit.MINUTES));

        var response = postNoBody("/api/admin/studies/" + studyId + "/publish", ADMIN_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorCode", "CONFLICT");
        assertThat(studyRepository.findById(studyId).orElseThrow().getStatus())
                .isEqualTo(StudyStatus.DRAFT);
        assertThat(latestStartAt(studyId)).isNull();
    }

    // ── unpublish 성공 ────────────────────────────────────────────────────────

    @Test
    @DisplayName("성공(unpublish) - OPEN → 204, STATUS=DRAFT, 최신 회차 START_AT 을 비운다")
    void unpublish_openToDraft() {
        Long studyId = createStudy("공개 취소 테스트");
        setApplicationFormJson(
                studyId, "{\"questions\":[{\"id\":\"q1\",\"label\":\"intro\",\"type\":\"TEXT\"}]}");
        postNoBody("/api/admin/studies/" + studyId + "/publish", ADMIN_ID);
        assertThat(latestStartAt(studyId)).isNotNull();

        var response = postNoBody("/api/admin/studies/" + studyId + "/unpublish", ADMIN_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(studyRepository.findById(studyId).orElseThrow().getStatus())
                .isEqualTo(StudyStatus.DRAFT);
        // 모집 시작 전으로 돌아간다
        assertThat(latestStartAt(studyId)).isNull();
    }

    // ── unpublish 실패 ────────────────────────────────────────────────────────

    @Test
    @DisplayName("실패(unpublish) - 없는 studyId 는 404 NOT_FOUND")
    void unpublish_notFound() {
        var response =
                postNoBody("/api/admin/studies/" + MISSING_STUDY_ID + "/unpublish", ADMIN_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(response.getBody()).containsEntry("errorCode", "NOT_FOUND");
    }

    @Test
    @DisplayName("실패(unpublish) - DRAFT 에서 unpublish 는 409 CONFLICT")
    void unpublish_draft() {
        Long studyId = createStudy("DRAFT 공개 취소");

        var response = postNoBody("/api/admin/studies/" + studyId + "/unpublish", ADMIN_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorCode", "CONFLICT");
    }

    @Test
    @DisplayName("성공(unpublish) - 시작일 전인 OPEN 은 비공개로 바꿀 수 있다")
    void unpublish_beforeStart() {
        Long studyId = publishedStudy("시작 전 공개 취소");
        setPeriod(studyId, Instant.now().plus(7, ChronoUnit.DAYS), null);

        var response = postNoBody("/api/admin/studies/" + studyId + "/unpublish", ADMIN_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(studyRepository.findById(studyId).orElseThrow().getStatus())
                .isEqualTo(StudyStatus.DRAFT);
    }

    @Test
    @DisplayName("실패(unpublish) - 저장값이 OPEN 이어도 시작일이 지났으면 409 STUDY_ALREADY_STARTED")
    void unpublish_afterStart() {
        Long studyId = publishedStudy("진행 중 공개 취소");
        setPeriod(
                studyId,
                Instant.now().minus(1, ChronoUnit.DAYS),
                Instant.now().plus(30, ChronoUnit.DAYS));

        var response = postNoBody("/api/admin/studies/" + studyId + "/unpublish", ADMIN_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorCode", "STUDY_ALREADY_STARTED");
        assertThat(studyRepository.findById(studyId).orElseThrow().getStatus())
                .isEqualTo(StudyStatus.OPEN);
    }

    @Test
    @DisplayName("실패(unpublish) - 종료일이 지난 OPEN 도 409 STUDY_ALREADY_STARTED")
    void unpublish_afterEnd() {
        Long studyId = publishedStudy("종료 공개 취소");
        setPeriod(
                studyId,
                Instant.now().minus(30, ChronoUnit.DAYS),
                Instant.now().minus(1, ChronoUnit.DAYS));

        var response = postNoBody("/api/admin/studies/" + studyId + "/unpublish", ADMIN_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorCode", "STUDY_ALREADY_STARTED");
    }

    // ── helpers ──────────────────────────────────────────────────────────────

    private Long createStudy(String title) {
        var response =
                rest.postForEntity(
                        "/api/admin/studies",
                        authenticated(
                                ADMIN_ID,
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
        setApplicationFormJson(
                studyId, "{\"questions\":[{\"id\":\"q1\",\"label\":\"intro\",\"type\":\"TEXT\"}]}");
        postNoBody("/api/admin/studies/" + studyId + "/publish", ADMIN_ID);
        return studyId;
    }

    private void setPeriod(Long studyId, Instant startAt, Instant endAt) {
        jdbcTemplate.update(
                "UPDATE STUDY SET START_AT = ?, END_AT = ? WHERE ID = ?",
                Timestamp.from(startAt),
                endAt == null ? null : Timestamp.from(endAt),
                studyId);
    }

    private Instant latestStartAt(Long studyId) {
        return jdbcTemplate.queryForObject(
                "SELECT START_AT FROM STUDY_RECRUITMENT WHERE STUDY_ID = ? ORDER BY ID DESC LIMIT 1",
                Instant.class,
                studyId);
    }

    /**
     * 신청 폼을 직접 JDBC 로 주입한다 — 폼 문항 검증과 상관없이 공개 조건만 보려고. H2 JSON 컬럼은 {@code CAST(? AS JSON)} 로 저장해야
     * Hibernate 의 {@code @JdbcTypeCode(SqlTypes.JSON)} 가 올바르게 읽는다.
     */
    private void setApplicationFormJson(Long studyId, String formJson) {
        jdbcTemplate.update(
                "UPDATE STUDY SET APPLICATION_FORM = CAST(? AS JSON) WHERE ID = ?",
                formJson,
                studyId);
    }

    @SuppressWarnings("rawtypes")
    private ResponseEntity<Map> postNoBody(String url, Long accountId) {
        return rest.exchange(url, HttpMethod.POST, authenticated(accountId, null), Map.class);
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
                "publish_test_" + id,
                role.name(),
                "Asia/Seoul",
                now,
                now,
                now);
    }
}
