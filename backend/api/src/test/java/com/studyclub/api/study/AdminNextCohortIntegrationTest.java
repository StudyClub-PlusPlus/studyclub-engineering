package com.studyclub.api.study;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.api.auth.JwtService;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.application.StudyApplication;
import com.studyclub.domain.application.StudyApplicationRepository;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantJoined;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.ClubPeriod;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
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
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
@Import(AdminNextCohortIntegrationTest.RecordingConfig.class)
class AdminNextCohortIntegrationTest {

    @TestConfiguration
    static class RecordingConfig {
        @Bean
        JoinedRecorder joinedRecorder() {
            return new JoinedRecorder();
        }
    }

    static class JoinedRecorder {
        final List<StudyParticipantJoined> events = new CopyOnWriteArrayList<>();

        @EventListener
        void on(StudyParticipantJoined event) {
            events.add(event);
        }
    }

    private static final ZoneId KST = ZoneId.of("Asia/Seoul");
    private static final Long ADMIN_ID = 8610L;
    private static final Long MEMBER_ID = 8611L;
    private static final AtomicLong ACCOUNT_SEQ = new AtomicLong(986_100L);
    private static final String FORM =
            "{\"questions\":[{\"id\":\"q1\",\"label\":\"하는 일\",\"type\":\"TEXT\",\"required\":true,"
                    + "\"showInRoster\":true},"
                    + "{\"id\":\"q2\",\"label\":\"각오\",\"type\":\"TEXT\",\"required\":false}]}";

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwtService;
    @Autowired AccountRepository accountRepository;
    @Autowired StudyParticipantRepository participantRepository;
    @Autowired StudyApplicationRepository applicationRepository;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired JoinedRecorder joinedRecorder;

    @BeforeEach
    void setUp() {
        rest.getRestTemplate().setRequestFactory(new JdkClientHttpRequestFactory());
        insertAccountIfAbsent(ADMIN_ID, "admin-next-cohort@example.test", SystemRole.ADMIN);
        insertAccountIfAbsent(MEMBER_ID, "member-next-cohort@example.test", SystemRole.MEMBER);
    }

    @Test
    @DisplayName(
            "성공 - 다음 달 기수를 작성 중으로 만들고 ACTIVE · COMPLETED 참여자가 이어서 참여한다 → 201, 행마다 study_participant.joined")
    void create() {
        Long studyId = ongoingClubCohort("다음 달 성공");
        Long active = participant(studyId, ParticipantStatus.ACTIVE);
        Long completed = participant(studyId, ParticipantStatus.COMPLETED);
        participant(studyId, ParticipantStatus.WITHDRAWN);

        var response = post(studyId, Map.of("capacity", 20));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        Long nextId = ((Number) response.getBody().get("studyId")).longValue();
        assertThat(response.getBody()).containsEntry("carried", 2);
        assertThat(response.getHeaders().getLocation().getPath())
                .isEqualTo("/api/admin/studies/" + nextId);

        YearMonth next = YearMonth.now(KST).plusMonths(1);
        Map<String, Object> study =
                jdbcTemplate.queryForMap(
                        "SELECT s.STATUS, s.TITLE, s.COHORT_MONTH, s.START_AT, s.END_AT, s.PROGRAM_ID,"
                                + " s.ONE_LINE_SUMMARY, s.DRIVE_URL, s.OWNER_CAPTAIN_ID, p.TITLE AS PROGRAM_TITLE"
                                + " FROM STUDY s JOIN STUDY_PROGRAM p ON p.ID = s.PROGRAM_ID WHERE s.ID = ?",
                        nextId);
        assertThat(study.get("STATUS")).isEqualTo("DRAFT");
        assertThat(study.get("TITLE")).isEqualTo(study.get("PROGRAM_TITLE"));
        assertThat(study.get("PROGRAM_ID")).isEqualTo(programIdOf(studyId));
        assertThat(study.get("ONE_LINE_SUMMARY")).isEqualTo("소개");
        assertThat(study.get("DRIVE_URL")).isEqualTo("https://drive.example.test/club");
        assertThat(((Number) study.get("OWNER_CAPTAIN_ID")).longValue()).isEqualTo(ADMIN_ID);
        assertThat(cohortMonthOf(nextId)).isEqualTo(next.atDay(1));
        assertThat(instant(study.get("START_AT"))).isEqualTo(firstMoment(next)); // 이전 기수 종료 다음 날
        assertThat(instant(study.get("END_AT"))).isEqualTo(ClubPeriod.of(next).endAt());

        Map<String, Object> recruitment =
                jdbcTemplate.queryForMap(
                        "SELECT RECRUIT_DEADLINE_AT, RECRUITMENT_CAPACITY, START_AT"
                                + " FROM STUDY_RECRUITMENT WHERE STUDY_ID = ?",
                        nextId);
        assertThat(instant(recruitment.get("RECRUIT_DEADLINE_AT")))
                .isEqualTo(
                        YearMonth.now(KST)
                                .atEndOfMonth()
                                .atTime(LocalTime.of(23, 59, 59))
                                .atZone(KST)
                                .toInstant());
        assertThat(recruitment).containsEntry("RECRUITMENT_CAPACITY", 20);
        assertThat(recruitment.get("START_AT")).isNull();

        Long groupId = defaultGroupOf(nextId);
        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT COUNT(*) FROM STUDY_MEETING WHERE STUDY_GROUP_ID = ?",
                                Long.class,
                                groupId))
                .isEqualTo(
                        Duration.between(firstMoment(next), ClubPeriod.of(next).endAt()).toDays());
        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT COUNT(*) FROM STUDY_ATTENDANCE a JOIN STUDY_MEETING m"
                                        + " ON m.ID = a.STUDY_MEETING_ID WHERE m.STUDY_GROUP_ID = ?",
                                Long.class,
                                groupId))
                .isZero();

        List<Map<String, Object>> carried =
                jdbcTemplate.queryForList(
                        "SELECT STATUS, PARTICIPANT_ROLE, STUDY_GROUP_ID, CARRIED_FROM_ID"
                                + " FROM STUDY_PARTICIPANT WHERE STUDY_ID = ? ORDER BY CARRIED_FROM_ID",
                        nextId);
        assertThat(carried).hasSize(2);
        assertThat(carried)
                .allSatisfy(
                        row -> {
                            assertThat(row.get("STATUS")).isEqualTo("ACTIVE");
                            assertThat(row.get("PARTICIPANT_ROLE")).isEqualTo("MEMBER");
                            assertThat(((Number) row.get("STUDY_GROUP_ID")).longValue())
                                    .isEqualTo(groupId);
                        });
        assertThat(carried)
                .extracting(row -> ((Number) row.get("CARRIED_FROM_ID")).longValue())
                .containsExactly(active, completed);
        assertThat(joinedRecorder.events)
                .filteredOn(event -> nextId.equals(event.studyId()))
                .hasSize(2)
                .allSatisfy(
                        event ->
                                assertThat(event.participantRole())
                                        .isEqualTo(ParticipantRole.MEMBER));
    }

    @Test
    @DisplayName("성공 - 신청 폼(showInRoster 포함)을 복사하고, 이번 기수의 마지막 신청 답이 다음 기수 출석부 rosterAnswers 에 보인다")
    void create_copiesFormAndAnswers() {
        Long studyId = ongoingClubCohort("다음 달 신청 답");
        Long withAnswer = ACCOUNT_SEQ.getAndIncrement();
        participant(studyId, withAnswer, ParticipantStatus.ACTIVE);
        application(studyId, withAnswer, "{\"answers\":{\"q1\":\"예전 답\",\"q2\":\"x\"}}");
        secondRecruitment(studyId);
        application(studyId, withAnswer, "{\"answers\":{\"q1\":\"개발자\",\"q2\":\"매일\"}}");
        Long withoutAnswer = ACCOUNT_SEQ.getAndIncrement();
        participant(studyId, withoutAnswer, ParticipantStatus.ACTIVE);

        Long nextId = ((Number) post(studyId, Map.of()).getBody().get("studyId")).longValue();

        String form =
                jdbcTemplate.queryForObject(
                        "SELECT APPLICATION_FORM FROM STUDY WHERE ID = ?", String.class, nextId);
        assertThat(form).contains("\"showInRoster\":true").contains("\"q2\"");
        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT COUNT(*) FROM STUDY_APPLICATION a JOIN STUDY_RECRUITMENT r"
                                        + " ON r.ID = a.RECRUITMENT_ID WHERE r.STUDY_ID = ?",
                                Long.class,
                                nextId))
                .isEqualTo(1L);

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rows =
                (List<Map<String, Object>>)
                        get("/api/admin/studies/"
                                        + nextId
                                        + "/attendances?studyGroupId="
                                        + defaultGroupOf(nextId))
                                .getBody()
                                .get("participants");
        Map<Long, Object> answers = new HashMap<>();
        rows.forEach(
                row -> {
                    Long participantId = ((Number) row.get("participantId")).longValue();
                    answers.put(accountOf(participantId), row.get("rosterAnswers"));
                });
        assertThat(answers.get(withAnswer)).isEqualTo(List.of("개발자"));
        assertThat(answers.get(withoutAnswer)).isEqualTo(java.util.Arrays.asList((Object) null));
    }

    @Test
    @DisplayName("성공 - 신청서 없이 이어서 참여한 크루의 내 신청 여부는 applied=true — 신청하기를 누르면 409 뿐이다")
    void carriedCrewIsAppliedWithoutApplication() {
        Long studyId = ongoingClubCohort("다음 달 내 신청 여부");
        participant(studyId, MEMBER_ID, ParticipantStatus.ACTIVE);
        Long nextId = ((Number) post(studyId, Map.of()).getBody().get("studyId")).longValue();

        var response =
                rest.exchange(
                        "/api/studies/" + nextId + "/applications/me",
                        HttpMethod.GET,
                        authenticated(MEMBER_ID, null),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody())
                .containsEntry("applied", true)
                .containsEntry("applicationId", null)
                .containsEntry("submittedAt", null)
                .containsEntry("withdrawn", false);
    }

    @Test
    @DisplayName("백오피스 상세 - 진행 중인 클럽 기수는 canCreateNextCohort=true, 만든 뒤 false. 사이트 상세는 늘 false")
    void detail_canCreateNextCohort() {
        Long studyId = ongoingClubCohort("다음 달 상세");

        assertThat(get("/api/admin/studies/" + studyId).getBody())
                .containsEntry("canCreateNextCohort", true);
        assertThat(rest.getForEntity("/api/studies/" + studyId, Map.class).getBody())
                .containsEntry("canCreateNextCohort", false);

        assertThat(post(studyId, Map.of()).getStatusCode()).isEqualTo(HttpStatus.CREATED);

        assertThat(get("/api/admin/studies/" + studyId).getBody())
                .containsEntry("canCreateNextCohort", false);
    }

    @Test
    @DisplayName("실패 - 다음 달 기수가 이미 있으면 409, 새 기수를 더 만들지 않는다")
    void create_twice() {
        Long studyId = ongoingClubCohort("다음 달 두 번");
        assertThat(post(studyId, Map.of()).getStatusCode()).isEqualTo(HttpStatus.CREATED);

        var second = post(studyId, Map.of());

        assertThat(second.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT COUNT(*) FROM STUDY WHERE PROGRAM_ID = ?",
                                Long.class,
                                programIdOf(studyId)))
                .isEqualTo(2L);
    }

    @Test
    @DisplayName("실패 - 클럽 기수가 아니면 400 · 정원이 이어서 참여할 사람 수보다 적거나 0 이면 400")
    void create_invalidInput() {
        Long notClub = ongoingClubCohort("다음 달 스터디");
        jdbcTemplate.update(
                "UPDATE STUDY_PROGRAM SET STUDY_KIND = 'STUDY' WHERE ID = ?", programIdOf(notClub));
        assertThat(post(notClub, Map.of()).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        Long studyId = ongoingClubCohort("다음 달 정원");
        participant(studyId, ParticipantStatus.ACTIVE);
        participant(studyId, ParticipantStatus.COMPLETED);
        var small = post(studyId, Map.of("capacity", 1));
        assertThat(small.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat((String) small.getBody().get("errorMessage")).contains("capacity");
        assertThat(post(studyId, Map.of("capacity", 0)).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(cohortCount(studyId)).isEqualTo(1L);
    }

    @Test
    @DisplayName("실패 - 토큰 없음 401 · 캡틴 아님 403 · 없는 기수 404")
    void create_authAndNotFound() {
        Long studyId = ongoingClubCohort("다음 달 권한");
        String url = "/api/admin/studies/" + studyId + "/next-cohort";
        HttpHeaders json = new HttpHeaders();
        json.setContentType(MediaType.APPLICATION_JSON);

        assertThat(
                        rest.exchange(
                                        url,
                                        HttpMethod.POST,
                                        new HttpEntity<>(Map.of(), json),
                                        Map.class)
                                .getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(
                        rest.exchange(
                                        url,
                                        HttpMethod.POST,
                                        authenticated(MEMBER_ID, Map.of()),
                                        Map.class)
                                .getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(post(999_999_999L, Map.of()).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(cohortCount(studyId)).isEqualTo(1L);
    }

    @Test
    @DisplayName("클럽 등록 - COHORT_MONTH 를 시작일의 달로 채운다")
    void register_setsCohortMonth() {
        YearMonth month = futureMonth();

        Long studyId = clubStartingAt("등록 달", month.atDay(10));

        assertThat(cohortMonthOf(studyId)).isEqualTo(month.atDay(1));
    }

    @Test
    @DisplayName("백오피스 목록 - 기수의 달이 빈 옛 클럽은 시작일의 달을 준다")
    void list_oldClubCohortMonthFallsBackToStart() {
        YearMonth month = futureMonth();
        Long studyId = clubStartingAt("달 없는 옛 기수", month.atDay(10));
        jdbcTemplate.update("UPDATE STUDY SET COHORT_MONTH = NULL WHERE ID = ?", studyId);

        var response = get("/api/admin/studies?studyId=" + studyId);

        List<?> items = (List<?>) response.getBody().get("items");
        assertThat(((Map<?, ?>) items.get(0)).get("cohortMonth")).isEqualTo(month.toString());
    }

    @Test
    @DisplayName("클럽 시작일 수정 - 시작 전 기수를 다른 달로 옮기면 COHORT_MONTH 도 그 달로 바뀐다")
    void moveStart_updatesCohortMonth() {
        YearMonth from = futureMonth();
        YearMonth to = from.plusMonths(1);
        Long studyId = clubStartingAt("옮길 달", from.atDay(10));

        var response =
                patchStudy(
                        studyId,
                        Map.of(
                                "startAt",
                                to.atDay(5).toString(),
                                "endAt",
                                to.atEndOfMonth().toString()));

        assertThat(response.getStatusCode().is2xxSuccessful()).isTrue();
        assertThat(cohortMonthOf(studyId)).isEqualTo(to.atDay(1));
        assertThat(meetingCountOf(studyId)).isEqualTo((long) to.lengthOfMonth() - 4); // 5일~말일
    }

    @Test
    @DisplayName("클럽 시작일 수정 - 같은 클럽에 그 달 기수가 있으면 409 · 달과 회차는 그대로")
    void moveStart_toTakenMonth() {
        YearMonth taken = futureMonth();
        YearMonth own = taken.plusMonths(1);
        Long first = clubStartingAt("옮길 수 없는 달", taken.atDay(10));
        Long second = clubStartingAt("옮길 수 없는 달 둘", own.atDay(10));
        jdbcTemplate.update(
                "UPDATE STUDY SET PROGRAM_ID = ? WHERE ID = ?", programIdOf(first), second);

        var response = patchStudy(second, Map.of("startAt", taken.atDay(20).toString()));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(cohortMonthOf(second)).isEqualTo(own.atDay(1));
        assertThat(meetingCountOf(second)).isEqualTo((long) own.lengthOfMonth() - 9); // 10일~말일
    }

    @Test
    @DisplayName("성공 - 종료일을 당겨 다음 시작일이 같은 달이면 다음 달 기수로 만든다")
    void create_afterShortenedCohort() {
        Long studyId = ongoingClubCohort("당긴 종료일");
        YearMonth month = futureMonth();
        moveCohort(studyId, month, month.atDay(1), month.atDay(21));

        var response = post(studyId, Map.of());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        Long nextId = ((Number) response.getBody().get("studyId")).longValue();
        assertThat(cohortMonthOf(nextId)).isEqualTo(month.plusMonths(1).atDay(1));
        assertThat(get("/api/admin/studies/" + nextId).getBody())
                .containsEntry("cohortMonth", month.plusMonths(1).toString());
    }

    @Test
    @DisplayName("클럽 시작일 수정 - 시작한 기수도 시작일을 기수 달 안으로 옮기는 것은 달이 그대로다")
    void moveStart_intoOwnCohortMonth() {
        Long studyId = ongoingClubCohort("당겨 시작한 기수");
        YearMonth month = YearMonth.now(KST);
        moveCohort(studyId, month, month.minusMonths(1).atDay(25), month.plusMonths(1).atDay(1));

        var response = patchStudy(studyId, Map.of("startAt", month.atDay(1).toString()));

        assertThat(response.getStatusCode().is2xxSuccessful()).isTrue();
        assertThat(cohortMonthOf(studyId)).isEqualTo(month.atDay(1));
    }

    private void moveCohort(Long studyId, YearMonth month, LocalDate start, LocalDate end) {
        jdbcTemplate.update(
                "UPDATE STUDY SET START_AT = ?, END_AT = ?, COHORT_MONTH = ? WHERE ID = ?",
                Timestamp.from(start.atStartOfDay(KST).toInstant()),
                Timestamp.from(end.atStartOfDay(KST).toInstant()),
                java.sql.Date.valueOf(month.atDay(1)),
                studyId);
    }

    @Test
    @DisplayName("성공 - 클럽의 이월한 신청 답에는 참여 가능 요일 · 일정 확인이 없고 다른 답은 그대로, 이전 기수 행은 바꾸지 않는다")
    void create_dropsClubDaysFromCarriedAnswer() {
        Long studyId = ongoingClubCohort("다음 달 요일 이월");
        Long accountId = ACCOUNT_SEQ.getAndIncrement();
        participant(studyId, accountId, ParticipantStatus.ACTIVE);
        application(
                studyId,
                accountId,
                "{\"discordNickname\":\"n\",\"availableDays\":[\"mon\",\"wed\"],"
                        + "\"scheduleAgreed\":true,\"answers\":{\"q1\":\"a\"}}");

        Long nextId = ((Number) post(studyId, Map.of()).getBody().get("studyId")).longValue();

        assertThat(formAnswerOf(nextId))
                .contains("\"availableDays\":[]", "\"discordNickname\":\"n\"", "\"q1\":\"a\"")
                .doesNotContain("mon", "scheduleAgreed");
        assertThat(formAnswerOf(studyId)).contains("mon", "scheduleAgreed");
    }

    private String formAnswerOf(Long studyId) {
        return jdbcTemplate
                .queryForObject(
                        "SELECT CAST(a.FORM_ANSWER AS VARCHAR) FROM STUDY_APPLICATION a JOIN"
                                + " STUDY_RECRUITMENT r ON r.ID = a.RECRUITMENT_ID WHERE r.STUDY_ID = ?",
                        String.class,
                        studyId)
                .replace("\\", "");
    }

    private Long ongoingClubCohort(String title) {
        Long studyId =
                createClub(
                        Map.of(
                                "title",
                                title,
                                "oneLineSummary",
                                "소개",
                                "category",
                                "DATA",
                                "programTitle",
                                title,
                                "studyKind",
                                "CLUB",
                                "startAt",
                                YearMonth.now(KST).atDay(1).toString(),
                                "endAt",
                                LocalDate.now(KST).plusMonths(1).toString(),
                                "driveUrl",
                                "https://drive.example.test/club"));
        jdbcTemplate.update(
                "UPDATE STUDY SET APPLICATION_FORM = CAST(? AS JSON) WHERE ID = ?", FORM, studyId);
        var publish =
                rest.exchange(
                        "/api/admin/studies/" + studyId + "/publish",
                        HttpMethod.POST,
                        authenticated(ADMIN_ID, null),
                        Void.class);
        assertThat(publish.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        YearMonth month = YearMonth.now(KST);
        jdbcTemplate.update(
                "UPDATE STUDY SET START_AT = ?, END_AT = ?, COHORT_MONTH = ? WHERE ID = ?",
                Timestamp.from(firstMoment(month)),
                Timestamp.from(firstMoment(month.plusMonths(1))),
                java.sql.Date.valueOf(month.atDay(1)),
                studyId);
        return studyId;
    }

    private static YearMonth futureMonth() {
        return YearMonth.now(KST).plusYears(1);
    }

    private Long clubStartingAt(String title, LocalDate startDate) {
        return createClub(
                Map.of(
                        "title",
                        title,
                        "oneLineSummary",
                        "소개",
                        "category",
                        "DATA",
                        "programTitle",
                        title,
                        "studyKind",
                        "CLUB",
                        "startAt",
                        startDate.toString(),
                        "endAt",
                        YearMonth.from(startDate).atEndOfMonth().toString()));
    }

    @SuppressWarnings("rawtypes")
    private ResponseEntity<Map> patchStudy(Long studyId, Map<String, Object> body) {
        return rest.exchange(
                "/api/admin/studies/" + studyId + "?displayTimeZone=Asia/Seoul",
                HttpMethod.PATCH,
                authenticated(ADMIN_ID, body),
                Map.class);
    }

    private long meetingCountOf(Long studyId) {
        return jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM STUDY_MEETING WHERE STUDY_GROUP_ID = ?",
                Long.class,
                defaultGroupOf(studyId));
    }

    private Long createClub(Map<String, Object> given) {
        // 모집 마감일은 필수다 — 안 준 테스트는 내일로 채운다
        Map<String, Object> body = new java.util.HashMap<>(given);
        body.putIfAbsent("recruitDeadline", Instant.now().plusSeconds(86_400).toString());
        var response =
                rest.exchange(
                        "/api/admin/studies?displayTimeZone=Asia/Seoul",
                        HttpMethod.POST,
                        authenticated(ADMIN_ID, body),
                        Void.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        String path = response.getHeaders().getLocation().getPath();
        return Long.parseLong(path.substring(path.lastIndexOf('/') + 1));
    }

    private static Instant instant(Object column) {
        return column instanceof Timestamp timestamp
                ? timestamp.toInstant()
                : ((java.time.OffsetDateTime) column).toInstant();
    }

    private static Instant firstMoment(YearMonth month) {
        return month.atDay(1).atStartOfDay(KST).toInstant();
    }

    private Long participant(Long studyId, ParticipantStatus status) {
        return participant(studyId, ACCOUNT_SEQ.getAndIncrement(), status);
    }

    private Long participant(Long studyId, Long accountId, ParticipantStatus status) {
        return participantRepository
                .save(
                        StudyParticipant.builder()
                                .accountId(accountId)
                                .studyGroupId(defaultGroupOf(studyId))
                                .studyId(studyId)
                                .status(status)
                                .participantRole(ParticipantRole.MEMBER)
                                .joinedAt(Instant.now())
                                .build())
                .getId();
    }

    private void secondRecruitment(Long studyId) {
        Timestamp now = Timestamp.from(Instant.now());
        jdbcTemplate.update(
                "INSERT INTO STUDY_RECRUITMENT (STUDY_ID, TITLE, DESCRIPTION, RECRUIT_DEADLINE_AT,"
                        + " RECRUITMENT_TZ_MODE, CREATED_AT, UPDATED_AT) VALUES (?, '2차 모집', '', ?, 'unset', ?, ?)",
                studyId,
                now,
                now,
                now);
    }

    private void application(Long studyId, Long accountId, String formAnswer) {
        Long recruitmentId =
                jdbcTemplate.queryForObject(
                        "SELECT MAX(ID) FROM STUDY_RECRUITMENT WHERE STUDY_ID = ?",
                        Long.class,
                        studyId);
        applicationRepository.save(
                StudyApplication.builder()
                        .accountId(accountId)
                        .recruitmentId(recruitmentId)
                        .formAnswer(formAnswer)
                        .build());
    }

    private Long defaultGroupOf(Long studyId) {
        return jdbcTemplate.queryForObject(
                "SELECT MIN(ID) FROM STUDY_GROUP WHERE STUDY_ID = ?", Long.class, studyId);
    }

    private Long programIdOf(Long studyId) {
        return jdbcTemplate.queryForObject(
                "SELECT PROGRAM_ID FROM STUDY WHERE ID = ?", Long.class, studyId);
    }

    private Long accountOf(Long participantId) {
        return jdbcTemplate.queryForObject(
                "SELECT ACCOUNT_ID FROM STUDY_PARTICIPANT WHERE ID = ?", Long.class, participantId);
    }

    private LocalDate cohortMonthOf(Long studyId) {
        return jdbcTemplate.queryForObject(
                "SELECT COHORT_MONTH FROM STUDY WHERE ID = ?", LocalDate.class, studyId);
    }

    private long cohortCount(Long studyId) {
        return jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM STUDY WHERE PROGRAM_ID = ?",
                Long.class,
                programIdOf(studyId));
    }

    @SuppressWarnings("rawtypes")
    private ResponseEntity<Map> post(Long studyId, Map<String, Object> body) {
        return rest.exchange(
                "/api/admin/studies/" + studyId + "/next-cohort",
                HttpMethod.POST,
                authenticated(ADMIN_ID, body),
                Map.class);
    }

    @SuppressWarnings("rawtypes")
    private ResponseEntity<Map> get(String url) {
        return rest.exchange(url, HttpMethod.GET, authenticated(ADMIN_ID, null), Map.class);
    }

    private HttpEntity<Map<String, Object>> authenticated(
            Long accountId, Map<String, Object> body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        String email = accountRepository.findById(accountId).orElseThrow().getEmail();
        headers.setBearerAuth(jwtService.issueAccess(String.valueOf(accountId), email));
        return new HttpEntity<>(body, headers);
    }

    private void insertAccountIfAbsent(Long id, String email, SystemRole role) {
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
                "next_cohort_" + id,
                role.name(),
                "Asia/Seoul",
                now,
                now,
                now);
    }
}
