package com.studyclub.api.study;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.api.auth.JwtService;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.discord.StudyDiscordLink;
import com.studyclub.domain.discord.StudyDiscordLinkRepository;
import com.studyclub.domain.study.StudyRecruitmentRepository;
import com.studyclub.domain.study.StudyRepository;
import java.sql.Timestamp;
import java.time.Instant;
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
class StudyDeleteIntegrationTest {

    private static final Long ADMIN_ID = 8020L;

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwtService;
    @Autowired AccountRepository accountRepository;
    @Autowired StudyRepository studyRepository;
    @Autowired StudyRecruitmentRepository recruitmentRepository;
    @Autowired StudyDiscordLinkRepository studyDiscordLinkRepository;
    @Autowired JdbcTemplate jdbcTemplate;

    @BeforeEach
    void setUp() {
        rest.getRestTemplate().setRequestFactory(new JdkClientHttpRequestFactory());
        Timestamp now = Timestamp.from(Instant.now());
        insertAccountIfAbsent(ADMIN_ID, "admin-delete-study@example.test", SystemRole.ADMIN, now);
    }

    @Test
    @DisplayName("성공 - ADMIN 이 삭제하면 204 + STUDY 행이 사라진다")
    void adminDeletesStudy() {
        Long studyId = createStudy("삭제될 스터디", "소개", "ALGORITHM");
        assertThat(studyRepository.existsById(studyId)).isTrue();

        var response =
                rest.exchange(
                        "/api/admin/studies/" + studyId,
                        HttpMethod.DELETE,
                        authenticatedNoBody(ADMIN_ID),
                        Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(studyRepository.existsById(studyId)).isFalse();
    }

    @Test
    @DisplayName("성공 - 삭제 시 STUDY_RECRUITMENT 행도 함께 삭제된다")
    void deleteCascadesToRecruitment() {
        Long studyId = createStudy("케스케이드 스터디", "소개", "SOFTWARE");
        assertThat(recruitmentRepository.findByStudyId(studyId)).isNotEmpty();

        var response =
                rest.exchange(
                        "/api/admin/studies/" + studyId,
                        HttpMethod.DELETE,
                        authenticatedNoBody(ADMIN_ID),
                        Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(recruitmentRepository.findByStudyId(studyId)).isEmpty();
    }

    @Test
    @DisplayName("성공 - 프로그램의 마지막 기수를 지우면 STUDY_DISCORD_LINK 행도 함께 삭제된다")
    void deleteCascadesToDiscordLink() {
        Long studyId = createStudy("디스코드 스터디", "소개", "SOFTWARE");
        Long programId = programIdOf(studyId);
        studyDiscordLinkRepository.save(
                new StudyDiscordLink(programId, "1327394882193888020", "1327394882193888021"));

        var response =
                rest.exchange(
                        "/api/admin/studies/" + studyId,
                        HttpMethod.DELETE,
                        authenticatedNoBody(ADMIN_ID),
                        Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(studyDiscordLinkRepository.existsByProgramId(programId)).isFalse();
    }

    @Test
    @DisplayName("성공 - 클럽 기수 하나를 지워도 다른 기수가 남아 있으면 클럽의 디스코드 연결은 남는다")
    void deletingOneClubCohortKeepsDiscordLink() {
        Long firstCohort = createStudy("디스코드 클럽", "소개", "SOFTWARE");
        Long programId = programIdOf(firstCohort);
        Long nextCohort =
                createStudy(
                        Map.of(
                                "title",
                                "디스코드 클럽 2월",
                                "recruitDeadline",
                                Instant.now().plusSeconds(86_400).toString(),
                                "oneLineSummary",
                                "소개",
                                "category",
                                "SOFTWARE",
                                "programTitle",
                                "디스코드 클럽 2월",
                                "studyKind",
                                "CLUB",
                                "startAt",
                                "2099-02-01",
                                "endAt",
                                "2099-02-28"));
        jdbcTemplate.update("UPDATE STUDY SET PROGRAM_ID = ? WHERE ID = ?", programId, nextCohort);
        studyDiscordLinkRepository.save(
                new StudyDiscordLink(programId, "1327394882193888030", "1327394882193888031"));

        var response =
                rest.exchange(
                        "/api/admin/studies/" + firstCohort,
                        HttpMethod.DELETE,
                        authenticatedNoBody(ADMIN_ID),
                        Void.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(studyDiscordLinkRepository.findForStudy(nextCohort))
                .hasValueSatisfying(
                        link ->
                                assertThat(link.getDiscordStudyId())
                                        .isEqualTo("1327394882193888030"));
    }

    private Long programIdOf(Long studyId) {
        return studyRepository.findById(studyId).orElseThrow().getProgramId();
    }

    private Long createStudy(String title, String oneLineSummary, String category) {
        return createStudy(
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
                        title,
                        "studyKind",
                        "CLUB",
                        "startAt",
                        "2099-01-01",
                        "endAt",
                        "2099-01-31"));
    }

    private Long createStudy(Map<String, Object> body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.setBearerAuth(tokenFor(ADMIN_ID));
        var response =
                rest.postForEntity(
                        "/api/admin/studies", new HttpEntity<>(body, headers), Void.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        String path = response.getHeaders().getLocation().getPath();
        return Long.parseLong(path.substring(path.lastIndexOf('/') + 1));
    }

    private HttpEntity<Void> authenticatedNoBody(Long accountId) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(tokenFor(accountId));
        return new HttpEntity<>(headers);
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
                "delete_study_" + id,
                role.name(),
                "Asia/Seoul",
                now,
                now,
                now);
    }
}
