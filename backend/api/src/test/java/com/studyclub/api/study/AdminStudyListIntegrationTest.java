package com.studyclub.api.study;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.api.auth.JwtService;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * 픽스처 — 스터디 3건.
 *
 * <ul>
 *   <li>알고리즘 스터디: OPEN · ALGORITHM · STUDY 종류 · 정원 20
 *   <li>드래프트 스터디: DRAFT · SOFTWARE · STUDY 종류
 *   <li>클럽 스터디: OPEN · LANGUAGE · CLUB 종류 · 정원 15
 * </ul>
 */
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties =
                "spring.datasource.url=jdbc:h2:mem:admin-study-list;MODE=MySQL;DB_CLOSE_DELAY=-1")
@AutoConfigureTestRestTemplate
class AdminStudyListIntegrationTest {

    private static final Long ADMIN_ID = 9501L;
    private static final Long MEMBER_ID = 9502L;
    private static final Long STUDY_ID = 9601L;
    private static final Long DRAFT_STUDY_ID = 9602L;
    private static final Long CLUB_STUDY_ID = 9603L;
    // 클럽의 다음 기수 — CLUB_STUDY_ID 와 같은 프로그램에 붙는다
    private static final Long NEXT_COHORT_ID = 9604L;
    // participant 삽입에 사용할 그룹 ID — FK 제약 충족용
    private static final Long STUDY_GROUP_ID = 9611L;

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwtService;
    @Autowired AccountRepository accountRepository;
    @Autowired JdbcTemplate jdbcTemplate;

    @BeforeEach
    void seed() {
        Timestamp now = Timestamp.from(Instant.now());
        cleanSeedRows();
        insertAccount(ADMIN_ID, "admin-studylist@example.com", SystemRole.ADMIN, now);
        insertAccount(MEMBER_ID, "member-studylist@example.com", SystemRole.MEMBER, now);
        insertStudy(
                STUDY_ID,
                "알고리즘 스터디",
                "ALGORITHM",
                "STUDY",
                "OPEN",
                "{\"questions\":[{\"id\":\"reason\",\"label\":\"지원 사유\",\"type\":\"TEXT\",\"required\":true}]}",
                now);
        insertStudy(
                DRAFT_STUDY_ID,
                "드래프트 스터디",
                "SOFTWARE",
                "STUDY",
                "DRAFT",
                "{\"questions\":[]}",
                now);
        insertStudy(CLUB_STUDY_ID, "클럽 스터디", "LANGUAGE", "CLUB", "OPEN", "{\"questions\":[]}", now);
        insertRecruitment(STUDY_ID, 20, now);
        insertRecruitment(DRAFT_STUDY_ID, null, now);
        insertRecruitment(CLUB_STUDY_ID, 15, now);
        // participant 삽입 테스트를 위한 그룹 — FK 제약 충족
        insertGroup(STUDY_GROUP_ID, STUDY_ID, now);
    }

    @Test
    @DisplayName("성공 - ADMIN이 필터 없이 조회하면 DRAFT를 포함한 전체 스터디 목록을 반환한다")
    void adminGetsAllStudiesIncludingDraft() {
        var response =
                rest.exchange(
                        "/api/admin/studies",
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        List<Long> ids = studyIds(response.getBody());
        assertThat(ids).contains(STUDY_ID, DRAFT_STUDY_ID, CLUB_STUDY_ID);
    }

    @Test
    @DisplayName("성공 - 응답에 제목·상태·카테고리·종류·모집정원·생성자가 조립된다. 시간대는 고른 값 그대로(없으면 null)")
    void responseFieldsAreAssembled() {
        jdbcTemplate.update("UPDATE STUDY SET CREATED_BY = ? WHERE ID = ?", ADMIN_ID, STUDY_ID);
        var response =
                rest.exchange(
                        "/api/admin/studies",
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map<String, Object> study = itemById(response.getBody(), STUDY_ID);
        assertThat(study)
                .containsEntry("title", "알고리즘 스터디")
                .containsEntry("status", "OPEN")
                .containsEntry("category", "ALGORITHM")
                .containsEntry("studyKind", "STUDY")
                .containsEntry("recruitmentCapacity", 20)
                .containsEntry("hasApplicationForm", true)
                .containsKeys("recruitmentStartAt", "recruitDeadlineAt")
                .containsEntry("authorNickname", "studylist_" + ADMIN_ID)
                .containsEntry("recruitmentTimeZones", Map.of("mode", "unset", "zones", List.of()))
                .containsEntry("recruitmentTimeZoneLabel", "미정")
                .containsKeys("recruitDeadlineFormatted", "startAtFormatted")
                .doesNotContainKey("timezone")
                .doesNotContainKey("leaderNickname");
        // 담당 캡틴이 지정되지 않은 스터디 — 화면은 「—」
        assertThat(study).containsEntry("ownerCaptain", null).containsEntry("cohortMonth", null);
        assertThat(response.getBody()).containsEntry("displayTimeZone", "Asia/Seoul");

        Map<String, Object> draft = itemById(response.getBody(), DRAFT_STUDY_ID);
        // 생성자가 기록되지 않은 스터디 — 화면은 「—」
        assertThat(draft).containsEntry("authorNickname", null);
        assertThat(draft).containsEntry("hasApplicationForm", false);
    }

    @Test
    @DisplayName("성공 - 담당 캡틴은 생성자와 따로, 지금 지정된 계정으로 준다")
    void ownerCaptainIsSeparateFromAuthor() {
        jdbcTemplate.update(
                "UPDATE STUDY SET CREATED_BY = ?, OWNER_CAPTAIN_ID = ? WHERE ID = ?",
                ADMIN_ID,
                MEMBER_ID,
                STUDY_ID);

        var response =
                rest.exchange(
                        "/api/admin/studies",
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);

        assertThat(itemById(response.getBody(), STUDY_ID))
                .containsEntry("authorNickname", "studylist_" + ADMIN_ID)
                .containsEntry(
                        "ownerCaptain",
                        Map.of(
                                "accountId",
                                MEMBER_ID.intValue(),
                                "nickname",
                                "studylist_" + MEMBER_ID));
    }

    @Test
    @DisplayName("성공 - 클럽 기수의 달은 표시 시간대와 무관하게 yyyy-MM 으로 준다")
    void clubCohortMonthIgnoresDisplayTimeZone() {
        // 1월 기수는 KST 1월 1일 0시에 시작한다 — LA 로 바꾸면 전년 12월이다
        jdbcTemplate.update(
                "UPDATE STUDY SET START_AT = ?, COHORT_MONTH = NULL WHERE ID = ?",
                Timestamp.from(Instant.parse("2026-12-31T15:00:00Z")),
                CLUB_STUDY_ID);

        var response =
                rest.exchange(
                        "/api/admin/studies?displayTimeZone=America/Los_Angeles",
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);

        assertThat(itemById(response.getBody(), CLUB_STUDY_ID))
                .containsEntry("cohortMonth", "2027-01");
    }

    @Test
    @DisplayName("성공 - category 필터를 주면 해당 카테고리 스터디만 반환한다")
    void filterByCategory() {
        var response =
                rest.exchange(
                        "/api/admin/studies?category=ALGORITHM",
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        List<Long> ids = studyIds(response.getBody());
        assertThat(ids).contains(STUDY_ID);
        assertThat(ids).doesNotContain(CLUB_STUDY_ID, DRAFT_STUDY_ID);
    }

    @Test
    @DisplayName("성공 - studyKind 필터를 주면 해당 종류 스터디만 반환한다")
    void filterByStudyKind() {
        var response =
                rest.exchange(
                        "/api/admin/studies?studyKind=CLUB",
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        List<Long> ids = studyIds(response.getBody());
        assertThat(ids).contains(CLUB_STUDY_ID);
        assertThat(ids).doesNotContain(STUDY_ID, DRAFT_STUDY_ID);
    }

    @Test
    @DisplayName("성공 - status 필터를 주면 해당 상태의 스터디만 반환한다")
    void filterByStatus() {
        var response =
                rest.exchange(
                        "/api/admin/studies?status=DRAFT",
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        List<Long> ids = studyIds(response.getBody());
        // 다른 테스트 클래스가 같은 DB 에 DRAFT 스터디를 남길 수 있다 — 픽스처 포함 여부와 상태만 본다
        assertThat(ids).contains(DRAFT_STUDY_ID).doesNotContain(STUDY_ID, CLUB_STUDY_ID);
        assertThat(items(response.getBody()))
                .allSatisfy(item -> assertThat(item.get("status")).isEqualTo("DRAFT"));
    }

    @Test
    @DisplayName("성공 - studyId 필터를 주면 해당 스터디 한 건만 반환한다")
    void filterByStudyId() {
        var response =
                rest.exchange(
                        "/api/admin/studies?studyId=" + STUDY_ID,
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        List<Long> ids = studyIds(response.getBody());
        assertThat(ids).containsExactly(STUDY_ID);
    }

    @Test
    @DisplayName("성공 - 존재하지 않는 studyId 필터를 주면 빈 목록을 반환한다")
    void filterByStudyIdNotFound() {
        var response =
                rest.exchange(
                        "/api/admin/studies?studyId=999999999",
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(items(response.getBody())).isEmpty();
    }

    @Test
    @DisplayName("복제 원본은 ENDED·CLOSED 일반 스터디만 ID 내림차순으로 페이지를 나눈다")
    void paginatesEndedAndClosedStudyCopySources() {
        jdbcTemplate.update("UPDATE STUDY SET STATUS = 'ENDED' WHERE ID = ?", STUDY_ID);
        jdbcTemplate.update(
                "UPDATE STUDY SET STATUS = 'CLOSED' WHERE ID IN (?, ?)",
                DRAFT_STUDY_ID,
                CLUB_STUDY_ID);
        jdbcTemplate.update(
                "INSERT INTO STUDY (ID, PROGRAM_ID, TITLE, ONE_LINE_SUMMARY, CATEGORY, STATUS, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, '모집 중', 'copy-list-fixture', 'SOFTWARE', 'OPEN', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)",
                NEXT_COHORT_ID,
                STUDY_ID);
        jdbcTemplate.update(
                "UPDATE STUDY SET ONE_LINE_SUMMARY = 'copy-list-fixture' WHERE ID IN (?, ?, ?)",
                STUDY_ID,
                DRAFT_STUDY_ID,
                CLUB_STUDY_ID);

        var expectedPages = List.of(List.of(DRAFT_STUDY_ID), List.of(STUDY_ID), List.<Long>of());
        for (int offset = 0; offset < expectedPages.size(); offset++) {
            var page =
                    rest.exchange(
                            "/api/admin/studies?studyKind=STUDY&statuses=ENDED,CLOSED&keyword=copy-list-fixture&limit=1&offset="
                                    + offset,
                            HttpMethod.GET,
                            authenticatedRequest(ADMIN_ID),
                            Map.class);
            assertThat(page.getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(studyIds(page.getBody()))
                    .as("offset=%s", offset)
                    .isEqualTo(expectedPages.get(offset));
            assertThat(((Number) page.getBody().get("total")).longValue()).isEqualTo(2L);
        }
    }

    @Test
    @DisplayName("스터디 검색에 일반 스터디 · ENDED·CLOSED 를 주면 그 조건의 ID·제목만 ID 내림차순으로 돌려준다")
    void searchesWithIdAndTitleOnly() {
        jdbcTemplate.update("UPDATE STUDY SET STATUS = 'ENDED' WHERE ID = ?", STUDY_ID);
        jdbcTemplate.update(
                "UPDATE STUDY SET STATUS = 'CLOSED' WHERE ID IN (?, ?)",
                DRAFT_STUDY_ID,
                CLUB_STUDY_ID);
        jdbcTemplate.update(
                "INSERT INTO STUDY (ID, PROGRAM_ID, TITLE, ONE_LINE_SUMMARY, CATEGORY, STATUS, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, 'copy-search 모집 중', '', 'SOFTWARE', 'OPEN', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)",
                NEXT_COHORT_ID,
                STUDY_ID);
        jdbcTemplate.update("UPDATE STUDY SET TITLE = 'Copy-Search 알고리즘' WHERE ID = ?", STUDY_ID);
        jdbcTemplate.update(
                "UPDATE STUDY SET ONE_LINE_SUMMARY = '소개에만 copy-search' WHERE ID IN (?, ?)",
                DRAFT_STUDY_ID,
                CLUB_STUDY_ID);

        var response =
                rest.exchange(
                        "/api/admin/studies/search?keyword=  COPY-search &studyKind=STUDY&statuses=ENDED,CLOSED",
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(items(response.getBody()))
                .containsExactly(
                        Map.of("studyId", DRAFT_STUDY_ID.intValue(), "title", "드래프트 스터디"),
                        Map.of("studyId", STUDY_ID.intValue(), "title", "Copy-Search 알고리즘"));
        assertThat(response.getBody())
                .containsEntry("total", 2)
                .containsEntry("offset", 0)
                .containsEntry("limit", 20);
    }

    @Test
    @DisplayName("스터디 검색은 검색어의 %·_ 를 글자로 찾는다")
    void searchTreatsWildcardsAsText() {
        jdbcTemplate.update(
                "UPDATE STUDY SET STATUS = 'ENDED', TITLE = 'copy-wild 100%_완료' WHERE ID = ?",
                STUDY_ID);
        jdbcTemplate.update(
                "UPDATE STUDY SET STATUS = 'ENDED', TITLE = 'copy-wild 100ab완료' WHERE ID = ?",
                DRAFT_STUDY_ID);

        var response =
                rest.exchange(
                        "/api/admin/studies/search?keyword={keyword}&studyKind=STUDY&statuses=ENDED,CLOSED",
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class,
                        "100%_");

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(studyIds(response.getBody())).containsExactly(STUDY_ID);
    }

    @Test
    @DisplayName("스터디 검색의 statuses 는 지금 상태로 거른다 — 저장값이 OPEN 이어도 종료 시각이 지났으면 ENDED, DRAFT 는 DRAFT")
    void searchStatusesUseStatusAsOfNow() {
        Timestamp past = Timestamp.from(Instant.now().minusSeconds(3600));
        jdbcTemplate.update(
                "UPDATE STUDY SET STATUS = 'OPEN', END_AT = ?, ONE_LINE_SUMMARY = 'copy-asof' WHERE ID = ?",
                past,
                STUDY_ID);
        jdbcTemplate.update(
                "UPDATE STUDY SET STATUS = 'DRAFT', END_AT = ?, ONE_LINE_SUMMARY = 'copy-asof' WHERE ID = ?",
                past,
                DRAFT_STUDY_ID);

        var response =
                rest.exchange(
                        "/api/admin/studies/search?keyword=copy-asof&studyKind=STUDY&statuses=ENDED,CLOSED",
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(studyIds(response.getBody())).containsExactly(STUDY_ID);
    }

    @Test
    @DisplayName("스터디 검색에 종류·상태를 보내지 않으면 그 조건으로 거르지 않는다")
    void searchWithoutKindOrStatusesFindsEveryKindAndStatus() {
        jdbcTemplate.update(
                "UPDATE STUDY SET ONE_LINE_SUMMARY = 'search-any' WHERE ID IN (?, ?, ?)",
                STUDY_ID,
                DRAFT_STUDY_ID,
                CLUB_STUDY_ID);

        var response =
                rest.exchange(
                        "/api/admin/studies/search?keyword=search-any",
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(studyIds(response.getBody()))
                .containsExactly(CLUB_STUDY_ID, DRAFT_STUDY_ID, STUDY_ID);
    }

    @Test
    @DisplayName("스터디 검색은 제목이 검색어와 똑같은 스터디를 오래된 것이어도 맨 앞에 둔다")
    void searchPutsExactTitleFirst() {
        jdbcTemplate.update("UPDATE STUDY SET TITLE = 'Exact-Hit' WHERE ID = ?", STUDY_ID);
        jdbcTemplate.update("UPDATE STUDY SET TITLE = 'exact-hit 2기' WHERE ID = ?", DRAFT_STUDY_ID);

        var response =
                rest.exchange(
                        "/api/admin/studies/search?keyword= exact-hit &limit=1",
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(studyIds(response.getBody())).containsExactly(STUDY_ID);
        assertThat(response.getBody()).containsEntry("total", 2);
    }

    @Test
    @DisplayName("스터디 검색은 limit·offset 으로 나누고 total 은 전체 일치 수다")
    void pagesSearch() {
        jdbcTemplate.update(
                "UPDATE STUDY SET STATUS = 'ENDED', ONE_LINE_SUMMARY = 'copy-page' WHERE ID IN (?, ?)",
                STUDY_ID,
                DRAFT_STUDY_ID);

        var response =
                rest.exchange(
                        "/api/admin/studies/search?keyword=copy-page&studyKind=STUDY&statuses=ENDED,CLOSED&limit=1&offset=1",
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(studyIds(response.getBody())).containsExactly(STUDY_ID);
        assertThat(response.getBody()).containsEntry("total", 2);
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "",
                "?keyword=",
                "?keyword=   ",
                "?keyword=a&limit=0",
                "?keyword=a&limit=101",
                "?keyword=a&offset=-1",
                "?keyword=a&statuses=",
                "?keyword=a&studyKind=",
                "?keyword=a&studyKind=NOPE"
            })
    @DisplayName("실패 - 스터디 검색은 검색어가 없거나 비었거나, 보낸 조건이 비었거나 틀렸거나, offset·limit 이 범위를 벗어나면 400")
    void rejectsInvalidSearchQueries(String query) {
        var response =
                rest.exchange(
                        "/api/admin/studies/search" + query,
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
    }

    @Test
    @DisplayName("실패 - ADMIN 이 아닌 계정은 스터디 검색에서 403")
    void rejectsNonAdminSearch() {
        var response =
                rest.exchange(
                        "/api/admin/studies/search?keyword=a",
                        HttpMethod.GET,
                        authenticatedRequest(MEMBER_ID),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(response.getBody()).containsEntry("errorCode", "FORBIDDEN");
    }

    @Test
    @DisplayName("성공 - 첫 번째 페이지 조회 시 limit 개수만큼 반환되고 total은 전체 수다")
    void paginationFirstPage() {
        var response =
                rest.exchange(
                        "/api/admin/studies?limit=2&offset=0",
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map<?, ?> body = response.getBody();
        assertThat(items(body)).hasSize(2);
        assertThat(((Number) body.get("total")).longValue()).isEqualTo(studyRowCount());
    }

    @Test
    @DisplayName("성공 - 마지막 페이지 조회 시 남은 1건만 반환된다")
    void paginationLastPage() {
        // studyId 필터로 결과를 1건으로 좁혀 "limit 보다 남은 항목이 적은 마지막 페이지" 케이스를 재현한다.
        // 전체 테이블 COUNT 에 의존하면 다른 테스트 클래스가 행을 추가할 때 offset 계산이 틀어진다.
        var response =
                rest.exchange(
                        "/api/admin/studies?studyId=" + STUDY_ID + "&limit=2&offset=0",
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map<?, ?> body = response.getBody();
        assertThat(items(body)).hasSize(1);
        assertThat(((Number) body.get("total")).longValue()).isEqualTo(1L);
    }

    @Test
    @DisplayName("성공 - 마지막 페이지를 넘긴 offset 은 빈 목록과 전체 수를 준다")
    void paginationPastLastPage() {
        long total = studyRowCount();
        var response =
                rest.exchange(
                        "/api/admin/studies?limit=2&offset=" + (total + 10),
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map<?, ?> body = response.getBody();
        assertThat(items(body)).isEmpty();
        assertThat(((Number) body.get("total")).longValue()).isEqualTo(total);
    }

    @Test
    @DisplayName("성공 - 필터 없이 조회하면 응답에 total·offset·limit이 포함된다")
    void responseIncludesTotalOffsetLimit() {
        var response =
                rest.exchange(
                        "/api/admin/studies",
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map<?, ?> body = response.getBody();
        assertThat(((Number) body.get("total")).longValue()).isEqualTo(studyRowCount());
        assertThat(((Number) body.get("offset")).intValue()).isEqualTo(0);
        assertThat(((Number) body.get("limit")).intValue()).isEqualTo(20);
    }

    @Test
    @DisplayName("실패 - 토큰 없이 조회하면 401 + errorCode UNAUTHORIZED")
    void rejectsUnauthenticatedRequest() {
        var response =
                rest.exchange("/api/admin/studies", HttpMethod.GET, HttpEntity.EMPTY, Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(response.getBody()).containsEntry("errorCode", "UNAUTHORIZED");
    }

    @Test
    @DisplayName("실패 - ADMIN 이 아닌 계정은 403 + errorCode FORBIDDEN")
    void rejectsNonAdmin() {
        var response =
                rest.exchange(
                        "/api/admin/studies",
                        HttpMethod.GET,
                        authenticatedRequest(MEMBER_ID),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(response.getBody()).containsEntry("errorCode", "FORBIDDEN");
    }

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------

    @SuppressWarnings("unchecked")
    @Test
    @DisplayName("성공 - 명부 ACTIVE 가 정원에 닿으면 recruitStatus 는 RECRUIT_CLOSED 다 (결정 D4-A)")
    void recruitClosedWhenRosterReachesCapacity() {
        Timestamp now = Timestamp.from(Instant.now());
        setCapacity(STUDY_ID, 2);
        insertParticipant(ADMIN_ID, STUDY_ID, ParticipantStatus.ACTIVE, now);
        insertParticipant(MEMBER_ID, STUDY_ID, ParticipantStatus.ACTIVE, now);

        Map<String, Object> study = itemById(listStudies(), STUDY_ID);

        assertThat(study)
                .containsEntry("currentApplicants", 2)
                .containsEntry("recruitStatus", "RECRUIT_CLOSED");
    }

    @Test
    @DisplayName("성공 - 명부 WITHDRAWN 은 정원을 채우지 않는다 — 하차 후 빈자리가 열린다 (결정 D4-A)")
    void withdrawnRosterDoesNotFillCapacity() {
        Timestamp now = Timestamp.from(Instant.now());
        setCapacity(STUDY_ID, 2);
        insertParticipant(ADMIN_ID, STUDY_ID, ParticipantStatus.WITHDRAWN, now);
        insertParticipant(MEMBER_ID, STUDY_ID, ParticipantStatus.WITHDRAWN, now);

        Map<String, Object> study = itemById(listStudies(), STUDY_ID);

        assertThat(study)
                .containsEntry("currentApplicants", 0)
                .containsEntry("recruitStatus", "RECRUITING");
    }

    @Test
    @DisplayName("성공 - visibility=PUBLIC 이면 DRAFT 를 빼고, sort=TITLE_ASC 는 제목순이다")
    void visibilityPublicAndTitleSort() {
        var response =
                rest.exchange(
                        "/api/admin/studies?visibility=PUBLIC&sort=TITLE_ASC&limit=100",
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        List<Map<String, Object>> items = items(response.getBody());
        assertThat(items).noneMatch(i -> "DRAFT".equals(i.get("status")));
        List<String> titles = items.stream().map(i -> (String) i.get("title")).toList();
        assertThat(titles).isSorted();
    }

    @Test
    @DisplayName("실패 - sort=RECRUITMENT 인데 status 가 OPEN 이 아니면 400")
    void recruitmentSortRequiresOpenStatus() {
        var response =
                rest.exchange(
                        "/api/admin/studies?sort=RECRUITMENT",
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "category",
                "studyKind",
                "status",
                "studyId",
                "visibility",
                "recruitStatus",
                "recruitFilter",
                "keyword",
                "hasApplicationForm",
                "sort",
                "offset",
                "limit"
            })
    @DisplayName("실패 - 목록 Query는 생략할 수 있지만 명시한 빈 값은 모두 400이다")
    void rejectsEveryExplicitEmptyQuery(String parameter) {
        var response =
                rest.exchange(
                        "/api/admin/studies?" + parameter + "=",
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "recruitFilter=UNKNOWN",
                "recruitFilter=NOT_RECRUITING&recruitStatus=RECRUITING",
                "hasApplicationForm=yes",
                "hasApplicationForm=1",
                "hasApplicationForm=bad",
                "sort=UNKNOWN",
                "limit=101",
                "offset=-1"
            })
    @DisplayName("실패 - 잘못된 필터·중복 모집 축·페이지 범위는 400이다")
    void rejectsInvalidListQueries(String query) {
        var response =
                rest.exchange(
                        "/api/admin/studies?" + query,
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
    }

    @Test
    @DisplayName("성공 - 관리자 전용 마감 필터는 DRAFT도 포함하고 상태 필터와 함께 적용한다")
    void broadClosedFilterAndStatus() {
        var response =
                rest.exchange(
                        "/api/admin/studies?recruitFilter=NOT_RECRUITING&status=DRAFT&keyword=드래프트&sort=STATUS_ASC",
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(studyIds(response.getBody())).containsExactly(DRAFT_STUDY_ID);
        assertThat(itemById(response.getBody(), DRAFT_STUDY_ID))
                .containsEntry("recruitStatus", null);
    }

    @Test
    @DisplayName("성공 - OPEN 이 아닌 스터디는 recruitStatus 가 null 이다")
    void draftHasNoRecruitStatus() {
        Map<String, Object> draft = itemById(listStudies(), DRAFT_STUDY_ID);

        assertThat(draft).containsEntry("recruitStatus", null);
    }

    @Test
    @DisplayName("성공 - 같은 프로그램의 기수는 programId 가 같다 — P-ID 는 스터디 ID 가 아니다")
    void cohortsShareProgramId() {
        Timestamp now = Timestamp.from(Instant.now());
        jdbcTemplate.update(
                "INSERT INTO STUDY (ID, PROGRAM_ID, TITLE, ONE_LINE_SUMMARY, CATEGORY, STATUS,"
                        + " CREATED_AT, UPDATED_AT) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                NEXT_COHORT_ID,
                CLUB_STUDY_ID,
                "클럽 스터디 2기",
                "한 줄 소개",
                "LANGUAGE",
                "DRAFT",
                now,
                now);

        Map<?, ?> body = listStudies();

        assertThat(itemById(body, NEXT_COHORT_ID))
                .containsEntry("programId", CLUB_STUDY_ID.intValue());
        assertThat(itemById(body, CLUB_STUDY_ID))
                .containsEntry("programId", CLUB_STUDY_ID.intValue());
    }

    private Map<?, ?> listStudies() {
        var response =
                rest.exchange(
                        "/api/admin/studies",
                        HttpMethod.GET,
                        authenticatedRequest(ADMIN_ID),
                        Map.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        return response.getBody();
    }

    private void setCapacity(Long studyId, int capacity) {
        jdbcTemplate.update(
                "UPDATE STUDY_RECRUITMENT SET RECRUITMENT_CAPACITY = ? WHERE STUDY_ID = ?",
                capacity,
                studyId);
    }

    private void insertParticipant(
            Long accountId, Long studyId, ParticipantStatus status, Timestamp now) {
        jdbcTemplate.update(
                "INSERT INTO STUDY_PARTICIPANT (ACCOUNT_ID, STUDY_GROUP_ID, STUDY_ID, STATUS,"
                        + " PARTICIPANT_ROLE, JOINED_AT, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                accountId,
                STUDY_GROUP_ID,
                studyId,
                status.name(),
                ParticipantRole.MEMBER.name(),
                now,
                now,
                now);
    }

    private static List<Map<String, Object>> items(Map<?, ?> body) {
        return (List<Map<String, Object>>) body.get("items");
    }

    private static List<Long> studyIds(Map<?, ?> body) {
        return items(body).stream().map(i -> ((Number) i.get("studyId")).longValue()).toList();
    }

    private static Map<String, Object> itemById(Map<?, ?> body, Long studyId) {
        return items(body).stream()
                .filter(i -> ((Number) i.get("studyId")).longValue() == studyId)
                .findFirst()
                .orElseThrow();
    }

    private HttpEntity<Void> authenticatedRequest(Long accountId) {
        String email = accountRepository.findById(accountId).orElseThrow().getEmail();
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(jwtService.issueAccess(String.valueOf(accountId), email));
        return new HttpEntity<>(headers);
    }

    // 같은 DB 를 다른 테스트 클래스와 같이 쓴다 — 전체 수는 픽스처 3건이 아니라 실제 행 수와 비교한다
    private long studyRowCount() {
        return jdbcTemplate.queryForObject("SELECT COUNT(*) FROM STUDY", Long.class);
    }

    private void cleanSeedRows() {
        jdbcTemplate.update("DELETE FROM STUDY WHERE ID = ?", NEXT_COHORT_ID);
        jdbcTemplate.update(
                "DELETE FROM STUDY_APPLICATION WHERE ACCOUNT_ID IN (?, ?)", ADMIN_ID, MEMBER_ID);
        jdbcTemplate.update(
                "DELETE FROM STUDY_PARTICIPANT WHERE STUDY_ID IN (?, ?, ?)",
                STUDY_ID,
                DRAFT_STUDY_ID,
                CLUB_STUDY_ID);
        jdbcTemplate.update("DELETE FROM STUDY_GROUP WHERE ID = ?", STUDY_GROUP_ID);
        jdbcTemplate.update(
                "DELETE FROM STUDY_RECRUITMENT WHERE STUDY_ID IN (?, ?, ?)",
                STUDY_ID,
                DRAFT_STUDY_ID,
                CLUB_STUDY_ID);
        jdbcTemplate.update(
                "DELETE FROM STUDY WHERE ID IN (?, ?, ?)", STUDY_ID, DRAFT_STUDY_ID, CLUB_STUDY_ID);
        jdbcTemplate.update(
                "DELETE FROM STUDY_PROGRAM WHERE ID IN (?, ?, ?)",
                STUDY_ID,
                DRAFT_STUDY_ID,
                CLUB_STUDY_ID);
        jdbcTemplate.update("DELETE FROM ACCOUNT WHERE ID IN (?, ?)", ADMIN_ID, MEMBER_ID);
    }

    private void insertAccount(Long id, String email, SystemRole role, Timestamp now) {
        jdbcTemplate.update(
                "INSERT INTO ACCOUNT (REAL_NAME, JOB_TITLE, COUNTRY_CODE, CITY, ID, EMAIL, NICKNAME, SYSTEM_ROLE, TIME_ZONE,"
                        + " ONBOARDING_COMPLETED_AT, CREATED_AT, UPDATED_AT)"
                        + " VALUES ('홍길동', 'BE', 'KR', 'Seoul', ?, ?, ?, ?, ?, ?, ?, ?)",
                id,
                email,
                "studylist_" + id,
                role.name(),
                "Asia/Seoul",
                now,
                now,
                now);
    }

    /**
     * 기수 하나와 그 프로그램을 같이 넣는다. 종류는 기수가 아니라 <b>프로그램</b>이 갖는다 — 목록 응답의 {@code studyKind} 와 필터가 이 행을
     * 읽는다. 프로그램 ID 는 기수 ID 와 같게 둔다(이 테스트 한정 규칙).
     */
    private void insertStudy(
            Long id,
            String title,
            String category,
            String kind,
            String status,
            String applicationForm,
            Timestamp now) {
        jdbcTemplate.update(
                "INSERT INTO STUDY_PROGRAM (ID, TITLE, STUDY_KIND, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, ?, ?, ?)",
                id,
                title,
                kind,
                now,
                now);
        jdbcTemplate.update(
                "INSERT INTO STUDY (ID, PROGRAM_ID, TITLE, ONE_LINE_SUMMARY, CATEGORY,"
                        + " STATUS, APPLICATION_FORM,"
                        + " CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, ?, ?, ?, ?, CAST(? AS JSON), ?, ?)",
                id,
                id,
                title,
                "한 줄 소개",
                category,
                status,
                applicationForm,
                now,
                now);
    }

    private void insertRecruitment(Long studyId, Integer capacity, Timestamp now) {
        jdbcTemplate.update(
                "INSERT INTO STUDY_RECRUITMENT (STUDY_ID, TITLE, DESCRIPTION, START_AT,"
                        + " RECRUIT_DEADLINE_AT, RECRUITMENT_CAPACITY, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                studyId,
                "모집",
                "모집 설명",
                Timestamp.from(Instant.now().minusSeconds(3600)),
                Timestamp.from(Instant.now().plusSeconds(3600)),
                capacity,
                now,
                now);
    }

    private long latestRecruitmentId(Long studyId) {
        return jdbcTemplate.queryForObject(
                "SELECT MAX(ID) FROM STUDY_RECRUITMENT WHERE STUDY_ID = ?", Long.class, studyId);
    }

    private void insertGroup(Long id, Long studyId, Timestamp now) {
        jdbcTemplate.update(
                "INSERT INTO STUDY_GROUP (ID, STUDY_ID, NAME, GROUP_TYPE, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, ?, ?, ?, ?)",
                id,
                studyId,
                "1반",
                "REGULAR",
                now,
                now);
    }

    private void insertApplication(Long accountId, long recruitmentId, Timestamp now) {
        jdbcTemplate.update(
                "INSERT INTO STUDY_APPLICATION (ACCOUNT_ID, RECRUITMENT_ID, FORM_ANSWER,"
                        + " CREATED_AT, UPDATED_AT) VALUES (?, ?, CAST(? AS JSON), ?, ?)",
                accountId,
                recruitmentId,
                "{\"discordNickname\":\"n\"}",
                now,
                now);
    }
}
