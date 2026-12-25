package com.studyclub.api.study;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.api.auth.JwtService;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.view.StudyViewRepository;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

/** 공고 조회 — {@code POST /api/studies/{id}/views} */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
class StudyViewIntegrationTest {

    private static final Long CAPTAIN_ID = 8540L;
    private static final Long MEMBER_ID = 8541L;
    private static final Long OTHER_ID = 8542L;
    private static final long STUDY_ID = 985401L;

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwtService;
    @Autowired AccountRepository accountRepository;
    @Autowired StudyViewRepository studyViewRepository;
    @Autowired StudyViewRetentionService retention;
    @Autowired TransactionTemplate transaction;
    @Autowired JdbcTemplate jdbcTemplate;

    @BeforeEach
    void setUp() {
        rest.getRestTemplate().setRequestFactory(new JdkClientHttpRequestFactory());
        insertAccountIfAbsent(CAPTAIN_ID, "ADMIN");
        insertAccountIfAbsent(MEMBER_ID, "MEMBER");
        insertAccountIfAbsent(OTHER_ID, "MEMBER");
        jdbcTemplate.update("DELETE FROM STUDY_VIEW WHERE STUDY_ID = ?", STUDY_ID);
        jdbcTemplate.update("DELETE FROM STUDY_VIEW_ARCHIVE WHERE STUDY_ID = ?", STUDY_ID);
        jdbcTemplate.update("DELETE FROM STUDY WHERE ID = ?", STUDY_ID);
        Timestamp now = Timestamp.from(Instant.now());
        jdbcTemplate.update(
                "INSERT INTO STUDY (ID, PROGRAM_ID, TITLE, ONE_LINE_SUMMARY, CATEGORY, STATUS,"
                        + " CREATED_AT, UPDATED_AT) VALUES (?, ?, '조회 테스트', '소개', 'DATA', 'OPEN', ?, ?)",
                STUDY_ID,
                STUDY_ID,
                now,
                now);
    }

    @Test
    @DisplayName("성공 - 14개월 지난 기록은 지우고 본 사람 수는 그대로다")
    void expiredRecordsArePurgedKeepingCount() {
        UUID gone = UUID.randomUUID();
        UUID returning = UUID.randomUUID();
        view(null, gone);
        view(null, returning);
        jdbcTemplate.update(
                "UPDATE STUDY_VIEW SET VIEW_DATE = DATE '2000-01-01' WHERE STUDY_ID = ?", STUDY_ID);
        view(null, returning);

        retention.cleanUp(Instant.now());

        assertThat(rows()).isEqualTo(1);
        assertThat(studyViewRepository.countViewers(STUDY_ID)).isEqualTo(2);

        // 다시 돌려도 두 번 더하지 않는다. 남아 있던 사람의 기록까지 지워지면 그때 더한다
        retention.cleanUp(Instant.now());
        assertThat(studyViewRepository.countViewers(STUDY_ID)).isEqualTo(2);
        jdbcTemplate.update(
                "UPDATE STUDY_VIEW SET VIEW_DATE = DATE '2000-01-01' WHERE STUDY_ID = ?", STUDY_ID);
        retention.cleanUp(Instant.now());
        assertThat(rows()).isZero();
        assertThat(studyViewRepository.countViewers(STUDY_ID)).isEqualTo(2);
    }

    @Test
    @DisplayName("성공 - 같은 브라우저는 하루에 한 번만 남고, 날이 바뀌어도 본 사람은 1명이다")
    void sameVisitorCountsOnce() {
        UUID visitor = UUID.randomUUID();

        assertThat(viewCount(view(null, visitor))).isEqualTo(1);
        assertThat(viewCount(view(null, visitor))).isEqualTo(1);
        assertThat(rows()).isEqualTo(1);

        jdbcTemplate.update(
                "UPDATE STUDY_VIEW SET VIEW_DATE = DATE '2000-01-01' WHERE STUDY_ID = ?", STUDY_ID);
        assertThat(viewCount(view(null, visitor))).isEqualTo(1);
        assertThat(rows()).isEqualTo(2);
        assertThat(viewCount(view(null, UUID.randomUUID()))).isEqualTo(2);
    }

    @Test
    @DisplayName("성공 - 로그인 전후와 다른 기기의 같은 회원은 1명이다")
    void memberIsOnePerson() {
        UUID phone = UUID.randomUUID();
        UUID laptop = UUID.randomUUID();
        view(null, phone);
        view(MEMBER_ID, phone);
        view(null, laptop);
        assertThat(viewCount(view(MEMBER_ID, laptop))).isEqualTo(1);
        assertThat(viewCount(view(null, laptop))).isEqualTo(1);
    }

    @Test
    @DisplayName("성공 - 한 브라우저를 다른 회원이 이어 쓰면 2명이다")
    void sharedBrowserKeepsMembersApart() {
        UUID shared = UUID.randomUUID();
        view(MEMBER_ID, shared);
        jdbcTemplate.update(
                "UPDATE STUDY_VIEW SET VIEW_DATE = DATE '2000-01-01' WHERE STUDY_ID = ?", STUDY_ID);

        assertThat(viewCount(view(OTHER_ID, shared))).isEqualTo(2);
    }

    @Test
    @DisplayName("성공 - 캡틴이 본 것은 세지 않는다")
    void captainIsNotCounted() {
        assertThat(viewCount(view(CAPTAIN_ID, UUID.randomUUID()))).isZero();
        assertThat(rows()).isZero();
    }

    @Test
    @DisplayName("성공 - 탈퇴 처리는 회원 ID 만 지우고 본 사람 수는 그대로다")
    void anonymizeKeepsCount() {
        view(MEMBER_ID, UUID.randomUUID());
        view(MEMBER_ID, UUID.randomUUID());

        transaction.executeWithoutResult(status -> studyViewRepository.anonymize(MEMBER_ID));

        assertThat(studyViewRepository.countViewers(STUDY_ID)).isEqualTo(1);
        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT COUNT(*) FROM STUDY_VIEW WHERE ACCOUNT_ID = ?",
                                Integer.class,
                                MEMBER_ID))
                .isZero();
    }

    @Test
    @DisplayName("성공 - 상세 응답에 본 사람 수가 실린다")
    void detailCarriesViewCount() {
        view(null, UUID.randomUUID());
        jdbcTemplate.update(
                "INSERT INTO STUDY_PROGRAM (ID, TITLE, STUDY_KIND, CREATED_AT, UPDATED_AT)"
                        + " SELECT ?, '조회', 'STUDY', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP"
                        + " WHERE NOT EXISTS (SELECT 1 FROM STUDY_PROGRAM WHERE ID = ?)",
                STUDY_ID,
                STUDY_ID);

        var response = rest.getForEntity("/api/studies/" + STUDY_ID, Map.class);

        assertThat(response.getBody()).containsEntry("viewCount", 1);
    }

    @Test
    @DisplayName("실패 - visitorId 가 없으면 400, 없는 스터디와 DRAFT 는 404")
    void rejects() {
        assertThat(
                        rest.postForEntity(
                                        "/api/studies/" + STUDY_ID + "/views", Map.of(), Map.class)
                                .getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        jdbcTemplate.update("UPDATE STUDY SET STATUS = 'DRAFT' WHERE ID = ?", STUDY_ID);
        assertThat(view(null, UUID.randomUUID()).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    @SuppressWarnings("rawtypes")
    private ResponseEntity<Map> view(Long accountId, UUID visitorId) {
        HttpHeaders headers = new HttpHeaders();
        if (accountId != null) {
            String email = accountRepository.findById(accountId).orElseThrow().getEmail();
            headers.setBearerAuth(jwtService.issueAccess(String.valueOf(accountId), email));
        }
        return rest.postForEntity(
                "/api/studies/" + STUDY_ID + "/views",
                new HttpEntity<>(Map.of("visitorId", visitorId.toString()), headers),
                Map.class);
    }

    private static int viewCount(ResponseEntity<?> response) {
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        return ((Number) ((Map<?, ?>) response.getBody()).get("viewCount")).intValue();
    }

    private int rows() {
        return jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM STUDY_VIEW WHERE STUDY_ID = ?", Integer.class, STUDY_ID);
    }

    private void insertAccountIfAbsent(Long id, String role) {
        if (accountRepository.findById(id).isPresent()) {
            return;
        }
        Timestamp now = Timestamp.from(Instant.now());
        jdbcTemplate.update(
                "INSERT INTO ACCOUNT (ID, EMAIL, NICKNAME, SYSTEM_ROLE, TIME_ZONE,"
                        + " ONBOARDING_COMPLETED_AT, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, ?, ?, 'Asia/Seoul', ?, ?, ?)",
                id,
                "study-view-" + id + "@example.test",
                "study_view_" + id,
                role,
                now,
                now,
                now);
    }
}
