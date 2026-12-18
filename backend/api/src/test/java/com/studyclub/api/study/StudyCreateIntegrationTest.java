package com.studyclub.api.study;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.api.auth.JwtService;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.study.StudyKind;
import com.studyclub.domain.study.StudyProgram;
import com.studyclub.domain.study.StudyProgramRepository;
import com.studyclub.domain.study.StudyRecruitmentRepository;
import com.studyclub.domain.study.StudyRepository;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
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

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
class StudyCreateIntegrationTest {

    private static final String CLUB_START = "2099-01-01";

    private static final Long ADMIN_ID = 8001L;

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwtService;
    @Autowired AccountRepository accountRepository;
    @Autowired StudyRepository studyRepository;
    @Autowired StudyRecruitmentRepository recruitmentRepository;
    @Autowired StudyProgramRepository studyProgramRepository;
    @Autowired JdbcTemplate jdbcTemplate;

    @BeforeEach
    void setUp() {
        rest.getRestTemplate().setRequestFactory(new JdkClientHttpRequestFactory());
        Timestamp now = Timestamp.from(Instant.now());
        insertAccountIfAbsent(ADMIN_ID, "admin-create-study@example.test", SystemRole.ADMIN, now);
    }

    @ParameterizedTest
    @CsvSource({"STUDY, OPEN, true", "STUDY, DRAFT, false", "CLUB, OPEN, false"})
    void reportsCopyEligibilityBeforeEndStatusIsPersisted(
            String kind, String status, boolean eligible) {
        var body =
                new HashMap<String, Object>(
                        Map.of(
                                "title",
                                "종료 시각 경과",
                                "recruitDeadline",
                                java.time.Instant.now().plusSeconds(86_400).toString(),
                                "oneLineSummary",
                                "소개",
                                "category",
                                "DATA",
                                "studyKind",
                                kind));
        body.put("kickoffAt", kickoff());
        if ("CLUB".equals(kind)) {
            body.put("startAt", CLUB_START);
        }
        var created =
                rest.postForEntity("/api/admin/studies", authenticated(ADMIN_ID, body), Void.class);
        var path = created.getHeaders().getLocation().getPath();
        long id = Long.parseLong(path.substring(path.lastIndexOf('/') + 1));
        jdbcTemplate.update(
                "UPDATE STUDY SET STATUS = ?, END_AT = ? WHERE ID = ?",
                status,
                Timestamp.from(Instant.now().minusSeconds(60)),
                id);
        var detail = rest.exchange(path, HttpMethod.GET, authenticated(ADMIN_ID, null), Map.class);
        assertThat(detail.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(detail.getBody().get("status")).isEqualTo(status);
        assertThat(detail.getBody().get("canClose")).isEqualTo(false);
        assertThat(detail.getBody().get("canCopy")).isEqualTo(eligible);
        var sources =
                rest.exchange(
                        "/api/admin/studies?studyKind=STUDY&statuses=ENDED,CLOSED&studyId=" + id,
                        HttpMethod.GET,
                        authenticated(ADMIN_ID, null),
                        Map.class);
        assertThat(sources.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(sources.getBody().get("total")).isEqualTo(eligible ? 1 : 0);

        body.remove("studyKind");
        body.put("sourceStudyId", id);
        body.put("recruitDeadline", Instant.now().plusSeconds(86400).toString());
        var copy =
                rest.postForEntity("/api/admin/studies", authenticated(ADMIN_ID, body), Void.class);
        assertThat(copy.getStatusCode())
                .isEqualTo(eligible ? HttpStatus.CREATED : HttpStatus.BAD_REQUEST);
    }

    @Test
    void rejectsUnreadableStoredQuestionsWithoutLeavingNewStudy() {
        var body =
                new HashMap<String, Object>(
                        Map.of(
                                "title",
                                "원본",
                                "recruitDeadline",
                                java.time.Instant.now().plusSeconds(86_400).toString(),
                                "oneLineSummary",
                                "소개",
                                "category",
                                "DATA"));
        body.put("kickoffAt", kickoff());
        var created =
                rest.postForEntity("/api/admin/studies", authenticated(ADMIN_ID, body), Void.class);
        var path = created.getHeaders().getLocation().getPath();
        long sourceId = Long.parseLong(path.substring(path.lastIndexOf('/') + 1));
        jdbcTemplate.update(
                "UPDATE STUDY SET STATUS = 'ENDED', APPLICATION_FORM = ? WHERE ID = ?",
                "[null]",
                sourceId);
        long studies = studyRepository.count();
        long programs = studyProgramRepository.count();
        body.put("sourceStudyId", sourceId);
        body.put("recruitDeadline", Instant.now().plusSeconds(86400).toString());
        var copy =
                rest.postForEntity("/api/admin/studies", authenticated(ADMIN_ID, body), Void.class);
        assertThat(copy.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        assertThat(studyRepository.count()).isEqualTo(studies);
        assertThat(studyProgramRepository.count()).isEqualTo(programs);
    }

    @Test
    void preservesLegacyArrayQuestionOrderAndDefinitions() {
        Map<String, Object> body =
                new HashMap<>(
                        Map.of(
                                "title",
                                "배열 원본",
                                "recruitDeadline",
                                java.time.Instant.now().plusSeconds(86_400).toString(),
                                "oneLineSummary",
                                "소개",
                                "category",
                                "DATA"));
        body.put("kickoffAt", kickoff());
        var source =
                rest.postForEntity("/api/admin/studies", authenticated(ADMIN_ID, body), Void.class);
        String sourcePath = source.getHeaders().getLocation().getPath();
        long sourceId = Long.parseLong(sourcePath.substring(sourcePath.lastIndexOf('/') + 1));
        String questions =
                """
                [{"id":"choice","type":"RADIO","label":"선택","required":true,"options":["A","B"]},
                 {"id":"reason","type":"TEXTAREA","label":"이유","required":false}]
                """;
        jdbcTemplate.update(
                "UPDATE STUDY SET STATUS = 'ENDED', APPLICATION_FORM = ? WHERE ID = ?",
                questions,
                sourceId);

        body.put("sourceStudyId", sourceId);
        body.put("recruitDeadline", Instant.now().plusSeconds(86_400).toString());
        var copied =
                rest.postForEntity("/api/admin/studies", authenticated(ADMIN_ID, body), Void.class);
        assertThat(copied.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        String copyPath = copied.getHeaders().getLocation().getPath();
        long copyId = Long.parseLong(copyPath.substring(copyPath.lastIndexOf('/') + 1));
        var mapper = new tools.jackson.databind.ObjectMapper();
        assertThat(
                        mapper.readTree(
                                        studyRepository
                                                .findById(copyId)
                                                .orElseThrow()
                                                .getApplicationForm())
                                .get("questions"))
                .isEqualTo(mapper.readTree(questions));
    }

    @ParameterizedTest
    @ValueSource(strings = {"ENDED", "CLOSED"})
    void copiesOnlyQuestionsAndRequiresDeadlineForCopy(String sourceStatus) {
        var source =
                rest.postForEntity(
                        "/api/admin/studies",
                        authenticated(
                                ADMIN_ID,
                                Map.of(
                                        "title",
                                        "종료 원본",
                                        "recruitDeadline",
                                        java.time.Instant.now().plusSeconds(86_400).toString(),
                                        "oneLineSummary",
                                        "소개",
                                        "category",
                                        "DATA",
                                        "kickoffAt",
                                        SOURCE_KICKOFF)),
                        Void.class);
        var path = source.getHeaders().getLocation().getPath();
        long sourceId = Long.parseLong(path.substring(path.lastIndexOf('/') + 1));
        jdbcTemplate.update(
                "UPDATE STUDY SET STATUS = ?, APPLICATION_FORM = ? WHERE ID = ?",
                sourceStatus,
                """
                {"title":"원본 폼","description":"원본 설명","questions":[{"id":"reason","label":"지원 동기","type":"TEXTAREA","required":true}]}
                """,
                sourceId);

        Map<String, Object> body =
                new HashMap<>(
                        Map.of(
                                "title",
                                "종료 원본",
                                "recruitDeadline",
                                java.time.Instant.now().plusSeconds(86_400).toString(),
                                "oneLineSummary",
                                "새 소개",
                                "category",
                                "DATA",
                                "sourceStudyId",
                                sourceId));
        var missing =
                rest.postForEntity("/api/admin/studies", authenticated(ADMIN_ID, body), Void.class);
        assertThat(missing.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        var deadline = java.time.LocalDate.now().plusDays(3);
        body.put("recruitDeadline", deadline.toString());
        body.put("startAt", deadline.minusDays(1).toString());
        body.put("endAt", deadline.toString());
        var early =
                rest.postForEntity(
                        "/api/admin/studies", authenticated(ADMIN_ID, body), String.class);
        assertThat(early.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        // 시작일이 마감일 앞이어도 된다(진행 중 모집, ST-049) — 막히는 건 마지막 진행일이 마감일과 같은 날인 종료일이다
        assertThat(early.getBody()).contains("endAt").doesNotContain("startAt");
        var endAt =
                Instant.now()
                        .plusSeconds(10 * 86400)
                        .truncatedTo(java.time.temporal.ChronoUnit.SECONDS);
        body.put("endAt", endAt.toString());

        body.put("startAt", deadline.plusDays(3).toString());
        // 복제도 STUDY 라 킥오프가 필수다 — 원본 킥오프를 가져오지 않는다
        var noKickoff =
                rest.postForEntity(
                        "/api/admin/studies", authenticated(ADMIN_ID, body), String.class);
        assertThat(noKickoff.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(noKickoff.getBody()).contains("kickoffAt");
        String newKickoff = kickoff();
        body.put("kickoffAt", newKickoff);
        long before = studyRepository.count();
        body.put("expectedSourceThumbnailUrl", "/previous.png");
        var changed =
                rest.postForEntity(
                        "/api/admin/studies", authenticated(ADMIN_ID, body), String.class);
        assertThat(changed.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(changed.getBody()).contains("STUDY_COPY_THUMBNAIL_CHANGED");
        assertThat(studyRepository.count()).isEqualTo(before);

        body.put("expectedSourceThumbnailUrl", "");
        var copied =
                rest.postForEntity("/api/admin/studies", authenticated(ADMIN_ID, body), Void.class);
        assertThat(copied.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        var copyPath = copied.getHeaders().getLocation().getPath();
        var copy =
                studyRepository
                        .findById(Long.parseLong(copyPath.substring(copyPath.lastIndexOf('/') + 1)))
                        .orElseThrow();
        var original = studyRepository.findById(sourceId).orElseThrow();
        assertThat(copy.getEndAt()).isEqualTo(endAt);
        assertThat(copy.getProgramId()).isNotEqualTo(original.getProgramId());
        assertThat(copy.getStatus().name()).isEqualTo("DRAFT");
        assertThat(copy.getApplicationForm()).contains("지원 동기").doesNotContain("원본 폼", "원본 설명");
        assertThat(original.getApplicationForm()).contains("원본 폼");
        assertThat(kickoffOf(copy.getId())).isEqualTo(newKickoff);
        assertThat(kickoffOf(sourceId)).isEqualTo(SOURCE_KICKOFF);
    }

    private static final String SOURCE_KICKOFF =
            Instant.now()
                    .plusSeconds(86_400)
                    .truncatedTo(java.time.temporal.ChronoUnit.SECONDS)
                    .toString();

    private static String kickoff() {
        return Instant.now()
                .plusSeconds(5 * 86_400)
                .truncatedTo(java.time.temporal.ChronoUnit.SECONDS)
                .toString();
    }

    private Object kickoffOf(long studyId) {
        return rest.exchange(
                        "/api/admin/studies/" + studyId,
                        HttpMethod.GET,
                        authenticated(ADMIN_ID, null),
                        Map.class)
                .getBody()
                .get("kickoffAt");
    }

    @Test
    @DisplayName("실패 - 킥오프가 진행 시작일보다 늦으면 등록 · 수정 모두 400")
    void rejectsKickoffAfterStart() {
        Map<String, Object> body = new HashMap<>(body("킥오프 순서"));
        body.put("studyKind", "STUDY");
        body.put("startAt", "2030-03-10");
        body.put("kickoffAt", "2030-03-11T03:00:00Z");
        var late = createForError(body);
        assertThat(late.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(late.getBody().toString()).contains("kickoffAt");

        body.put("kickoffAt", "2030-03-10T03:00:00Z");
        long studyId = createdStudyId(body);

        var earlierStart = patchStudy(studyId, Map.of("startAt", "2030-03-09"));
        assertThat(earlierStart.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(earlierStart.getBody()).contains("startAt");
        var laterKickoff = patchStudy(studyId, Map.of("kickoffAt", "2030-03-11T03:00:00Z"));
        assertThat(laterKickoff.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(laterKickoff.getBody()).contains("kickoffAt");
        assertThat(kickoffOf(studyId)).isEqualTo("2030-03-10T03:00:00Z");
    }

    @Test
    @DisplayName("성공 - ADMIN 이 필수 항목만 채우면 201 + STUDY·STUDY_RECRUITMENT·기본반 행이 생성된다")
    void adminCreatesStudy() {
        Map<String, Object> body =
                Map.of(
                        "title",
                        "AI 논문 스터디",
                        "recruitDeadline",
                        java.time.Instant.now().plusSeconds(86_400).toString(),
                        "oneLineSummary",
                        "AI 논문을 함께 읽고 토론합니다.",
                        "category",
                        "AI_ML",
                        "studyKind",
                        "CLUB",
                        "startAt",
                        CLUB_START);

        var response =
                rest.postForEntity("/api/admin/studies", authenticated(ADMIN_ID, body), Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(response.getHeaders().getLocation()).isNotNull();
        String path = response.getHeaders().getLocation().getPath();
        assertThat(path).startsWith("/api/admin/studies/");

        Long studyId = Long.parseLong(path.substring(path.lastIndexOf('/') + 1));
        var study = studyRepository.findById(studyId);
        assertThat(study).isPresent();
        assertThat(study.get().getTitle()).isEqualTo("AI 논문 스터디");
        assertThat(study.get().getCategory().name()).isEqualTo("AI_ML");
        assertThat(study.get().getStatus().name()).isEqualTo("DRAFT");

        var recruitment = recruitmentRepository.findFirstByStudyIdOrderByIdDesc(studyId);
        assertThat(recruitment).isPresent();
        assertThat(recruitment.get().getRecruitDeadlineAt()).isNotNull();
        // 모집 시작 시각은 공개할 때 채운다 — 등록 직후엔 비어 있다
        assertThat(recruitment.get().getStartAt()).isNull();

        assertThat(
                        jdbcTemplate.queryForList(
                                "SELECT NAME FROM STUDY_GROUP WHERE STUDY_ID = ?",
                                String.class,
                                studyId))
                .containsExactly("기본반");
    }

    @Test
    @DisplayName("성공 - 등록 직후(공개 전)에는 신청 폼을 저장할 수 있다")
    void applicationFormIsEditableRightAfterCreate() {
        var created =
                rest.postForEntity(
                        "/api/admin/studies",
                        authenticated(
                                ADMIN_ID,
                                Map.of(
                                        "title",
                                        "폼 먼저",
                                        "recruitDeadline",
                                        java.time.Instant.now().plusSeconds(86_400).toString(),
                                        "oneLineSummary",
                                        "소개",
                                        "category",
                                        "DATA",
                                        "studyKind",
                                        "CLUB",
                                        "startAt",
                                        CLUB_START)),
                        Void.class);
        String path = created.getHeaders().getLocation().getPath();

        Map<String, Object> form =
                Map.of(
                        "title",
                        "신청서",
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
                                        true)));
        var response =
                rest.exchange(
                        path + "/application-form",
                        HttpMethod.PUT,
                        authenticated(ADMIN_ID, form),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    @DisplayName("성공 - recruitDeadline 을 포함하면 STUDY_RECRUITMENT 에 저장된다")
    void adminCreatesStudyWithDeadline() {
        String futureDeadline = Instant.now().plusSeconds(86400).toString();
        Map<String, Object> body =
                Map.of(
                        "title",
                        "백엔드 스터디",
                        "oneLineSummary",
                        "백엔드 심화 학습",
                        "category",
                        "SOFTWARE",
                        "recruitDeadline",
                        futureDeadline,
                        "studyKind",
                        "CLUB",
                        "startAt",
                        CLUB_START);

        var response =
                rest.postForEntity("/api/admin/studies", authenticated(ADMIN_ID, body), Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        String path = response.getHeaders().getLocation().getPath();
        Long studyId = Long.parseLong(path.substring(path.lastIndexOf('/') + 1));
        var recruitment = recruitmentRepository.findFirstByStudyIdOrderByIdDesc(studyId);
        assertThat(recruitment).isPresent();
        assertThat(recruitment.get().getRecruitDeadlineAt()).isNotNull();
    }

    @Test
    @DisplayName("실패 - recruitDeadline 이 없으면 400 — 상시 모집은 없다")
    void rejectsCreationWithoutDeadline() {
        long before = studyRepository.count();

        var response =
                createForError(
                        Map.of(
                                "title", "오픈 스터디",
                                "oneLineSummary", "마감 없는 스터디",
                                "category", "ALGORITHM",
                                "studyKind", "CLUB",
                                "startAt", CLUB_START));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody().toString()).contains("recruitDeadline");
        assertThat(studyRepository.count()).isEqualTo(before);
    }

    @Test
    @DisplayName("성공 - studyProgramId 를 지정하면 그 클럽 아래 새 기수가 생성된다")
    void adminCreatesStudyUnderExistingProgram() {
        StudyProgram program = saveProgram("클럽 시리즈", StudyKind.CLUB);
        Map<String, Object> body =
                Map.of(
                        "studyProgramId",
                        program.getId(),
                        "title",
                        "클럽 3기",
                        "recruitDeadline",
                        Instant.now().plusSeconds(86_400).toString(),
                        "oneLineSummary",
                        "3기 모집",
                        "category",
                        "SOFTWARE",
                        "startAt",
                        CLUB_START);

        var response =
                rest.postForEntity("/api/admin/studies", authenticated(ADMIN_ID, body), Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        String path = response.getHeaders().getLocation().getPath();
        Long studyId = Long.parseLong(path.substring(path.lastIndexOf('/') + 1));
        assertThat(studyRepository.findById(studyId))
                .isPresent()
                .hasValueSatisfying(s -> assertThat(s.getProgramId()).isEqualTo(program.getId()));
    }

    @Test
    @DisplayName("성공 - studyKind 를 주면 그 종류로 새 프로그램이 만들어진다 (기본은 STUDY)")
    void adminCreatesNewProgramWithKind() {
        Long clubStudyId = createdStudyId(bodyWith("studyKind", "CLUB", "클럽으로 등록"));
        Map<String, Object> studyBody = new HashMap<>(body("기본 종류"));
        studyBody.put("kickoffAt", Instant.now().plusSeconds(86400).toString());
        Long defaultStudyId = createdStudyId(studyBody);

        assertThat(programOf(clubStudyId).getStudyKind()).isEqualTo(StudyKind.CLUB);
        // 종류를 안 보내면 STUDY 다 — 대부분의 프로그램이 이쪽이다
        assertThat(programOf(defaultStudyId).getStudyKind()).isEqualTo(StudyKind.STUDY);
    }

    @Test
    @DisplayName("성공 - 클럽 기수는 시작하는 달의 날마다 회차를 기본 반에 함께 만들고, 출석 행은 넣지 않는다")
    void clubCohortCreatesDailyMeetings() {
        Map<String, Object> body = bodyWith("studyKind", "CLUB", "1월 클럽");
        // 2027-01-01 0시 KST ~ 2027-02-01 0시 KST — 1월 한 달
        body.put("startAt", "2026-12-31T15:00:00Z");
        body.put("endAt", "2027-01-31T15:00:00Z");

        Long studyId = createdStudyId(body);

        List<Instant> scheduled =
                jdbcTemplate
                        .queryForList(
                                "SELECT m.SCHEDULED_AT FROM STUDY_MEETING m JOIN STUDY_GROUP g ON g.ID ="
                                        + " m.STUDY_GROUP_ID WHERE g.STUDY_ID = ? ORDER BY m.SCHEDULED_AT",
                                Timestamp.class,
                                studyId)
                        .stream()
                        .map(Timestamp::toInstant)
                        .toList();
        assertThat(scheduled).hasSize(31);
        assertThat(scheduled.get(0)).isEqualTo(Instant.parse("2026-12-31T15:00:00Z"));
        assertThat(scheduled.get(30)).isEqualTo(Instant.parse("2027-01-30T15:00:00Z"));
        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT COUNT(DISTINCT m.STUDY_GROUP_ID) FROM STUDY_MEETING m JOIN"
                                        + " STUDY_GROUP g ON g.ID = m.STUDY_GROUP_ID WHERE g.STUDY_ID = ?"
                                        + " AND g.GROUP_TYPE = 'REGULAR'",
                                Integer.class,
                                studyId))
                .isEqualTo(1);
        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT COUNT(*) FROM STUDY_ATTENDANCE WHERE STUDY_ID = ?",
                                Integer.class,
                                studyId))
                .isZero();
    }

    @Test
    @DisplayName("성공 - 종료일 없이 달 중간에 시작하는 클럽 기수도 그 달 1일~말일 회차를 만든다")
    void clubCohortMidMonthWithoutEnd() {
        Map<String, Object> body = bodyWith("studyKind", "CLUB", "3월 중간 시작 클럽");
        // 2027-03-15 0시 KST, 종료일 없음
        body.put("startAt", "2027-03-14T15:00:00Z");

        Long studyId = createdStudyId(body);

        List<Timestamp> scheduled =
                jdbcTemplate.queryForList(
                        "SELECT m.SCHEDULED_AT FROM STUDY_MEETING m JOIN STUDY_GROUP g ON g.ID ="
                                + " m.STUDY_GROUP_ID WHERE g.STUDY_ID = ? ORDER BY m.SCHEDULED_AT",
                        Timestamp.class,
                        studyId);
        assertThat(scheduled).hasSize(31);
        assertThat(scheduled.get(0).toInstant()).isEqualTo(Instant.parse("2027-02-28T15:00:00Z"));
    }

    @Test
    @DisplayName("실패 - 시작일 없이는 클럽을 등록할 수 없다 (새 프로그램 · 기존 클럽의 새 기수)")
    void clubRequiresStartAt() {
        Map<String, Object> newProgram = new HashMap<>(body("시작일 없는 클럽"));
        newProgram.put("studyKind", "CLUB");
        Map<String, Object> nextCohort = new HashMap<>(body("시작일 없는 기수"));
        nextCohort.put("studyProgramId", saveProgram("클럽", StudyKind.CLUB).getId());

        for (Map<String, Object> body : List.of(newProgram, nextCohort)) {
            var response = createForError(body);

            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
            assertThat((String) response.getBody().get("errorMessage")).contains("startAt");
        }
    }

    @Test
    @DisplayName("실패 - 클럽 기수의 시작일은 비울 수 없다 (400) · 회차는 그대로")
    void clubStartCannotBeCleared() {
        Long studyId = createdStudyId(bodyWith("studyKind", "CLUB", "비울 수 없는 클럽"));
        List<Long> before = clubMeetingIds(studyId);
        Map<String, Object> clear = new HashMap<>();
        clear.put("startAt", null);

        var response = patchStudy(studyId, clear);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).contains("startAt");
        assertThat(clubMeetingIds(studyId)).isEqualTo(before);
    }

    @Test
    @DisplayName("성공 - 시작 전 클럽 기수의 시작일을 다른 달로 옮기면 날마다 회차를 새 달로 다시 만든다")
    void clubMonthChangeBeforeStartRebuildsMeetings() {
        Map<String, Object> body = bodyWith("studyKind", "CLUB", "옮길 클럽");
        body.put("startAt", "2026-12-31T15:00:00Z"); // 2027-01-01 KST
        Long studyId = createdStudyId(body);

        var response = patchStudy(studyId, Map.of("startAt", "2027-01-31T15:00:00Z")); // 2/1 KST

        assertThat(response.getStatusCode().is2xxSuccessful()).isTrue();
        List<Instant> scheduled = clubMeetingTimes(studyId);
        assertThat(scheduled).hasSize(28);
        assertThat(scheduled.get(0)).isEqualTo(Instant.parse("2027-01-31T15:00:00Z"));
    }

    @Test
    @DisplayName("성공 - 달을 옮기면서 디스코드 링크도 함께 고치면 둘 다 저장된다 (회차 다시 만들기가 수정을 잃지 않는다)")
    void clubMonthChangeKeepsOtherChangesInSameRequest() {
        Map<String, Object> body = bodyWith("studyKind", "CLUB", "링크도 고치는 클럽");
        body.put("startAt", "2026-12-31T15:00:00Z");
        Long studyId = createdStudyId(body);

        var response =
                patchStudy(
                        studyId,
                        Map.of(
                                "startAt", "2027-01-31T15:00:00Z",
                                "discordChannelUrl", "https://discord.gg/moved"));

        assertThat(response.getStatusCode().is2xxSuccessful()).isTrue();
        assertThat(clubMeetingTimes(studyId)).hasSize(28);
        assertThat(studyRepository.findById(studyId).orElseThrow().getDiscordChannelUrl())
                .isEqualTo("https://discord.gg/moved");
    }

    @Test
    @DisplayName("성공 - 같은 달 안에서 시작일만 바꾸면 회차는 그대로다")
    void clubSameMonthChangeKeepsMeetings() {
        Map<String, Object> body = bodyWith("studyKind", "CLUB", "같은 달 클럽");
        body.put("startAt", "2026-12-31T15:00:00Z");
        Long studyId = createdStudyId(body);
        List<Long> before = clubMeetingIds(studyId);

        var response = patchStudy(studyId, Map.of("startAt", "2027-01-14T15:00:00Z")); // 1/15 KST

        assertThat(response.getStatusCode().is2xxSuccessful()).isTrue();
        assertThat(clubMeetingIds(studyId)).hasSize(31).isEqualTo(before);
    }

    @Test
    @DisplayName("성공 - 시작일이 비어 있는 옛 클럽 기수에 시작일을 넣으면 그 달 회차를 만든다")
    void clubFirstStartCreatesMeetings() {
        Long studyId = createdStudyId(bodyWith("studyKind", "CLUB", "나중에 시작일"));
        // 시작일이 필수가 아니던 때 등록한 기수
        jdbcTemplate.update(
                "DELETE FROM STUDY_MEETING WHERE STUDY_GROUP_ID IN"
                        + " (SELECT ID FROM STUDY_GROUP WHERE STUDY_ID = ?)",
                studyId);
        jdbcTemplate.update("UPDATE STUDY SET START_AT = NULL WHERE ID = ?", studyId);

        var response = patchStudy(studyId, Map.of("startAt", "2027-02-28T15:00:00Z")); // 3/1 KST

        assertThat(response.getStatusCode().is2xxSuccessful()).isTrue();
        assertThat(clubMeetingTimes(studyId)).hasSize(31);
    }

    @Test
    @DisplayName("실패 - 시작한 클럽 기수는 다른 달로 옮길 수 없다 (400) · 회차는 그대로")
    void clubMonthChangeAfterStartRejected() {
        Map<String, Object> body = bodyWith("studyKind", "CLUB", "시작한 클럽");
        body.put("startAt", "2026-12-31T15:00:00Z");
        Long studyId = createdStudyId(body);
        // 이미 시작한 기수로 만든다
        jdbcTemplate.update(
                "UPDATE STUDY SET START_AT = ? WHERE ID = ?",
                Timestamp.from(Instant.now().minusSeconds(86400)),
                studyId);
        List<Long> before = clubMeetingIds(studyId);

        var response = patchStudy(studyId, Map.of("startAt", "2027-01-31T15:00:00Z"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).contains("startAt");
        assertThat(clubMeetingIds(studyId)).isEqualTo(before);
    }

    private ResponseEntity<String> patchStudy(Long studyId, Map<String, Object> body) {
        return rest.exchange(
                "/api/admin/studies/{studyId}",
                HttpMethod.PATCH,
                authenticated(ADMIN_ID, body),
                String.class,
                studyId);
    }

    private List<Instant> clubMeetingTimes(Long studyId) {
        return jdbcTemplate
                .queryForList(
                        "SELECT m.SCHEDULED_AT FROM STUDY_MEETING m JOIN STUDY_GROUP g ON g.ID ="
                                + " m.STUDY_GROUP_ID WHERE g.STUDY_ID = ? ORDER BY m.SCHEDULED_AT",
                        Timestamp.class,
                        studyId)
                .stream()
                .map(Timestamp::toInstant)
                .toList();
    }

    private List<Long> clubMeetingIds(Long studyId) {
        return jdbcTemplate.queryForList(
                "SELECT m.ID FROM STUDY_MEETING m JOIN STUDY_GROUP g ON g.ID = m.STUDY_GROUP_ID"
                        + " WHERE g.STUDY_ID = ? ORDER BY m.SCHEDULED_AT",
                Long.class,
                studyId);
    }

    @Test
    @DisplayName("실패 - 스터디 프로그램에는 새 기수를 붙일 수 없다 (기수가 1개다)")
    void rejectsNewCohortOnStudyProgram() {
        StudyProgram program = saveProgram("한 번 하는 스터디", StudyKind.STUDY);

        var response = createForError(bodyWith("studyProgramId", program.getId(), "2기"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
        assertThat((String) response.getBody().get("errorMessage")).contains("studyProgramId");
    }

    @Test
    @DisplayName("실패 - 기존 프로그램에 종류를 함께 보내면 400 — 종류는 한 번 정하면 못 바꾼다")
    void rejectsKindWithExistingProgram() {
        StudyProgram program = saveProgram("클럽", StudyKind.CLUB);
        Map<String, Object> body = new HashMap<>(body("3기"));
        body.put("studyProgramId", program.getId());
        body.put("studyKind", "STUDY");

        var response = createForError(body);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat((String) response.getBody().get("errorMessage")).contains("studyKind");
    }

    @Test
    @DisplayName("실패 - 없는 프로그램이면 400")
    void rejectsMissingProgram() {
        var response = createForError(bodyWith("studyProgramId", 999_999L, "유령 기수"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat((String) response.getBody().get("errorMessage")).contains("studyProgramId");
    }

    // ── fixtures ─────────────────────────────────────────────────────────

    private StudyProgram saveProgram(String title, StudyKind kind) {
        return studyProgramRepository.save(
                StudyProgram.builder().title(title).studyKind(kind).build());
    }

    private StudyProgram programOf(Long studyId) {
        Long programId = studyRepository.findById(studyId).orElseThrow().getProgramId();
        return studyProgramRepository.findById(programId).orElseThrow();
    }

    private Map<String, Object> body(String title) {
        return Map.of(
                "title",
                title,
                "recruitDeadline",
                java.time.Instant.now().plusSeconds(86_400).toString(),
                "oneLineSummary",
                "한 줄 소개",
                "category",
                "SOFTWARE");
    }

    private Map<String, Object> bodyWith(String key, Object value, String title) {
        Map<String, Object> body = new HashMap<>(body(title));
        body.put(key, value);
        if ("CLUB".equals(value)) {
            body.put("startAt", CLUB_START);
        }
        return body;
    }

    private Long createdStudyId(Map<String, Object> body) {
        var response =
                rest.postForEntity("/api/admin/studies", authenticated(ADMIN_ID, body), Void.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        String path = response.getHeaders().getLocation().getPath();
        return Long.parseLong(path.substring(path.lastIndexOf('/') + 1));
    }

    @SuppressWarnings("unchecked")
    private ResponseEntity<Map<String, Object>> createForError(Map<String, Object> body) {
        return (ResponseEntity<Map<String, Object>>)
                (ResponseEntity<?>)
                        rest.postForEntity(
                                "/api/admin/studies", authenticated(ADMIN_ID, body), Map.class);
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
                "INSERT INTO ACCOUNT (ID, EMAIL, NICKNAME, SYSTEM_ROLE, TIME_ZONE,"
                        + " ONBOARDING_COMPLETED_AT, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                id,
                email,
                "create_study_" + id,
                role.name(),
                "Asia/Seoul",
                now,
                now,
                now);
    }
}
