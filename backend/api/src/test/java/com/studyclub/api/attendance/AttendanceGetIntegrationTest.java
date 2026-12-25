package com.studyclub.api.attendance;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.studyclub.api.auth.JwtService;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.attendance.AttendanceStatus;
import com.studyclub.domain.attendance.StudyAttendance;
import com.studyclub.domain.attendance.StudyAttendanceRepository;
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
import com.studyclub.domain.study.StudyRepository;
import com.studyclub.domain.study.StudyStatus;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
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
import org.springframework.jdbc.core.JdbcTemplate;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
class AttendanceGetIntegrationTest {

    private static final Long ACCOUNT_A_ID = 2001L;
    private static final Long ACCOUNT_B_ID = 2002L;
    private static final Long ACCOUNT_C_ID = 2003L;

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwt;
    @Autowired AccountRepository accountRepository;
    @Autowired JdbcTemplate jdbcTemplate;

    @Autowired StudyProgramRepository studyProgramRepo;
    @Autowired StudyRepository studyRepo;
    @Autowired StudyGroupRepository studyGroupRepo;
    @Autowired StudyMeetingRepository studyMeetingRepo;
    @Autowired StudyParticipantRepository studyParticipantRepo;
    @Autowired StudyAttendanceRepository studyAttendanceRepo;

    private StudyProgram program;
    private Study study;
    private StudyGroup group;
    private StudyMeeting meeting1;
    private StudyMeeting meeting2;
    private StudyParticipant participantA;
    private StudyParticipant participantB;

    @BeforeEach
    void setUp() {
        studyAttendanceRepo.deleteAll();
        studyParticipantRepo.deleteAll();
        studyMeetingRepo.deleteAll();
        studyGroupRepo.deleteAll();
        studyRepo.deleteAll();
        studyProgramRepo.deleteAll();

        insertAccountIfAbsent(ACCOUNT_A_ID, "수아", "sua@att-test.com");
        insertAccountIfAbsent(ACCOUNT_B_ID, "지원", "jiwon@att-test.com");
        insertAccountIfAbsent(ACCOUNT_C_ID, "외부인", "outsider@att-test.com");

        program =
                studyProgramRepo.save(
                        StudyProgram.builder()
                                .title("시스템 디자인 프로그램")
                                .studyKind(StudyKind.STUDY)
                                .build());

        study =
                studyRepo.save(
                        Study.builder()
                                .programId(program.getId())
                                .title("시스템 디자인 스터디")
                                .oneLineSummary("시스템 디자인 심화")
                                .category(StudyCategory.ALGORITHM)
                                .description("시스템 디자인 스터디 설명")
                                .status(StudyStatus.OPEN)
                                .startAt(Instant.now().minus(30, ChronoUnit.DAYS))
                                .build());

        group =
                studyGroupRepo.save(
                        new StudyGroup(
                                study.getId(),
                                "월요반",
                                Instant.now().minus(21, ChronoUnit.DAYS),
                                "Asia/Seoul",
                                10));

        meeting1 =
                studyMeetingRepo.save(
                        new StudyMeeting(
                                group.getId(),
                                Instant.now().minus(14, ChronoUnit.DAYS),
                                null,
                                null));
        meeting2 =
                studyMeetingRepo.save(
                        new StudyMeeting(
                                group.getId(),
                                Instant.now().minus(7, ChronoUnit.DAYS),
                                null,
                                null));

        Instant joinedAt = Instant.now().minus(21, ChronoUnit.DAYS);
        participantA =
                studyParticipantRepo.save(
                        StudyParticipant.builder()
                                .accountId(ACCOUNT_A_ID)
                                .studyGroupId(group.getId())
                                .studyId(study.getId())
                                .status(ParticipantStatus.ACTIVE)
                                .participantRole(ParticipantRole.LEADER)
                                .joinedAt(joinedAt)
                                .build());
        participantB =
                studyParticipantRepo.save(
                        StudyParticipant.builder()
                                .accountId(ACCOUNT_B_ID)
                                .studyGroupId(group.getId())
                                .studyId(study.getId())
                                .status(ParticipantStatus.ACTIVE)
                                .participantRole(ParticipantRole.MEMBER)
                                .joinedAt(joinedAt)
                                .build());

        // A: PRESENT(M1) + LATE(M2)  → rate = 1.5/2 = 0.75
        studyAttendanceRepo.save(
                StudyAttendance.builder()
                        .accountId(ACCOUNT_A_ID)
                        .studyId(study.getId())
                        .studyGroupId(group.getId())
                        .studyMeetingId(meeting1.getId())
                        .status(AttendanceStatus.PRESENT)
                        .build());
        studyAttendanceRepo.save(
                StudyAttendance.builder()
                        .accountId(ACCOUNT_A_ID)
                        .studyId(study.getId())
                        .studyGroupId(group.getId())
                        .studyMeetingId(meeting2.getId())
                        .status(AttendanceStatus.LATE)
                        .build());

        // B: PRESENT(M1) + ABSENT(M2)  → rate = 1.0/2 = 0.5
        studyAttendanceRepo.save(
                StudyAttendance.builder()
                        .accountId(ACCOUNT_B_ID)
                        .studyId(study.getId())
                        .studyGroupId(group.getId())
                        .studyMeetingId(meeting1.getId())
                        .status(AttendanceStatus.PRESENT)
                        .build());
        studyAttendanceRepo.save(
                StudyAttendance.builder()
                        .accountId(ACCOUNT_B_ID)
                        .studyId(study.getId())
                        .studyGroupId(group.getId())
                        .studyMeetingId(meeting2.getId())
                        .status(AttendanceStatus.ABSENT)
                        .build());
    }

    @Test
    @DisplayName("별명 노출 - 연동한 회원만 서버 별명이 내려가고, 연결을 해제하면 null, 다시 연동하면 최신 값이 보인다")
    void showsServerNicknameOnlyForLinkedMembers() {
        jdbcTemplate.update(
                "UPDATE ACCOUNT SET DISCORD_NICKNAME = '홍길동/BE/서울', DISCORD_ID = ? WHERE ID = ?",
                "55512345",
                ACCOUNT_A_ID);
        jdbcTemplate.update(
                "UPDATE ACCOUNT SET DISCORD_NICKNAME = '지원/PM/부산', DISCORD_ID = NULL WHERE ID = ?",
                ACCOUNT_B_ID);

        Map<Integer, Object> unlinked = nicknamesOf();

        assertThat(unlinked.get(participantA.getId().intValue())).isEqualTo("홍길동/BE/서울");
        assertThat(unlinked.get(participantB.getId().intValue())).isNull();

        jdbcTemplate.update(
                "UPDATE ACCOUNT SET DISCORD_ID = '55567890' WHERE ID = ?", ACCOUNT_B_ID);
        assertThat(nicknamesOf().get(participantB.getId().intValue())).isEqualTo("지원/PM/부산");
    }

    @Test
    @DisplayName("별명 노출 - 사용자 사이트 명단은 참여를 중단한 연동 회원의 서버 별명을 비우고, 행과 중단 상태는 남긴다")
    void hidesServerNicknameOfWithdrawnMember() {
        jdbcTemplate.update(
                "UPDATE ACCOUNT SET DISCORD_NICKNAME = '홍길동/BE/서울', DISCORD_ID = ? WHERE ID = ?",
                "55512345",
                ACCOUNT_A_ID);
        jdbcTemplate.update(
                "UPDATE ACCOUNT SET DISCORD_NICKNAME = '지원/PM/부산', DISCORD_ID = ? WHERE ID = ?",
                "55567890",
                ACCOUNT_B_ID);
        jdbcTemplate.update(
                "UPDATE STUDY_PARTICIPANT SET STATUS = 'WITHDRAWN', LEFT_AT = CURRENT_TIMESTAMP WHERE ID = ?",
                participantB.getId());

        var response =
                rest.exchange(
                        "/api/me/studies/{studyId}/attendances?studyGroupId={groupId}&includeWithdrawn=true",
                        HttpMethod.GET,
                        authenticatedRequest(ACCOUNT_A_ID),
                        Map.class,
                        study.getId(),
                        group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map<Integer, Map<?, ?>> byId = new java.util.HashMap<>();
        for (Object p : (List<?>) response.getBody().get("participants")) {
            Map<?, ?> participant = (Map<?, ?>) p;
            byId.put((Integer) participant.get("participantId"), participant);
        }
        assertThat(byId.get(participantA.getId().intValue()).get("discordNickname"))
                .isEqualTo("홍길동/BE/서울");
        Map<?, ?> withdrawnRow = byId.get(participantB.getId().intValue());
        assertThat(withdrawnRow.get("participantStatus")).isEqualTo("WITHDRAWN");
        assertThat(withdrawnRow.get("discordNickname")).isNull();
        assertThat(withdrawnRow.get("displayName")).isNotNull();
    }

    private Map<Integer, Object> nicknamesOf() {
        var response =
                rest.exchange(
                        "/api/me/studies/{studyId}/attendances?studyGroupId={groupId}",
                        HttpMethod.GET,
                        authenticatedRequest(ACCOUNT_A_ID),
                        Map.class,
                        study.getId(),
                        group.getId());
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map<Integer, Object> result = new java.util.HashMap<>();
        for (Object p : (List<?>) response.getBody().get("participants")) {
            Map<?, ?> participant = (Map<?, ?>) p;
            result.put(
                    (Integer) participant.get("participantId"), participant.get("discordNickname"));
        }
        return result;
    }

    @Test
    @DisplayName("성공 - 그룹 전체 명부를 올바른 출석률과 함께 반환한다")
    void returnsAttendanceWithCorrectRates() {
        var response =
                rest.exchange(
                        "/api/me/studies/{studyId}/attendances?studyGroupId={groupId}",
                        HttpMethod.GET,
                        authenticatedRequest(ACCOUNT_A_ID),
                        Map.class,
                        study.getId(),
                        group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);

        Map<?, ?> body = response.getBody();

        // study 요약
        Map<?, ?> studySummary = (Map<?, ?>) body.get("study");
        assertThat(studySummary.get("id")).isEqualTo(study.getId().intValue());
        assertThat(studySummary.get("title")).isEqualTo("시스템 디자인 스터디");
        assertThat(studySummary.get("participantCount")).isEqualTo(2);
        assertThat(studySummary.get("totalMeetings")).isEqualTo(2);
        assertThat((Double) studySummary.get("avgAttendanceRate")).isCloseTo(0.625, within(0.001));

        // meetings
        List<?> meetings = (List<?>) body.get("meetings");
        assertThat(meetings).hasSize(2);
        assertThat(((Map<?, ?>) meetings.get(0)).get("id")).isEqualTo(meeting1.getId().intValue());
        assertThat(((Map<?, ?>) meetings.get(1)).get("id")).isEqualTo(meeting2.getId().intValue());

        // participants
        List<?> participants = (List<?>) body.get("participants");
        assertThat(participants).hasSize(2);

        Map<?, ?> pA = findParticipant(participants, participantA.getId());
        assertThat(pA.get("participantRole")).isEqualTo("LEADER");
        assertThat(pA.get("captain")).isEqualTo(false);
        assertThat(pA.get("participantStatus")).isEqualTo("ACTIVE");
        assertThat(pA.get("leftAt")).isNull();
        assertThat((Double) pA.get("attendanceRate")).isCloseTo(0.75, within(0.001));
        List<?> attendancesA = (List<?>) pA.get("attendances");
        assertThat(attendancesA).hasSize(2);
        assertThat(((Map<?, ?>) attendancesA.get(0)).get("status")).isEqualTo("PRESENT");
        assertThat(((Map<?, ?>) attendancesA.get(1)).get("status")).isEqualTo("LATE");

        Map<?, ?> pB = findParticipant(participants, participantB.getId());
        assertThat(pB.get("participantRole")).isEqualTo("MEMBER");
        assertThat(pB.get("captain")).isEqualTo(false);
        assertThat(pB.get("participantStatus")).isEqualTo("ACTIVE");
        assertThat(pB.get("leftAt")).isNull();
        assertThat((Double) pB.get("attendanceRate")).isCloseTo(0.5, within(0.001));
        List<?> attendancesB = (List<?>) pB.get("attendances");
        assertThat(attendancesB).hasSize(2);
        assertThat(((Map<?, ?>) attendancesB.get(0)).get("status")).isEqualTo("PRESENT");
        assertThat(((Map<?, ?>) attendancesB.get(1)).get("status")).isEqualTo("ABSENT");
    }

    @Test
    @DisplayName("성공 - 클럽 기수는 시작 전 날 회차에 beforeStart=true 를 주고 출석률에서 뺀다 (반 시간대가 비어도 날짜는 KST)")
    void clubBeforeStartDaysAreFlaggedAndExcluded() {
        jdbcTemplate.update(
                "UPDATE STUDY_PROGRAM SET STUDY_KIND = 'CLUB' WHERE ID = ?", program.getId());
        // 기수 시작을 두 회차 사이로 — meeting1(14일 전)은 시작 전, meeting2(7일 전)는 시작 뒤
        jdbcTemplate.update(
                "UPDATE STUDY SET START_AT = ? WHERE ID = ?",
                java.sql.Timestamp.from(Instant.now().minus(10, ChronoUnit.DAYS)),
                study.getId());
        // 클럽 기본 반은 시간대가 비어 있다
        jdbcTemplate.update("UPDATE STUDY_GROUP SET TIMEZONE = NULL WHERE ID = ?", group.getId());

        var response =
                rest.exchange(
                        "/api/me/studies/{studyId}/attendances?studyGroupId={groupId}",
                        HttpMethod.GET,
                        authenticatedRequest(ACCOUNT_A_ID),
                        Map.class,
                        study.getId(),
                        group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        List<?> meetings = (List<?>) response.getBody().get("meetings");
        Map<?, ?> m1 = (Map<?, ?>) meetings.get(0);
        Map<?, ?> m2 = (Map<?, ?>) meetings.get(1);
        assertThat(m1.get("beforeStart")).isEqualTo(true);
        assertThat(m2.get("beforeStart")).isEqualTo(false);
        assertThat(m1.get("date"))
                .isEqualTo(
                        java.time.LocalDate.ofInstant(
                                        meeting1.getScheduledAt(),
                                        java.time.ZoneId.of("Asia/Seoul"))
                                .toString());

        List<?> participants = (List<?>) response.getBody().get("participants");
        // A: M1 PRESENT(시작 전 — 빠짐) + M2 LATE → 0.5 / B: M1 PRESENT(빠짐) + M2 ABSENT → 0
        assertThat(
                        (Double)
                                findParticipant(participants, participantA.getId())
                                        .get("attendanceRate"))
                .isCloseTo(0.5, within(0.001));
        assertThat(
                        (Double)
                                findParticipant(participants, participantB.getId())
                                        .get("attendanceRate"))
                .isCloseTo(0.0, within(0.001));
    }

    @Test
    @DisplayName("성공 - 크루(분반 활성 참여자)도 내 분반 출석부를 본다 — 고치기는 네비게이터만")
    void memberCanViewOwnGroup() {
        var response =
                rest.exchange(
                        "/api/me/studies/{studyId}/attendances?studyGroupId={groupId}",
                        HttpMethod.GET,
                        authenticatedRequest(ACCOUNT_B_ID),
                        Map.class,
                        study.getId(),
                        group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    @DisplayName("성공 - 킥오프 반의 회차는 정규 반 출석률에 들어가지 않는다")
    void kickoffExcludedFromRate() {
        StudyGroup kickoffGroup = studyGroupRepo.save(StudyGroup.createKickoff(study.getId()));
        StudyMeeting kickoffMeeting =
                studyMeetingRepo.save(
                        new StudyMeeting(
                                kickoffGroup.getId(),
                                Instant.now().minus(20, ChronoUnit.DAYS),
                                null,
                                null));
        studyAttendanceRepo.save(
                StudyAttendance.builder()
                        .accountId(ACCOUNT_B_ID)
                        .studyId(study.getId())
                        .studyGroupId(kickoffGroup.getId())
                        .studyMeetingId(kickoffMeeting.getId())
                        .status(AttendanceStatus.ABSENT)
                        .build());

        var response =
                rest.exchange(
                        "/api/me/studies/{studyId}/attendances?studyGroupId={groupId}",
                        HttpMethod.GET,
                        authenticatedRequest(ACCOUNT_A_ID),
                        Map.class,
                        study.getId(),
                        group.getId());

        Map<?, ?> pB =
                findParticipant(
                        (List<?>) response.getBody().get("participants"), participantB.getId());
        // 킥오프 결석이 들어갔다면 1/3 — 빠져야 그대로 0.5
        assertThat((Double) pB.get("attendanceRate")).isCloseTo(0.5, within(0.001));
        // 출석부 칸에는 킥오프가 맨 앞에 있고, 적어 둔 킥오프 출석이 보인다
        List<?> meetings = (List<?>) response.getBody().get("meetings");
        assertThat(((Number) ((Map<?, ?>) meetings.get(0)).get("id")).longValue())
                .isEqualTo(kickoffMeeting.getId());
        assertThat(((Map<?, ?>) meetings.get(0)).get("type")).isEqualTo("KICKOFF");
        assertThat(((Map<?, ?>) meetings.get(1)).get("type")).isEqualTo("REGULAR");
        assertThat((List<?>) pB.get("attendances"))
                .anySatisfy(
                        a -> {
                            Map<?, ?> entry = (Map<?, ?>) a;
                            assertThat(((Number) entry.get("meetingId")).longValue())
                                    .isEqualTo(kickoffMeeting.getId());
                            assertThat(entry.get("status")).isEqualTo("ABSENT");
                        });
    }

    @Test
    @DisplayName("성공 - 스터디 createdBy 참여자는 captain=true로 내려온다")
    void captainFlagTrueForStudyCreator() {
        var captainStudy =
                studyRepo.save(
                        Study.builder()
                                .programId(program.getId())
                                .title("캡틴 테스트 스터디")
                                .oneLineSummary("캡틴 판정 검증")
                                .category(StudyCategory.ALGORITHM)
                                .description("설명")
                                .status(StudyStatus.OPEN)
                                .startAt(Instant.now().minus(30, ChronoUnit.DAYS))
                                .createdBy(ACCOUNT_A_ID)
                                .ownerCaptainId(ACCOUNT_A_ID)
                                .build());
        var captainGroup =
                studyGroupRepo.save(
                        new StudyGroup(
                                captainStudy.getId(),
                                "캡틴반",
                                Instant.now().minus(21, ChronoUnit.DAYS),
                                "Asia/Seoul",
                                10));
        studyMeetingRepo.save(
                new StudyMeeting(
                        captainGroup.getId(), Instant.now().minus(7, ChronoUnit.DAYS), null, null));
        Instant joinedAt = Instant.now().minus(21, ChronoUnit.DAYS);
        var cpA =
                studyParticipantRepo.save(
                        StudyParticipant.builder()
                                .accountId(ACCOUNT_A_ID)
                                .studyGroupId(captainGroup.getId())
                                .studyId(captainStudy.getId())
                                .status(ParticipantStatus.ACTIVE)
                                .participantRole(ParticipantRole.LEADER)
                                .joinedAt(joinedAt)
                                .build());
        studyParticipantRepo.save(
                StudyParticipant.builder()
                        .accountId(ACCOUNT_B_ID)
                        .studyGroupId(captainGroup.getId())
                        .studyId(captainStudy.getId())
                        .status(ParticipantStatus.ACTIVE)
                        .participantRole(ParticipantRole.MEMBER)
                        .joinedAt(joinedAt)
                        .build());

        var response =
                rest.exchange(
                        "/api/me/studies/{studyId}/attendances?studyGroupId={groupId}",
                        HttpMethod.GET,
                        authenticatedRequest(ACCOUNT_A_ID),
                        Map.class,
                        captainStudy.getId(),
                        captainGroup.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        List<?> participants = (List<?>) response.getBody().get("participants");
        Map<?, ?> pA = findParticipant(participants, cpA.getId());
        assertThat(pA.get("captain")).isEqualTo(true);

        Map<?, ?> pB =
                participants.stream()
                        .map(p -> (Map<?, ?>) p)
                        .filter(
                                p ->
                                        !((Integer) p.get("participantId"))
                                                .equals(cpA.getId().intValue()))
                        .findFirst()
                        .orElseThrow();
        assertThat(pB.get("captain")).isEqualTo(false);
    }

    @Test
    @DisplayName("성공 - 같은 스터디의 다른 반 크루도 이 반 출석부를 본다")
    void otherGroupMemberCanView() {
        StudyGroup otherGroup =
                studyGroupRepo.save(new StudyGroup(study.getId(), "수요반", null, "Asia/Seoul", 10));
        studyParticipantRepo.save(
                StudyParticipant.builder()
                        .accountId(ACCOUNT_C_ID)
                        .studyGroupId(otherGroup.getId())
                        .studyId(study.getId())
                        .participantRole(ParticipantRole.MEMBER)
                        .status(ParticipantStatus.ACTIVE)
                        .joinedAt(Instant.now().minus(7, ChronoUnit.DAYS))
                        .build());

        var response =
                rest.exchange(
                        "/api/me/studies/{studyId}/attendances?studyGroupId={groupId}",
                        HttpMethod.GET,
                        authenticatedRequest(ACCOUNT_C_ID),
                        Map.class,
                        study.getId(),
                        group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat((List<?>) response.getBody().get("participants")).hasSize(2);
    }

    @Test
    @DisplayName("실패 - 이 스터디 명부에 없으면 403")
    void outsiderGetsForbidden() {
        var response =
                rest.exchange(
                        "/api/me/studies/{studyId}/attendances?studyGroupId={groupId}",
                        HttpMethod.GET,
                        authenticatedRequest(ACCOUNT_C_ID),
                        Map.class,
                        study.getId(),
                        group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
    }

    // ── helpers ──────────────────────────────────────────────────────────────

    private Map<?, ?> findParticipant(List<?> participants, Long participantId) {
        return participants.stream()
                .map(p -> (Map<?, ?>) p)
                .filter(p -> participantId.intValue() == (int) p.get("participantId"))
                .findFirst()
                .orElseThrow(
                        () ->
                                new AssertionError(
                                        "participant not found: participantId=" + participantId));
    }

    private void insertAccountIfAbsent(Long id, String nickname, String email) {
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
                SystemRole.MEMBER.name(),
                "Asia/Seoul",
                now,
                now,
                now);
    }

    private HttpEntity<Void> authenticatedRequest(Long accountId) {
        String email = accountRepository.findById(accountId).orElseThrow().getEmail();
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(jwt.issueAccess(String.valueOf(accountId), email));
        return new HttpEntity<>(headers);
    }
}
