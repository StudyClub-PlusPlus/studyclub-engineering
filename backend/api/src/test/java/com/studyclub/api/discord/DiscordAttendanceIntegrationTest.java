package com.studyclub.api.discord;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.attendance.AttendanceStatus;
import com.studyclub.domain.attendance.StudyAttendance;
import com.studyclub.domain.attendance.StudyAttendanceRepository;
import com.studyclub.domain.discord.StudyDiscordLink;
import com.studyclub.domain.discord.StudyDiscordLinkRepository;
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
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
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
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;

/** HTTP 표면 — 서비스 키 인증과 응답 모양. 회차 선택 규칙의 세부는 {@link DiscordAttendanceServiceTest} 가 본다. */
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "discord.api-key=" + DiscordAttendanceIntegrationTest.API_KEY)
@AutoConfigureTestRestTemplate
class DiscordAttendanceIntegrationTest {

    static final String API_KEY = "discord-integration-test-key";

    private static final ZoneId KST = ZoneId.of("Asia/Seoul");
    private static final String DISCORD_STUDY_ID = "1327394882193883136";
    private static final String LEADER_DISCORD_ID = "1327394882193880001";
    private static final String MEMBER_DISCORD_ID = "1327394882193880002";
    private static final String STRANGER_DISCORD_ID = "1327394882193880009";
    private static final String LATE_DISCORD_ID = "1327394882193880003";
    private static final Long LEADER_ACCOUNT_ID = 4001L;
    private static final Long MEMBER_ACCOUNT_ID = 4002L;
    private static final Long LATE_ACCOUNT_ID = 4003L;

    @Autowired TestRestTemplate rest;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired AccountRepository accountRepository;
    @Autowired StudyProgramRepository studyProgramRepo;
    @Autowired StudyRepository studyRepo;
    @Autowired StudyGroupRepository studyGroupRepo;
    @Autowired StudyMeetingRepository studyMeetingRepo;
    @Autowired StudyParticipantRepository studyParticipantRepo;
    @Autowired StudyAttendanceRepository studyAttendanceRepo;
    @Autowired StudyDiscordLinkRepository studyDiscordLinkRepo;

    private StudyMeeting meeting;
    private Long studyId;
    private Long studyGroupId;

    @BeforeEach
    void setUp() {
        studyAttendanceRepo.deleteAll();
        studyParticipantRepo.deleteAll();
        studyMeetingRepo.deleteAll();
        studyDiscordLinkRepo.deleteAll();
        studyGroupRepo.deleteAll();
        studyRepo.deleteAll();
        studyProgramRepo.deleteAll();

        insertAccount(LEADER_ACCOUNT_ID, "반장", "leader@discord-test.com", LEADER_DISCORD_ID);
        insertAccount(MEMBER_ACCOUNT_ID, "멤버", "member@discord-test.com", MEMBER_DISCORD_ID);
        insertAccount(LATE_ACCOUNT_ID, "지각", "late@discord-test.com", LATE_DISCORD_ID);

        var program =
                studyProgramRepo.save(
                        StudyProgram.builder()
                                .title("디스코드 프로그램")
                                .studyKind(StudyKind.STUDY)
                                .build());
        var study =
                studyRepo.save(
                        Study.builder()
                                .programId(program.getId())
                                .title("디스코드 테스트 스터디")
                                .oneLineSummary("테스트용")
                                .category(StudyCategory.ALGORITHM)
                                .description("설명")
                                .status(StudyStatus.OPEN)
                                .startAt(Instant.now().minus(30, ChronoUnit.DAYS))
                                .build());
        var group =
                studyGroupRepo.save(
                        new StudyGroup(
                                study.getId(),
                                "A반",
                                Instant.now().minus(21, ChronoUnit.DAYS),
                                "Asia/Seoul",
                                10));
        studyDiscordLinkRepo.save(
                new StudyDiscordLink(program.getId(), DISCORD_STUDY_ID, "1327394882193883140"));
        studyId = study.getId();
        studyGroupId = group.getId();

        // 진행 중인 회차 하나 — 시작했고 끝나지 않았다.
        meeting =
                studyMeetingRepo.save(
                        new StudyMeeting(
                                group.getId(),
                                Instant.now().minus(30, ChronoUnit.MINUTES),
                                Instant.now().minus(25, ChronoUnit.MINUTES),
                                null));

        Instant joinedAt = Instant.now().minus(21, ChronoUnit.DAYS);
        studyParticipantRepo.save(
                StudyParticipant.builder()
                        .accountId(LEADER_ACCOUNT_ID)
                        .studyGroupId(group.getId())
                        .studyId(study.getId())
                        .status(ParticipantStatus.ACTIVE)
                        .participantRole(ParticipantRole.LEADER)
                        .joinedAt(joinedAt)
                        .build());
        studyParticipantRepo.save(
                StudyParticipant.builder()
                        .accountId(LATE_ACCOUNT_ID)
                        .studyGroupId(group.getId())
                        .studyId(study.getId())
                        .status(ParticipantStatus.ACTIVE)
                        .participantRole(ParticipantRole.MEMBER)
                        .joinedAt(joinedAt)
                        .build());
        studyParticipantRepo.save(
                StudyParticipant.builder()
                        .accountId(MEMBER_ACCOUNT_ID)
                        .studyGroupId(group.getId())
                        .studyId(study.getId())
                        .status(ParticipantStatus.ACTIVE)
                        .participantRole(ParticipantRole.MEMBER)
                        .joinedAt(joinedAt)
                        .build());
    }

    @Test
    @DisplayName("성공_보이스_참가자는_출석되고_미연동_유저는_unmatched_로_돌아온다")
    void 성공_보이스_참가자는_출석되고_미연동_유저는_unmatched_로_돌아온다() {
        var response =
                post(
                        DISCORD_STUDY_ID,
                        Map.of(
                                "callerDiscordUserId",
                                LEADER_DISCORD_ID,
                                "discordUserIds",
                                List.of(LEADER_DISCORD_ID, MEMBER_DISCORD_ID, STRANGER_DISCORD_ID)),
                        API_KEY,
                        DiscordAttendanceResponse.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        DiscordAttendanceResponse body = response.getBody();
        assertThat(body).isNotNull();
        assertThat(body.groups())
                .singleElement()
                .satisfies(
                        g -> {
                            assertThat(g.studyMeetingNumber()).isEqualTo(1);
                            assertThat(g.meetingType()).isEqualTo("REGULAR");
                            assertThat(g.meetingStarted()).isFalse();
                            assertThat(g.marked())
                                    .containsExactlyInAnyOrder(
                                            LEADER_DISCORD_ID, MEMBER_DISCORD_ID);
                        });
        assertThat(body.unmatched()).containsExactly(STRANGER_DISCORD_ID);
        assertThat(body.notParticipant()).isEmpty();
        assertThat(body.noMeeting()).isEmpty();

        List<StudyAttendance> saved = studyAttendanceRepo.findAll();
        assertThat(saved).hasSize(2);
        assertThat(saved).allMatch(a -> a.getStatus() == AttendanceStatus.PRESENT);
        assertThat(saved).allMatch(a -> a.getStudyMeetingId().equals(meeting.getId()));
    }

    @Test
    @DisplayName("멱등_같은_스냅샷을_두_번_보내도_둘_다_200_이고_행이_늘지_않는다")
    void 멱등_같은_스냅샷을_두_번_보내도_둘_다_200_이고_행이_늘지_않는다() {
        var body =
                Map.of(
                        "callerDiscordUserId",
                        LEADER_DISCORD_ID,
                        "discordUserIds",
                        List.of(LEADER_DISCORD_ID, MEMBER_DISCORD_ID));

        var first = post(DISCORD_STUDY_ID, body, API_KEY, DiscordAttendanceResponse.class);
        var second = post(DISCORD_STUDY_ID, body, API_KEY, DiscordAttendanceResponse.class);

        // 행 수만 세면 두 번째가 500 이어도 통과한다. 응답과 내용을 같이 본다.
        assertThat(first.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(second.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(second.getBody()).isNotNull();
        assertThat(second.getBody().groups())
                .singleElement()
                .satisfies(
                        g ->
                                assertThat(g.marked())
                                        .containsExactlyInAnyOrder(
                                                LEADER_DISCORD_ID, MEMBER_DISCORD_ID));
        assertThat(studyAttendanceRepo.findAll()).hasSize(2);
        assertThat(studyAttendanceRepo.findAll())
                .allMatch(a -> a.getStatus() == AttendanceStatus.PRESENT);
    }

    @Test
    @DisplayName("보존_LATE_EXCUSED_는_유지되고_ABSENT_만_PRESENT_로_올라간다")
    void 보존_LATE_EXCUSED_는_유지되고_ABSENT_만_PRESENT_로_올라간다() {
        studyAttendanceRepo.save(seed(LEADER_ACCOUNT_ID, AttendanceStatus.EXCUSED));
        studyAttendanceRepo.save(seed(MEMBER_ACCOUNT_ID, AttendanceStatus.ABSENT));
        studyAttendanceRepo.save(seed(LATE_ACCOUNT_ID, AttendanceStatus.LATE));

        var response =
                post(
                        DISCORD_STUDY_ID,
                        Map.of(
                                "callerDiscordUserId",
                                LEADER_DISCORD_ID,
                                "discordUserIds",
                                List.of(LEADER_DISCORD_ID, MEMBER_DISCORD_ID, LATE_DISCORD_ID)),
                        API_KEY,
                        DiscordAttendanceResponse.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(studyAttendanceRepo.findAll()).hasSize(3);
        assertThat(statusOf(LEADER_ACCOUNT_ID)).isEqualTo(AttendanceStatus.EXCUSED);
        assertThat(statusOf(MEMBER_ACCOUNT_ID)).isEqualTo(AttendanceStatus.PRESENT);
        assertThat(statusOf(LATE_ACCOUNT_ID)).isEqualTo(AttendanceStatus.LATE);
    }

    private AttendanceStatus statusOf(Long accountId) {
        return studyAttendanceRepo
                .findByStudyMeetingIdAndAccountId(meeting.getId(), accountId)
                .orElseThrow()
                .getStatus();
    }

    private StudyAttendance seed(Long accountId, AttendanceStatus status) {
        return StudyAttendance.builder()
                .accountId(accountId)
                .studyId(studyId)
                .studyGroupId(studyGroupId)
                .studyMeetingId(meeting.getId())
                .status(status)
                .build();
    }

    @Test
    @DisplayName("클럽_기수가_시작하기_전이면_출석을_찍지_않고_noMeeting_으로_돌아온다")
    void 클럽_기수_시작_전이면_찍지_않는다() {
        makeClub(Instant.now().plus(3, ChronoUnit.DAYS));

        var response =
                post(DISCORD_STUDY_ID, validBody(), API_KEY, DiscordAttendanceResponse.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody().noMeeting()).containsExactly(LEADER_DISCORD_ID);
        assertThat(studyAttendanceRepo.findAll()).isEmpty();
    }

    @Test
    @DisplayName("클럽_기수의_시작_전_날_회차에는_출석을_찍지_않는다")
    void 클럽_시작_전_날_회차에는_찍지_않는다() {
        java.time.ZoneId kst = java.time.ZoneId.of("Asia/Seoul");
        Instant todayKst = java.time.LocalDate.now(kst).atStartOfDay(kst).toInstant();
        // 기수는 오늘 0시(KST)에 시작했고, 진행 중인 회차는 어제 날짜 — 시작 전 날이다
        makeClub(todayKst);
        jdbcTemplate.update(
                "UPDATE STUDY_MEETING SET SCHEDULED_AT = ? WHERE ID = ?",
                Timestamp.from(todayKst.minus(1, ChronoUnit.DAYS)),
                meeting.getId());

        var response =
                post(DISCORD_STUDY_ID, validBody(), API_KEY, DiscordAttendanceResponse.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody().noMeeting()).containsExactly(LEADER_DISCORD_ID);
        assertThat(studyAttendanceRepo.findAll()).isEmpty();
    }

    @Test
    @DisplayName("클럽_기수가_시작한_뒤의_회차에는_출석을_찍는다")
    void 클럽_시작_뒤_회차에는_찍는다() {
        makeClub(Instant.now().minus(30, ChronoUnit.DAYS));

        var response =
                post(DISCORD_STUDY_ID, validBody(), API_KEY, DiscordAttendanceResponse.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody().noMeeting()).isEmpty();
        assertThat(studyAttendanceRepo.findAll())
                .singleElement()
                .satisfies(a -> assertThat(a.getStudyMeetingId()).isEqualTo(meeting.getId()));
    }

    @Test
    @DisplayName("클럽은_연결을_만든_지난_기수가_아니라_오늘이_속한_달의_기수에_찍는다")
    void 클럽은_오늘이_속한_달의_기수에_찍는다() {
        makeClub(Instant.now().minus(40, ChronoUnit.DAYS));
        YearMonth thisMonth = YearMonth.now(KST);
        jdbcTemplate.update(
                "UPDATE STUDY SET COHORT_MONTH = ? WHERE ID = ?",
                thisMonth.minusMonths(1).atDay(1),
                studyId);
        Long programId = studyRepo.findById(studyId).orElseThrow().getProgramId();
        Study current =
                studyRepo.save(
                        Study.builder()
                                .programId(programId)
                                .title("디스코드 테스트 클럽 이번 달")
                                .oneLineSummary("테스트용")
                                .category(StudyCategory.ALGORITHM)
                                .description("설명")
                                .status(StudyStatus.OPEN)
                                .startAt(thisMonth.atDay(1).atStartOfDay(KST).toInstant())
                                .cohortMonth(thisMonth.atDay(1))
                                .build());
        StudyGroup currentGroup =
                studyGroupRepo.save(
                        new StudyGroup(
                                current.getId(), "기본반", current.getStartAt(), "Asia/Seoul", 10));
        StudyMeeting today =
                studyMeetingRepo.save(
                        new StudyMeeting(
                                currentGroup.getId(),
                                LocalDate.now(KST).atStartOfDay(KST).toInstant(),
                                Instant.now().minus(25, ChronoUnit.MINUTES),
                                null));
        for (Long accountId : List.of(LEADER_ACCOUNT_ID, MEMBER_ACCOUNT_ID)) {
            studyParticipantRepo.save(
                    StudyParticipant.builder()
                            .accountId(accountId)
                            .studyGroupId(currentGroup.getId())
                            .studyId(current.getId())
                            .status(ParticipantStatus.ACTIVE)
                            .participantRole(
                                    accountId.equals(LEADER_ACCOUNT_ID)
                                            ? ParticipantRole.LEADER
                                            : ParticipantRole.MEMBER)
                            .joinedAt(current.getStartAt())
                            .build());
        }

        var response =
                post(
                        DISCORD_STUDY_ID,
                        Map.of(
                                "callerDiscordUserId",
                                LEADER_DISCORD_ID,
                                "discordUserIds",
                                List.of(LEADER_DISCORD_ID, MEMBER_DISCORD_ID)),
                        API_KEY,
                        DiscordAttendanceResponse.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(studyAttendanceRepo.findAll())
                .hasSize(2)
                .allSatisfy(
                        a -> {
                            assertThat(a.getStudyId()).isEqualTo(current.getId());
                            assertThat(a.getStudyMeetingId()).isEqualTo(today.getId());
                        });
    }

    @Test
    @DisplayName("클럽에_오늘이_속한_달의_기수가_없으면_404_이고_지난_기수에도_찍지_않는다")
    void 클럽에_오늘이_속한_달의_기수가_없으면_404() {
        makeClub(Instant.now().minus(40, ChronoUnit.DAYS));
        jdbcTemplate.update(
                "UPDATE STUDY SET COHORT_MONTH = ? WHERE ID = ?",
                YearMonth.now(KST).minusMonths(1).atDay(1),
                studyId);

        var response = post(DISCORD_STUDY_ID, validBody(), API_KEY, String.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(studyAttendanceRepo.findAll()).isEmpty();
    }

    /** 디스코드 출석은 오늘(KST)이 속한 달의 기수를 고르므로, 그 달 기수로 만든다. 시작 시각만 경우마다 바꾼다. */
    private void makeClub(Instant cohortStartAt) {
        jdbcTemplate.update(
                "UPDATE STUDY_PROGRAM SET STUDY_KIND = 'CLUB' WHERE ID ="
                        + " (SELECT PROGRAM_ID FROM STUDY WHERE ID = ?)",
                studyId);
        jdbcTemplate.update(
                "UPDATE STUDY SET START_AT = ?, COHORT_MONTH = ? WHERE ID = ?",
                Timestamp.from(cohortStartAt),
                YearMonth.now(KST).atDay(1),
                studyId);
    }

    @Test
    @DisplayName("실패_API_키가_없으면_401")
    void 실패_API_키가_없으면_401() {
        var response = post(DISCORD_STUDY_ID, validBody(), null, String.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(studyAttendanceRepo.findAll()).isEmpty();
    }

    @Test
    @DisplayName("실패_API_키가_틀리면_401")
    void 실패_API_키가_틀리면_401() {
        var response = post(DISCORD_STUDY_ID, validBody(), "wrong-key", String.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    @DisplayName("실패_유저_목록이_비면_400")
    void 실패_유저_목록이_비면_400() {
        var response =
                post(
                        DISCORD_STUDY_ID,
                        Map.of(
                                "callerDiscordUserId",
                                LEADER_DISCORD_ID,
                                "discordUserIds",
                                List.of()),
                        API_KEY,
                        String.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    @DisplayName("실패_snowflake_형식이_아니면_400")
    void 실패_snowflake_형식이_아니면_400() {
        var response =
                post(
                        DISCORD_STUDY_ID,
                        Map.of(
                                "callerDiscordUserId",
                                LEADER_DISCORD_ID,
                                "discordUserIds",
                                List.of("not-a-snowflake")),
                        API_KEY,
                        String.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    @DisplayName("실패_연결된_스터디가_없으면_404")
    void 실패_연결된_스터디가_없으면_404() {
        var response = post("1327394882193889999", validBody(), API_KEY, String.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    @DisplayName("실패_호출자가_반장이_아니면_403")
    void 실패_호출자가_반장이_아니면_403() {
        var response =
                post(
                        DISCORD_STUDY_ID,
                        Map.of(
                                "callerDiscordUserId",
                                MEMBER_DISCORD_ID,
                                "discordUserIds",
                                List.of(MEMBER_DISCORD_ID)),
                        API_KEY,
                        String.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(studyAttendanceRepo.findAll()).isEmpty();
    }

    private Map<String, Object> validBody() {
        return Map.of(
                "callerDiscordUserId",
                LEADER_DISCORD_ID,
                "discordUserIds",
                List.of(LEADER_DISCORD_ID));
    }

    private <T> org.springframework.http.ResponseEntity<T> post(
            String discordStudyId, Object body, String apiKey, Class<T> responseType) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        if (apiKey != null) {
            headers.set("X-API-Key", apiKey);
        }
        return rest.exchange(
                "/api/discord/studies/" + discordStudyId + "/attendances",
                HttpMethod.POST,
                new HttpEntity<>(body, headers),
                responseType);
    }

    private void insertAccount(Long id, String nickname, String email, String discordId) {
        if (accountRepository.findById(id).isPresent()) {
            return;
        }
        Timestamp now = Timestamp.from(Instant.now());
        jdbcTemplate.update(
                "INSERT INTO ACCOUNT (REAL_NAME, JOB_TITLE, COUNTRY_CODE, CITY, ID, EMAIL, NICKNAME, SYSTEM_ROLE, TIME_ZONE, DISCORD_ID,"
                        + " ONBOARDING_COMPLETED_AT, CREATED_AT, UPDATED_AT)"
                        + " VALUES ('홍길동', 'BE', 'KR', 'Seoul', ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                id,
                email,
                nickname,
                SystemRole.MEMBER.name(),
                "Asia/Seoul",
                discordId,
                now,
                now,
                now);
    }
}
