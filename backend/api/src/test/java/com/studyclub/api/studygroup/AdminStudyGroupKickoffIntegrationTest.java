package com.studyclub.api.studygroup;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.api.auth.JwtService;
import com.studyclub.api.meeting.MeetingChangedCapture;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.attendance.StudyAttendanceRepository;
import com.studyclub.domain.study.GroupType;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyMeeting;
import com.studyclub.domain.study.StudyMeetingRepository;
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
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * 킥오프 일정 — 스터디 등록 시 kickoffAt 으로 킥오프 반·회차를 만들고, {@code PATCH /api/admin/studies/{studyId}} 의
 * kickoffAt 으로 옮긴다.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
@Import(MeetingChangedCapture.class)
class AdminStudyGroupKickoffIntegrationTest {

    private static final Long ADMIN_ID = 8607L;
    private static final Long MEMBER_ID = 8608L;

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwt;
    @Autowired AccountRepository accountRepository;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired StudyGroupRepository studyGroupRepo;
    @Autowired StudyMeetingRepository studyMeetingRepo;
    @Autowired StudyAttendanceRepository studyAttendanceRepo;
    @Autowired MeetingChangedCapture.Received meetingChanged;

    @BeforeEach
    void setUp() {
        rest.getRestTemplate().setRequestFactory(new JdkClientHttpRequestFactory());
        insertAccountIfAbsent(ADMIN_ID, "킥오프캡틴", "admin@kickoff-test.com", SystemRole.ADMIN);
        insertAccountIfAbsent(MEMBER_ID, "킥오프크루", "member@kickoff-test.com", SystemRole.MEMBER);
    }

    @Test
    @DisplayName("등록 - kickoffAt 을 보내면 킥오프 반·회차가 함께 만들어진다. 지난 시각도 받고, 출석 행은 깔지 않는다")
    void createsKickoffOnStudyCreate() {
        Instant kickoffAt = Instant.now().minus(3, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);

        Long studyId = createStudy(kickoffAt);

        // STUDY_GROUP 에 GROUP_TYPE = KICKOFF 행이 생겼는지 직접 확인
        var kickoffGroup = studyGroupRepo.findByStudyIdAndGroupType(studyId, GroupType.KICKOFF);
        assertThat(kickoffGroup).isPresent();
        assertThat(kickoffGroup.get().getGroupType()).isEqualTo(GroupType.KICKOFF);

        List<StudyMeeting> kickoffs = kickoffs(studyId);
        assertThat(kickoffs).hasSize(1);
        assertThat(kickoffs.get(0).getScheduledAt()).isEqualTo(kickoffAt);
        assertThat(kickoffs.get(0).getTitle()).isEqualTo("킥오프");
        assertThat(studyAttendanceRepo.findByStudyMeetingIdIn(List.of(kickoffs.get(0).getId())))
                .isEmpty();
    }

    @Test
    @DisplayName("수정 - kickoffAt 으로 옮기면 회차 변경 신호를 낸다 — 연동한 크루의 구글 캘린더에 바로 반영된다 (행위자는 백오피스라 비움)")
    void publishesMeetingChangedOnMove() {
        Long studyId =
                createStudy(Instant.now().plus(2, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS));
        Long kickoffGroupId =
                studyGroupRepo
                        .findByStudyIdAndGroupType(studyId, GroupType.KICKOFF)
                        .orElseThrow()
                        .getId();

        Instant moved = Instant.now().plus(5, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
        patch(studyId, Map.of("kickoffAt", moved.toString()), ADMIN_ID);

        assertThat(meetingChanged.forGroup(kickoffGroupId))
                .hasSize(1)
                .allSatisfy(
                        e -> {
                            assertThat(e.studyId()).isEqualTo(studyId);
                            assertThat(e.meta().actorId()).isNull();
                        });
    }

    @Test
    @DisplayName("수정 - kickoffAt 으로 옮기면 같은 반·회차 ID 에서 시각만 바뀐다 — 찍은 출석이 따라온다")
    void movesExistingKickoff() {
        Instant first = Instant.now().plus(2, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
        Long studyId = createStudy(first);
        Long meetingId = kickoffs(studyId).get(0).getId();

        Instant moved = Instant.now().plus(5, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
        var response = patch(studyId, Map.of("kickoffAt", moved.toString()), ADMIN_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        List<StudyMeeting> kickoffs = kickoffs(studyId);
        assertThat(kickoffs).extracting(StudyMeeting::getId).containsExactly(meetingId);
        assertThat(kickoffs.get(0).getScheduledAt()).isEqualTo(moved);
    }

    @Test
    @DisplayName("조회 - 사이트 상세 · 백오피스 상세 모두 kickoffAt 과 표시 시간대로 포맷한 kickoffAtFormatted 를 준다")
    @SuppressWarnings({"rawtypes", "unchecked"})
    void detailReturnsKickoff() {
        // 2026-12-20 11:00 UTC = 서울 20:00
        Instant kickoffAt = Instant.parse("2026-12-20T11:00:00Z");
        Long studyId = createStudy(kickoffAt);

        for (String path : List.of("/api/studies/" + studyId, "/api/admin/studies/" + studyId)) {
            var response =
                    rest.exchange(
                            path + "?displayTimeZone=Asia/Seoul",
                            HttpMethod.GET,
                            authenticated(ADMIN_ID, Map.of()),
                            Map.class);

            assertThat(response.getStatusCode()).as(path).isEqualTo(HttpStatus.OK);
            assertThat(response.getBody())
                    .as(path)
                    .containsEntry("kickoffAt", "2026-12-20T11:00:00Z");
            Map formatted = (Map) response.getBody().get("kickoffAtFormatted");
            assertThat(formatted).as(path).containsEntry("localDate", "2026-12-20");
            assertThat(formatted).as(path).containsEntry("displayTimeZone", "Asia/Seoul");
        }
    }

    @Test
    @DisplayName("실패 - kickoffAt 에 null 을 명시하면 400 INVALID_INPUT")
    void nullKickoffAtRejects() {
        Long studyId = createStudy(Instant.now().plus(3, ChronoUnit.DAYS));
        Map<String, Object> body = new HashMap<>();
        body.put("kickoffAt", null);

        var response = patch(studyId, body, ADMIN_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
    }

    @Test
    @DisplayName("실패 - 멤버는 403, 토큰이 없으면 401")
    void permission() {
        Long studyId = createStudy(Instant.now().plus(3, ChronoUnit.DAYS));
        Map<String, Object> body =
                Map.of("kickoffAt", Instant.now().plus(4, ChronoUnit.DAYS).toString());

        var member = patch(studyId, body, MEMBER_ID);
        assertThat(member.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(member.getBody()).containsEntry("errorCode", "FORBIDDEN");

        HttpHeaders noAuth = new HttpHeaders();
        noAuth.setContentType(MediaType.APPLICATION_JSON);
        var anonymous =
                rest.exchange(
                        "/api/admin/studies/" + studyId,
                        HttpMethod.PATCH,
                        new HttpEntity<>(body, noAuth),
                        Map.class);
        assertThat(anonymous.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(anonymous.getBody()).containsEntry("errorCode", "UNAUTHORIZED");
    }

    private List<StudyMeeting> kickoffs(Long studyId) {
        return studyGroupRepo
                .findByStudyIdAndGroupType(studyId, GroupType.KICKOFF)
                .map(g -> studyMeetingRepo.findByStudyGroupIdOrderByScheduledAt(g.getId()))
                .orElse(List.of());
    }

    private Long createStudy(Instant kickoffAt) {
        Map<String, Object> body = new HashMap<>();
        body.put("title", "킥오프 테스트");
        body.put("recruitDeadline", java.time.Instant.now().plusSeconds(86_400).toString());
        body.put("oneLineSummary", "소개");
        body.put("category", "ALGORITHM");
        if (kickoffAt != null) {
            body.put("kickoffAt", kickoffAt.toString());
        }
        var response =
                rest.postForEntity("/api/admin/studies", authenticated(ADMIN_ID, body), Void.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        String path = response.getHeaders().getLocation().getPath();
        return Long.parseLong(path.substring(path.lastIndexOf('/') + 1));
    }

    @SuppressWarnings("rawtypes")
    private ResponseEntity<Map> patch(Long studyId, Map<String, Object> body, Long accountId) {
        return rest.exchange(
                "/api/admin/studies/" + studyId,
                HttpMethod.PATCH,
                authenticated(accountId, body),
                Map.class);
    }

    private HttpEntity<Map<String, Object>> authenticated(
            Long accountId, Map<String, Object> body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        String email = accountRepository.findById(accountId).orElseThrow().getEmail();
        headers.setBearerAuth(jwt.issueAccess(String.valueOf(accountId), email));
        return new HttpEntity<>(body, headers);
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
