package com.studyclub.api.study;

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
import com.studyclub.domain.study.StudyProgram;
import com.studyclub.domain.study.StudyProgramRepository;
import com.studyclub.domain.study.StudyRepository;
import com.studyclub.domain.study.StudyStatus;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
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
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;

/** 스터디 운영 종료 ({@code POST /api/admin/studies/{id}/close}) 와 상세의 운영 종료 판정. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
class AdminStudyCloseIntegrationTest {

    private static final Long ADMIN_ID = 19600L;
    private static final Long CREW_ID = 19601L;
    private static final long PARTICIPANT_BASE = 19610L;
    private static final long MISSING_STUDY_ID = 999_999_996L;

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwtService;
    @Autowired AccountRepository accountRepository;
    @Autowired StudyProgramRepository studyProgramRepository;
    @Autowired StudyRepository studyRepository;
    @Autowired StudyGroupRepository studyGroupRepository;
    @Autowired StudyParticipantRepository studyParticipantRepository;
    @Autowired JdbcTemplate jdbcTemplate;

    private final List<Long> studyIds = new ArrayList<>();
    private Long programId;
    private Instant now;
    private long nextParticipantAccountId;

    @BeforeEach
    void setUp() {
        rest.getRestTemplate().setRequestFactory(new JdkClientHttpRequestFactory());
        now = Instant.now();
        nextParticipantAccountId = PARTICIPANT_BASE;
        Timestamp ts = Timestamp.from(now);
        insertAccountIfAbsent(ADMIN_ID, "admin-close@example.test", SystemRole.ADMIN, ts);
        insertAccountIfAbsent(CREW_ID, "crew-close@example.test", SystemRole.MEMBER, ts);
        programId =
                studyProgramRepository
                        .save(
                                StudyProgram.builder()
                                        .title("운영 종료 테스트 클럽")
                                        .studyKind(StudyKind.CLUB)
                                        .build())
                        .getId();
    }

    @AfterEach
    void cleanUp() {
        for (Long studyId : studyIds) {
            jdbcTemplate.update("DELETE FROM STUDY_PARTICIPANT WHERE STUDY_ID = ?", studyId);
            jdbcTemplate.update("DELETE FROM STUDY_GROUP WHERE STUDY_ID = ?", studyId);
            jdbcTemplate.update("DELETE FROM STUDY WHERE ID = ?", studyId);
        }
        studyIds.clear();
        jdbcTemplate.update("DELETE FROM STUDY_PROGRAM WHERE ID = ?", programId);
    }

    @Test
    @DisplayName("성공 - 종료(ENDED)된 최신 기수는 204, CLOSED 로 저장되고 명부는 그대로")
    void close_endedLatestCohort() {
        Study study = saveStudy(StudyStatus.ENDED, now.minus(1, ChronoUnit.DAYS));
        StudyGroup group = saveGroup(study);
        StudyParticipant completed = saveParticipant(group, ParticipantStatus.COMPLETED);
        StudyParticipant withdrawn = saveParticipant(group, ParticipantStatus.WITHDRAWN);
        // 저장된 값과 비교한다 — Linux 의 Instant.now() 는 나노초라 DB 가 자른 값과 엔티티 값이 다르다
        Instant leftAtBefore = reload(withdrawn).getLeftAt();

        var response = close(study.getId(), ADMIN_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(reload(study).getStatus()).isEqualTo(StudyStatus.CLOSED);
        assertThat(reload(completed).getStatus()).isEqualTo(ParticipantStatus.COMPLETED);
        assertThat(reload(withdrawn).getStatus()).isEqualTo(ParticipantStatus.WITHDRAWN);
        assertThat(reload(withdrawn).getLeftAt()).isEqualTo(leftAtBefore);
    }

    @Test
    @DisplayName(
            "성공 - 종료일이 지나고 스케줄러가 돌기 전이거나 종료 뒤 남은 참여 중 행이 있으면, 닫기 전에 완료로 넘긴다 — CLOSED 는 완료 전환이 건너뛴다")
    void close_catchesUpCompletionFirst() {
        Study dueButOpen = saveStudy(StudyStatus.OPEN, now.minus(1, ChronoUnit.MINUTES));
        StudyParticipant active = saveParticipant(saveGroup(dueButOpen), ParticipantStatus.ACTIVE);

        assertThat(close(dueButOpen.getId(), ADMIN_ID).getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(reload(dueButOpen).getStatus()).isEqualTo(StudyStatus.CLOSED);
        assertThat(reload(active).getStatus()).isEqualTo(ParticipantStatus.COMPLETED);

        Study endedWithLeftover = saveStudy(StudyStatus.ENDED, now.minus(1, ChronoUnit.DAYS));
        StudyParticipant leftover =
                saveParticipant(saveGroup(endedWithLeftover), ParticipantStatus.ACTIVE);

        assertThat(close(endedWithLeftover.getId(), ADMIN_ID).getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(reload(endedWithLeftover).getStatus()).isEqualTo(StudyStatus.CLOSED);
        assertThat(reload(leftover).getStatus()).isEqualTo(ParticipantStatus.COMPLETED);
    }

    @Test
    @DisplayName("실패 - 종료되지 않은 스터디(작성 중 · 모집 · 종료일 전)는 409 STUDY_NOT_ENDED, 상태 그대로")
    void close_notEnded() {
        for (StudyStatus status : List.of(StudyStatus.DRAFT, StudyStatus.OPEN)) {
            Study study = saveStudy(status, now.plus(30, ChronoUnit.DAYS));

            var response = close(study.getId(), ADMIN_ID);

            assertThat(response.getStatusCode()).as(status.name()).isEqualTo(HttpStatus.CONFLICT);
            assertThat(response.getBody()).containsEntry("errorCode", "STUDY_NOT_ENDED");
            assertThat(reload(study).getStatus()).isEqualTo(status);
        }
    }

    @Test
    @DisplayName("실패 - 같은 프로그램에 더 최신 기수가 있으면(작성 중이어도) 409 STUDY_NOT_LATEST_COHORT, ENDED 그대로")
    void close_notLatestCohort() {
        Study previous = saveStudy(StudyStatus.ENDED, now.minus(1, ChronoUnit.DAYS));
        saveStudy(StudyStatus.DRAFT, null);

        var response = close(previous.getId(), ADMIN_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorCode", "STUDY_NOT_LATEST_COHORT");
        assertThat(reload(previous).getStatus()).isEqualTo(StudyStatus.ENDED);
    }

    @Test
    @DisplayName("실패 - 닫기를 거절하면 그 앞에서 돌린 완료 전환도 함께 되돌린다 — 종료 저장 · 명부 완료는 스케줄러 몫으로 남는다")
    void close_refusedRollsBackCompletion() {
        Study previous = saveStudy(StudyStatus.OPEN, now.minus(1, ChronoUnit.MINUTES));
        StudyParticipant active = saveParticipant(saveGroup(previous), ParticipantStatus.ACTIVE);
        saveStudy(StudyStatus.DRAFT, null);

        var response = close(previous.getId(), ADMIN_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorCode", "STUDY_NOT_LATEST_COHORT");
        assertThat(reload(previous).getStatus()).isEqualTo(StudyStatus.OPEN);
        assertThat(reload(active).getStatus()).isEqualTo(ParticipantStatus.ACTIVE);
    }

    @Test
    @DisplayName("실패 - 이미 운영 종료했으면(두 번 누름) 409 STUDY_ALREADY_CLOSED")
    void close_alreadyClosed() {
        Study study = saveStudy(StudyStatus.ENDED, now.minus(1, ChronoUnit.DAYS));
        assertThat(close(study.getId(), ADMIN_ID).getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);

        var response = close(study.getId(), ADMIN_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorCode", "STUDY_ALREADY_CLOSED");
    }

    @Test
    @DisplayName("실패 - 토큰 없음 401, 캡틴이 아닌 계정 403, 없는 스터디 404. 상태 그대로")
    void close_authAndNotFound() {
        Study study = saveStudy(StudyStatus.ENDED, now.minus(1, ChronoUnit.DAYS));

        var anonymous =
                rest.exchange(
                        "/api/admin/studies/" + study.getId() + "/close",
                        HttpMethod.POST,
                        HttpEntity.EMPTY,
                        Map.class);
        assertThat(anonymous.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);

        var crew = close(study.getId(), CREW_ID);
        assertThat(crew.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(crew.getBody()).containsEntry("errorCode", "FORBIDDEN");
        assertThat(reload(study).getStatus()).isEqualTo(StudyStatus.ENDED);

        var missing = close(MISSING_STUDY_ID, ADMIN_ID);
        assertThat(missing.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(missing.getBody()).containsEntry("errorCode", "NOT_FOUND");
    }

    @Test
    @DisplayName("상세 - canClose · closeBlockedReason 은 운영 종료와 같은 판정이다")
    void detail_closeJudgement() {
        Study previous = saveStudy(StudyStatus.ENDED, now.minus(40, ChronoUnit.DAYS));
        Study latest = saveStudy(StudyStatus.ENDED, now.minus(1, ChronoUnit.DAYS));

        assertThat(detail(latest.getId()))
                .containsEntry("canClose", true)
                .containsEntry("closeBlockedReason", null);
        assertThat(detail(previous.getId()))
                .containsEntry("canClose", false)
                .containsEntry("closeBlockedReason", "NOT_LATEST_COHORT");

        close(latest.getId(), ADMIN_ID);
        assertThat(detail(latest.getId()))
                .containsEntry("canClose", false)
                .containsEntry("closeBlockedReason", "ALREADY_CLOSED");

        Study ongoing = saveStudy(StudyStatus.OPEN, now.plus(30, ChronoUnit.DAYS));
        assertThat(detail(ongoing.getId()))
                .containsEntry("canClose", false)
                .containsEntry("closeBlockedReason", "NOT_ENDED");
    }

    @Test
    @DisplayName("사이트 상세 - 운영 종료 판정을 싣지 않는다(false · null) — 공개하지 않은 다음 기수가 있다는 것을 알리지 않는다")
    void siteDetail_omitsCloseJudgement() {
        Study previous = saveStudy(StudyStatus.ENDED, now.minus(1, ChronoUnit.DAYS));
        saveStudy(StudyStatus.DRAFT, null);

        @SuppressWarnings("rawtypes")
        ResponseEntity<Map> response =
                rest.getForEntity("/api/studies/" + previous.getId(), Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody())
                .containsEntry("canClose", false)
                .containsEntry("closeBlockedReason", null);
    }

    // ── helpers ──────────────────────────────────────────────────────────────

    @SuppressWarnings("rawtypes")
    private ResponseEntity<Map> close(Long studyId, Long accountId) {
        return rest.exchange(
                "/api/admin/studies/" + studyId + "/close",
                HttpMethod.POST,
                authenticated(accountId),
                Map.class);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> detail(Long studyId) {
        ResponseEntity<Map> response =
                rest.exchange(
                        "/api/admin/studies/" + studyId,
                        HttpMethod.GET,
                        authenticated(ADMIN_ID),
                        Map.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        return response.getBody();
    }

    private HttpEntity<Void> authenticated(Long accountId) {
        HttpHeaders headers = new HttpHeaders();
        String email = accountRepository.findById(accountId).orElseThrow().getEmail();
        headers.setBearerAuth(jwtService.issueAccess(String.valueOf(accountId), email));
        return new HttpEntity<>(headers);
    }

    private Study saveStudy(StudyStatus status, Instant endAt) {
        Study study =
                studyRepository.save(
                        Study.builder()
                                .programId(programId)
                                .title("운영 종료 테스트 기수")
                                .oneLineSummary("테스트용")
                                .category(StudyCategory.ALGORITHM)
                                .status(status)
                                .startAt(now.minus(60, ChronoUnit.DAYS))
                                .endAt(endAt)
                                .build());
        studyIds.add(study.getId());
        return study;
    }

    private StudyGroup saveGroup(Study study) {
        return studyGroupRepository.save(
                new StudyGroup(study.getId(), "A반", study.getStartAt(), "Asia/Seoul", 10));
    }

    private StudyParticipant saveParticipant(StudyGroup group, ParticipantStatus status) {
        boolean left = status == ParticipantStatus.WITHDRAWN;
        return studyParticipantRepository.save(
                StudyParticipant.builder()
                        .accountId(nextParticipantAccountId++)
                        .studyGroupId(group.getId())
                        .studyId(group.getStudyId())
                        .status(status)
                        .participantRole(ParticipantRole.MEMBER)
                        .joinedAt(now.minus(50, ChronoUnit.DAYS))
                        .leftAt(left ? now.minus(10, ChronoUnit.DAYS) : null)
                        .build());
    }

    private Study reload(Study study) {
        return studyRepository.findById(study.getId()).orElseThrow();
    }

    private StudyParticipant reload(StudyParticipant participant) {
        return studyParticipantRepository.findById(participant.getId()).orElseThrow();
    }

    private void insertAccountIfAbsent(Long id, String email, SystemRole role, Timestamp ts) {
        if (accountRepository.findById(id).isPresent()) {
            return;
        }
        jdbcTemplate.update(
                "INSERT INTO ACCOUNT (REAL_NAME, JOB_TITLE, COUNTRY_CODE, CITY, ID, EMAIL, NICKNAME, SYSTEM_ROLE, TIME_ZONE,"
                        + " ONBOARDING_COMPLETED_AT, CREATED_AT, UPDATED_AT)"
                        + " VALUES ('홍길동', 'BE', 'KR', 'Seoul', ?, ?, ?, ?, ?, ?, ?, ?)",
                id,
                email,
                "close_test_" + id,
                role.name(),
                "Asia/Seoul",
                ts,
                ts,
                ts);
    }
}
