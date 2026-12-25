package com.studyclub.api.participant;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.api.auth.JwtService;
import com.studyclub.domain.account.AccountRepository;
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
import com.studyclub.domain.study.StudyMeeting;
import com.studyclub.domain.study.StudyMeetingRepository;
import com.studyclub.domain.study.StudyProgram;
import com.studyclub.domain.study.StudyProgramRepository;
import com.studyclub.domain.study.StudyRecruitment;
import com.studyclub.domain.study.StudyRecruitmentRepository;
import com.studyclub.domain.study.StudyRepository;
import com.studyclub.domain.study.StudyStatus;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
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

/**
 * 완료한 사람이 끝난 스터디를 계속 본다 (specs/study-participant/spec.md 「완료」 읽기 경로). 픽스처는 ACTIVE 로 넣고 완료 전환 서비스로
 * 바꾼다.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
class CompletedParticipantReadPathIntegrationTest {

    private static final Long CAPTAIN_ID = 19351L;
    private static final Long NAVIGATOR_ID = 19352L;
    private static final Long CREW_ID = 19353L;
    private static final Long WITHDRAWN_ID = 19354L;
    private static final Long RUNNING_CREW_ID = 19355L;
    private static final String KEYWORD = "완료읽기경로";

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwt;
    @Autowired AccountRepository accountRepository;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired StudyParticipantCompletionService completionService;

    @Autowired StudyProgramRepository studyProgramRepo;
    @Autowired StudyRepository studyRepo;
    @Autowired StudyRecruitmentRepository recruitmentRepo;
    @Autowired StudyGroupRepository studyGroupRepo;
    @Autowired StudyMeetingRepository studyMeetingRepo;
    @Autowired StudyParticipantRepository studyParticipantRepo;

    private final List<Long> studyIds = new ArrayList<>();
    private Long programId;
    private Study ended;
    private StudyGroup group;
    private StudyMeeting meeting;
    private StudyParticipant navigator;
    private StudyParticipant crew;
    private StudyParticipant withdrawn;

    @BeforeEach
    void setUp() {
        insertAccountIfAbsent(CAPTAIN_ID, "완료캡틴", "captain@completed-read.com", SystemRole.ADMIN);
        insertAccountIfAbsent(NAVIGATOR_ID, "완료네비", "nav@completed-read.com", SystemRole.MEMBER);
        insertAccountIfAbsent(CREW_ID, "완료크루", "crew@completed-read.com", SystemRole.MEMBER);
        insertAccountIfAbsent(
                WITHDRAWN_ID, "중단크루", "withdrawn@completed-read.com", SystemRole.MEMBER);
        insertAccountIfAbsent(
                RUNNING_CREW_ID, "진행크루", "running@completed-read.com", SystemRole.MEMBER);

        programId =
                studyProgramRepo
                        .save(
                                StudyProgram.builder()
                                        .title("완료 읽기 경로 프로그램")
                                        .studyKind(StudyKind.STUDY)
                                        .build())
                        .getId();
        Instant now = Instant.now();
        ended = saveStudy(KEYWORD + " 끝난 스터디", now.minus(1, ChronoUnit.DAYS));
        group =
                studyGroupRepo.save(
                        new StudyGroup(
                                ended.getId(),
                                "A반",
                                now.minus(60, ChronoUnit.DAYS),
                                "Asia/Seoul",
                                10));
        navigator = saveParticipant(NAVIGATOR_ID, group, ParticipantRole.LEADER);
        crew = saveParticipant(CREW_ID, group, ParticipantRole.MEMBER);
        withdrawn = saveParticipant(WITHDRAWN_ID, group, ParticipantRole.MEMBER);
        withdrawn.markWithdrawn(now.minus(20, ChronoUnit.DAYS));
        studyParticipantRepo.save(withdrawn);

        meeting = new StudyMeeting(group.getId(), now.minus(7, ChronoUnit.DAYS), null, null);
        meeting.assignPresenters(crew.getId(), null);
        meeting = studyMeetingRepo.save(meeting);

        assertThat(completionService.complete(ended.getId(), now)).isEqualTo(2);
    }

    @AfterEach
    void cleanUp() {
        for (Long studyId : studyIds) {
            jdbcTemplate.update("DELETE FROM STUDY_ATTENDANCE WHERE STUDY_ID = ?", studyId);
            jdbcTemplate.update(
                    "DELETE FROM STUDY_MEETING WHERE STUDY_GROUP_ID IN"
                            + " (SELECT ID FROM STUDY_GROUP WHERE STUDY_ID = ?)",
                    studyId);
            jdbcTemplate.update("DELETE FROM STUDY_PARTICIPANT WHERE STUDY_ID = ?", studyId);
            jdbcTemplate.update("DELETE FROM STUDY_GROUP WHERE STUDY_ID = ?", studyId);
            jdbcTemplate.update("DELETE FROM STUDY_RECRUITMENT WHERE STUDY_ID = ?", studyId);
            jdbcTemplate.update("DELETE FROM STUDY WHERE ID = ?", studyId);
        }
        studyIds.clear();
        jdbcTemplate.update("DELETE FROM STUDY_PROGRAM WHERE ID = ?", programId);
    }

    @Test
    @DisplayName("완료한 크루가 내 반의 「스터디 일정」을 본다 — 내 명부 행 · 네비게이터 이름 · 발표자가 그대로 보인다")
    void completedCrewSeesSchedule() {
        ResponseEntity<Map> response =
                get("/api/studies/{studyId}/meetings", CREW_ID, ended.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map<?, ?> body = response.getBody();
        Map<?, ?> me = (Map<?, ?>) body.get("me");
        assertThat(((Number) me.get("participantId")).longValue()).isEqualTo(crew.getId());
        assertThat(me.get("canEdit")).isEqualTo(false);
        assertThat(((Map<?, ?>) body.get("studyGroup")).get("navigatorName")).isEqualTo("완료네비");
        Map<?, ?> presenter =
                (Map<?, ?>) ((Map<?, ?>) ((List<?>) body.get("meetings")).get(0)).get("presenter1");
        assertThat(presenter.get("active")).isEqualTo(true);
    }

    @Test
    @DisplayName("완료한 네비게이터는 끝난 스터디에서도 편집 권한(canEdit)이 남는다 — 출석 · 규칙은 고치고, 회차는 끝난 스터디라 막힌다")
    void completedNavigatorCanStillEdit() {
        ResponseEntity<Map> response =
                get(
                        "/api/studies/{studyId}/meetings?studyGroupId={groupId}",
                        NAVIGATOR_ID,
                        ended.getId(),
                        group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(((Map<?, ?>) response.getBody().get("me")).get("canEdit")).isEqualTo(true);
        // 발표자 후보는 진행 중 명부(ROSTER_STATUSES)라 완료자가 들지 않는다
        assertThat((List<?>) response.getBody().get("participants")).isEmpty();
    }

    @Test
    @DisplayName("완료한 크루의 발표 신청은 끝난 스터디라 409 — 진행 중 명부 검사(403)보다 먼저 알린다")
    void completedCrewCannotSignUpPresenter() {
        ResponseEntity<Map> response =
                rest.exchange(
                        "/api/studies/{studyId}/meetings/{meetingId}/presenters/2/me",
                        HttpMethod.PUT,
                        new HttpEntity<>(headers(CREW_ID)),
                        Map.class,
                        ended.getId(),
                        meeting.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorCode", "STUDY_ENDED");
    }

    @Test
    @DisplayName("완료한 네비게이터도 끝난 스터디에서는 참여 중단을 못 한다 — 409, 명부 그대로")
    void completedNavigatorCannotWithdraw() {
        Map<String, Object> body =
                Map.of(
                        "studyGroupId",
                        group.getId(),
                        "updates",
                        List.of(),
                        "withdrawals",
                        List.of(crew.getId()));

        ResponseEntity<Map> response =
                rest.exchange(
                        "/api/me/studies/{studyId}/attendances",
                        HttpMethod.POST,
                        new HttpEntity<>(body, headers(NAVIGATOR_ID)),
                        Map.class,
                        ended.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(studyParticipantRepo.findById(crew.getId()).orElseThrow().getStatus())
                .isEqualTo(ParticipantStatus.COMPLETED);
    }

    @Test
    @DisplayName("참여를 중단한 사람은 끝난 스터디의 일정도 여전히 403")
    void withdrawnStillForbidden() {
        ResponseEntity<Map> response =
                get(
                        "/api/studies/{studyId}/meetings?studyGroupId={groupId}",
                        WITHDRAWN_ID,
                        ended.getId(),
                        group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    @DisplayName("완료한 크루가 출석부를 본다 — 기본 명단에 완료자가 있고 참여 중단은 빠진다")
    void completedCrewSeesAttendance() {
        ResponseEntity<Map> response =
                get(
                        "/api/me/studies/{studyId}/attendances?studyGroupId={groupId}",
                        CREW_ID,
                        ended.getId(),
                        group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        List<?> participants = (List<?>) response.getBody().get("participants");
        assertThat(participants)
                .extracting(p -> ((Number) ((Map<?, ?>) p).get("participantId")).longValue())
                .containsExactlyInAnyOrder(navigator.getId(), crew.getId());
        assertThat(participants)
                .extracting(p -> (Object) ((Map<?, ?>) p).get("participantStatus"))
                .containsOnly("COMPLETED");
    }

    @Test
    @DisplayName("완료한 네비게이터가 끝난 스터디의 출석을 고친다")
    void completedNavigatorEditsAttendance() {
        Map<String, Object> body =
                Map.of(
                        "studyGroupId",
                        group.getId(),
                        "updates",
                        List.of(
                                Map.of(
                                        "meetingId",
                                        meeting.getId(),
                                        "participantId",
                                        crew.getId(),
                                        "status",
                                        "PRESENT")));

        ResponseEntity<Map> response =
                rest.exchange(
                        "/api/me/studies/{studyId}/attendances",
                        HttpMethod.POST,
                        new HttpEntity<>(body, headers(NAVIGATOR_ID)),
                        Map.class,
                        ended.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
    }

    @Test
    @DisplayName("완료한 크루의 회고 상태 — 반을 주지 않아도 내 반을 찾는다")
    void completedCrewSeesRetroStatus() {
        ResponseEntity<Map> response =
                get("/api/me/studies/{studyId}/retros/status", CREW_ID, ended.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    @DisplayName("백오피스 참여 명단 — 완료자가 기본 명단에 보이고 인원으로 센다, includeLeft 면 참여 중단도")
    void backofficeTableShowsCompleted() {
        ResponseEntity<Map> response =
                get("/api/admin/studies/{studyId}/participants", CAPTAIN_ID, ended.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody().get("participantCount")).isEqualTo(2);
        assertThat((List<?>) response.getBody().get("participants"))
                .extracting(p -> (Object) ((Map<?, ?>) p).get("status"))
                .containsExactlyInAnyOrder("COMPLETED", "COMPLETED");

        ResponseEntity<Map> withLeft =
                get(
                        "/api/admin/studies/{studyId}/participants?includeLeft=true",
                        CAPTAIN_ID,
                        ended.getId());
        assertThat(withLeft.getBody().get("participantCount")).isEqualTo(2);
        assertThat((List<?>) withLeft.getBody().get("participants")).hasSize(3);
    }

    @Test
    @DisplayName("목록 인원 — 끝난 스터디는 완료자를 세고, 백오피스 「인원」 정렬에서도 0명으로 밀리지 않는다")
    void listCountsCompleted() {
        Study running = saveStudy(KEYWORD + " 진행 스터디", null);
        StudyGroup runningGroup =
                studyGroupRepo.save(
                        new StudyGroup(running.getId(), "A반", Instant.now(), "Asia/Seoul", 10));
        saveParticipant(RUNNING_CREW_ID, runningGroup, ParticipantRole.MEMBER);

        ResponseEntity<Map> site = get("/api/studies?keyword={keyword}", null, KEYWORD);
        assertThat(site.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(applicantsById(site.getBody()))
                .containsEntry(ended.getId(), 2L)
                .containsEntry(running.getId(), 1L);

        ResponseEntity<Map> admin =
                get(
                        "/api/admin/studies?keyword={keyword}&sort=APPLICANTS_DESC",
                        CAPTAIN_ID,
                        KEYWORD);
        assertThat(admin.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(applicantsById(admin.getBody()))
                .containsEntry(ended.getId(), 2L)
                .containsEntry(running.getId(), 1L);
        assertThat(studyIdsOf(admin.getBody())).containsExactly(ended.getId(), running.getId());
    }

    @Test
    @DisplayName("모집 판정은 ACTIVE 만 센다 — 완료 행은 보이는 인원에만 들어간다")
    void recruitJudgementCountsActiveOnly() {
        // 완료 행은 끝난 스터디에만 생기므로, 정원 판정과 보이는 인원의 기준을 가르려고 진행 중 스터디에 직접 넣는다
        Study recruiting = saveStudy(KEYWORD + " 모집 스터디", null);
        recruitmentRepo.save(
                StudyRecruitment.builder()
                        .studyId(recruiting.getId())
                        .title("모집")
                        .description("모집 설명")
                        .startAt(Instant.now().minus(7, ChronoUnit.DAYS))
                        .recruitmentCapacity(1)
                        .build());
        jdbcTemplate.update(
                "UPDATE STUDY SET START_AT = ? WHERE ID = ?",
                Timestamp.from(Instant.now().plus(30, ChronoUnit.DAYS)),
                recruiting.getId());
        StudyGroup recruitingGroup =
                studyGroupRepo.save(
                        new StudyGroup(recruiting.getId(), "A반", null, "Asia/Seoul", 10));
        StudyParticipant done =
                saveParticipant(RUNNING_CREW_ID, recruitingGroup, ParticipantRole.MEMBER);
        jdbcTemplate.update(
                "UPDATE STUDY_PARTICIPANT SET STATUS = 'COMPLETED' WHERE ID = ?", done.getId());

        ResponseEntity<Map> site = get("/api/studies?keyword={keyword}", null, KEYWORD);
        Map<?, ?> item = itemOf(site.getBody(), recruiting.getId());
        assertThat(item.get("recruitStatus")).isEqualTo("RECRUITING");
        assertThat(item.get("canApply")).isEqualTo(true);
        assertThat(((Number) item.get("currentApplicants")).longValue()).isEqualTo(1L);

        ResponseEntity<Map> admin =
                get("/api/admin/studies?studyId={studyId}", CAPTAIN_ID, recruiting.getId());
        Map<?, ?> adminItem = itemOf(admin.getBody(), recruiting.getId());
        assertThat(adminItem.get("recruitStatus")).isEqualTo("RECRUITING");
        assertThat(((Number) adminItem.get("currentApplicants")).longValue()).isEqualTo(1L);
    }

    // ── helpers ──────────────────────────────────────────────────────────────

    private Study saveStudy(String title, Instant endAt) {
        Study study =
                studyRepo.save(
                        Study.builder()
                                .programId(programId)
                                .title(title)
                                .oneLineSummary("테스트용")
                                .category(StudyCategory.ALGORITHM)
                                .description("설명")
                                .status(StudyStatus.OPEN)
                                .startAt(Instant.now().minus(60, ChronoUnit.DAYS))
                                .endAt(endAt)
                                .createdBy(CAPTAIN_ID)
                                .ownerCaptainId(CAPTAIN_ID)
                                .build());
        studyIds.add(study.getId());
        return study;
    }

    private StudyParticipant saveParticipant(
            Long accountId, StudyGroup group, ParticipantRole role) {
        return studyParticipantRepo.save(
                StudyParticipant.builder()
                        .accountId(accountId)
                        .studyGroupId(group.getId())
                        .studyId(group.getStudyId())
                        .status(ParticipantStatus.ACTIVE)
                        .participantRole(role)
                        .joinedAt(Instant.now().minus(50, ChronoUnit.DAYS))
                        .build());
    }

    private static Map<Long, Long> applicantsById(Map<?, ?> body) {
        Map<Long, Long> result = new HashMap<>();
        for (Object item : (List<?>) body.get("items")) {
            Map<?, ?> map = (Map<?, ?>) item;
            result.put(
                    ((Number) map.get("studyId")).longValue(),
                    ((Number) map.get("currentApplicants")).longValue());
        }
        return result;
    }

    private static List<Long> studyIdsOf(Map<?, ?> body) {
        return ((List<?>) body.get("items"))
                .stream()
                        .map(item -> ((Number) ((Map<?, ?>) item).get("studyId")).longValue())
                        .toList();
    }

    private static Map<?, ?> itemOf(Map<?, ?> body, Long studyId) {
        return ((List<?>) body.get("items"))
                .stream()
                        .map(item -> (Map<?, ?>) item)
                        .filter(item -> ((Number) item.get("studyId")).longValue() == studyId)
                        .findFirst()
                        .orElseThrow(() -> new AssertionError("study not listed: " + studyId));
    }

    @SuppressWarnings("rawtypes")
    private ResponseEntity<Map> get(String url, Long accountId, Object... uriVariables) {
        HttpHeaders headers = accountId == null ? new HttpHeaders() : headers(accountId);
        return rest.exchange(
                url, HttpMethod.GET, new HttpEntity<>(headers), Map.class, uriVariables);
    }

    private HttpHeaders headers(Long accountId) {
        String email = accountRepository.findById(accountId).orElseThrow().getEmail();
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(jwt.issueAccess(String.valueOf(accountId), email));
        return headers;
    }

    private void insertAccountIfAbsent(Long id, String nickname, String email, SystemRole role) {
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
                nickname,
                role.name(),
                "Asia/Seoul",
                now,
                now,
                now);
    }
}
