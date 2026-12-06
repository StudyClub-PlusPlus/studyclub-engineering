package com.studyclub.api.participant;

import static org.assertj.core.api.Assertions.assertThat;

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
import java.time.Duration;
import java.time.Instant;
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
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * 내 스터디 목록({@code GET /api/me/studies}) — specs/my-studies/spec.md. 인증·온보딩 실패는 {@link
 * ParticipantHubIntegrationTest}.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
class MyStudyIntegrationTest {

    private static final Long MEMBER_ID = 8600L;
    private static final Long OTHER_ID = 8601L;
    private static final Duration DAY = Duration.ofDays(1);
    private static final String DISCORD_URL = "https://discord.com/channels/1/2";
    private static final String DRIVE_URL = "https://drive.google.com/drive/folders/my-studies";

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwtService;
    @Autowired AccountRepository accountRepository;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired StudyProgramRepository studyProgramRepository;
    @Autowired StudyRepository studyRepository;
    @Autowired StudyGroupRepository studyGroupRepository;
    @Autowired StudyMeetingRepository studyMeetingRepository;
    @Autowired StudyParticipantRepository studyParticipantRepository;
    @Autowired StudyAttendanceRepository studyAttendanceRepository;

    private final Instant now = Instant.now();

    @BeforeEach
    void setUp() {
        insertAccountIfAbsent(MEMBER_ID);
        insertAccountIfAbsent(OTHER_ID);
        for (Long id : List.of(MEMBER_ID, OTHER_ID)) {
            jdbcTemplate.update("DELETE FROM STUDY_ATTENDANCE WHERE ACCOUNT_ID = ?", id);
            jdbcTemplate.update("DELETE FROM STUDY_PARTICIPANT WHERE ACCOUNT_ID = ?", id);
        }
    }

    @Test
    @DisplayName("성공 - 명부 상태와 시작일로 시작전·참여중·완주·참여 종료를 나누고, 참여 종료에는 링크를 비운다")
    void splitsRelationsAndHidesLinksFromWithdrawn() {
        Long upcoming = enroll("시작 전", now.plus(DAY.multipliedBy(7)), ParticipantStatus.ACTIVE);
        Long ongoing = enroll("진행 중", now.minus(DAY.multipliedBy(7)), ParticipantStatus.ACTIVE);
        Long completed = enroll("완주", now.minus(DAY.multipliedBy(60)), ParticipantStatus.COMPLETED);
        Long withdrawn =
                enroll("참여 중단", now.minus(DAY.multipliedBy(30)), ParticipantStatus.WITHDRAWN);

        List<Map<String, Object>> items = items(MEMBER_ID);

        assertThat(items).hasSize(4);
        assertThat(item(items, upcoming)).containsEntry("relation", "UPCOMING");
        assertThat(item(items, ongoing))
                .containsEntry("relation", "ONGOING")
                .containsEntry("finished", false)
                .containsEntry("discordChannelUrl", DISCORD_URL);
        assertThat(item(items, completed))
                .containsEntry("relation", "COMPLETED")
                .containsEntry("driveUrl", DRIVE_URL);
        assertThat(item(items, withdrawn))
                .containsEntry("relation", "WITHDRAWN")
                .containsEntry("finished", false)
                .containsEntry("discordChannelUrl", null)
                .containsEntry("driveUrl", null);
        // 시작일 최신순
        assertThat(items).extracting(i -> i.get("title")).first().isEqualTo("시작 전");
    }

    @Test
    @DisplayName("성공 - 회차마다 내 출석을 붙이고, 시작 전 결석은 비우고 사전 휴가는 남긴다")
    void attachesMyAttendancePerMeeting() {
        Long studyId = enroll("출석 격자", now.minus(DAY.multipliedBy(14)), ParticipantStatus.ACTIVE);
        StudyParticipant me = participant(MEMBER_ID, studyId);
        // me 는 10일 전에 편입했다. 회차 번호가 저장 순서가 아니라 예정 시각 순서인지 보려고 섞어서 만든다
        Long late = meeting(me, now.minus(DAY), true);
        Long laterExcused = meeting(me, now.plus(DAY.multipliedBy(8)), false);
        Long beforeJoin = meeting(me, now.minus(DAY.multipliedBy(12)), true);
        Long nextAbsent = meeting(me, now.plus(DAY), false);
        Long present = meeting(me, now.minus(DAY.multipliedBy(7)), true);
        attend(me, present, AttendanceStatus.PRESENT);
        attend(me, late, AttendanceStatus.LATE);
        attend(me, nextAbsent, AttendanceStatus.ABSENT);
        attend(me, laterExcused, AttendanceStatus.EXCUSED);

        Map<String, Object> study = item(items(MEMBER_ID), studyId);
        List<Map<String, Object>> meetings = meetings(study);

        assertThat(meetings)
                .extracting(m -> ((Number) m.get("meetingId")).longValue())
                .containsExactly(beforeJoin, present, late, nextAbsent, laterExcused);
        assertThat(meetings).extracting(m -> m.get("sequence")).containsExactly(1, 2, 3, 4, 5);
        assertThat(meeting(meetings, beforeJoin))
                .containsEntry("attendanceStatus", null)
                .containsEntry("countedInRate", false);
        assertThat(meeting(meetings, present))
                .containsEntry("attendanceStatus", "PRESENT")
                .containsEntry("countedInRate", true);
        assertThat(meeting(meetings, late)).containsEntry("attendanceStatus", "LATE");
        assertThat(meeting(meetings, nextAbsent))
                .containsEntry("attendanceStatus", null)
                .containsEntry("countedInRate", false);
        assertThat(meeting(meetings, laterExcused))
                .containsEntry("attendanceStatus", "EXCUSED")
                .containsEntry("countedInRate", false);
        // 센 회차는 출석·지각 두 개 → (1 + 0.5) / 2
        assertThat(study).containsEntry("attendanceRate", 0.75);
    }

    @Test
    @DisplayName("성공 - 같은 반 다른 회원의 출석은 내 회차 칸에 섞이지 않는다")
    void excludesOtherMembersAttendance() {
        Long studyId = enroll("같은 반", now.minus(DAY.multipliedBy(7)), ParticipantStatus.ACTIVE);
        StudyParticipant me = participant(MEMBER_ID, studyId);
        StudyParticipant other =
                studyParticipantRepository.save(
                        StudyParticipant.builder()
                                .accountId(OTHER_ID)
                                .studyId(studyId)
                                .studyGroupId(me.getStudyGroupId())
                                .status(ParticipantStatus.ACTIVE)
                                .participantRole(ParticipantRole.MEMBER)
                                .joinedAt(now.minus(DAY.multipliedBy(10)))
                                .build());
        Long meetingId = meeting(me, now.minus(DAY), true);
        attend(me, meetingId, AttendanceStatus.ABSENT);
        attend(other, meetingId, AttendanceStatus.PRESENT);

        List<Map<String, Object>> mine = items(MEMBER_ID);
        List<Map<String, Object>> others = items(OTHER_ID);

        assertThat(mine).hasSize(1);
        assertThat(meeting(meetings(item(mine, studyId)), meetingId))
                .containsEntry("attendanceStatus", "ABSENT");
        assertThat(meeting(meetings(item(others, studyId)), meetingId))
                .containsEntry("attendanceStatus", "PRESENT");
    }

    @Test
    @DisplayName("성공 - 내가 만든 스터디에 신청했으면 captain true, 남이 만든 스터디는 false, 신청 안 한 내 스터디는 없다")
    void flagsCaptainOnlyForStudiesICreated() {
        Long mine =
                enroll(
                        "내가 만든",
                        now.minus(DAY.multipliedBy(7)),
                        ParticipantStatus.ACTIVE,
                        MEMBER_ID);
        Long others =
                enroll("남이 만든", now.minus(DAY.multipliedBy(7)), ParticipantStatus.ACTIVE, OTHER_ID);
        Long notApplied = createStudy("신청 안 함", now.minus(DAY.multipliedBy(7)), MEMBER_ID).getId();

        List<Map<String, Object>> items = items(MEMBER_ID);

        assertThat(items)
                .extracting(i -> ((Number) i.get("studyId")).longValue())
                .containsExactlyInAnyOrder(mine, others)
                .doesNotContain(notApplied);
        // 담당 캡틴도 명부 값은 크루와 같다 — 역할은 MEMBER
        assertThat(item(items, mine))
                .containsEntry("captain", true)
                .containsEntry("participantRole", "MEMBER");
        assertThat(item(items, others)).containsEntry("captain", false);
    }

    @Test
    @DisplayName("성공 - 완료한 일반 스터디는 결석이 0번일 때만 완주이고, 지각 · 휴가는 결석이 아니다")
    void finishedOnlyWithoutAbsence() {
        Long clean =
                enrollEnded("결석 없음", StudyKind.STUDY, now.minus(DAY), ParticipantStatus.COMPLETED);
        StudyParticipant cleanMe = participant(MEMBER_ID, clean);
        attend(
                cleanMe,
                meeting(cleanMe, now.minus(DAY.multipliedBy(21)), true),
                AttendanceStatus.PRESENT);
        attend(
                cleanMe,
                meeting(cleanMe, now.minus(DAY.multipliedBy(14)), true),
                AttendanceStatus.LATE);
        attend(
                cleanMe,
                meeting(cleanMe, now.minus(DAY.multipliedBy(7)), true),
                AttendanceStatus.EXCUSED);
        Long absent =
                enrollEnded("결석 1번", StudyKind.STUDY, now.minus(DAY), ParticipantStatus.COMPLETED);
        StudyParticipant absentMe = participant(MEMBER_ID, absent);
        attend(
                absentMe,
                meeting(absentMe, now.minus(DAY.multipliedBy(14)), true),
                AttendanceStatus.PRESENT);
        attend(
                absentMe,
                meeting(absentMe, now.minus(DAY.multipliedBy(7)), true),
                AttendanceStatus.ABSENT);

        List<Map<String, Object>> items = items(MEMBER_ID);

        assertThat(item(items, clean))
                .containsEntry("relation", "COMPLETED")
                .containsEntry("finished", true);
        assertThat(item(items, absent))
                .containsEntry("relation", "COMPLETED")
                .containsEntry("finished", false);
    }

    @Test
    @DisplayName("성공 - 디스코드가 열지 않은 회차도 예정 시각이 지나면 그 결석을 센다")
    void countsAbsenceInMeetingNotOpenedOnDiscord() {
        Long ended =
                enrollEnded(
                        "디스코드 없이 결석", StudyKind.STUDY, now.minus(DAY), ParticipantStatus.COMPLETED);
        StudyParticipant me = participant(MEMBER_ID, ended);
        attend(me, meeting(me, now.minus(DAY.multipliedBy(14)), false), AttendanceStatus.PRESENT);
        attend(me, meeting(me, now.minus(DAY.multipliedBy(7)), false), AttendanceStatus.ABSENT);

        assertThat(item(items(MEMBER_ID), ended))
                .containsEntry("relation", "COMPLETED")
                .containsEntry("finished", false);
    }

    @Test
    @DisplayName("성공 - 종료일 뒤에 잡힌 회차와 시작 전 회차에 미리 깔린 결석은 세지 않는다")
    void ignoresAbsenceOutsideStudyPeriod() {
        Instant endAt = now.minus(DAY.multipliedBy(3));
        Long ended = enrollEnded("종료일 뒤 회차", StudyKind.STUDY, endAt, ParticipantStatus.COMPLETED);
        StudyParticipant me = participant(MEMBER_ID, ended);
        attend(me, meeting(me, endAt.minus(DAY.multipliedBy(7)), true), AttendanceStatus.PRESENT);
        // 종료일 뒤 회차 — 열리지 않은 것, 디스코드가 연 것, 아직 오지 않은 것
        attend(me, meeting(me, endAt.plus(DAY), false), AttendanceStatus.ABSENT);
        attend(me, meeting(me, endAt.plus(DAY.multipliedBy(2)), true), AttendanceStatus.ABSENT);
        attend(me, meeting(me, now.plus(DAY), false), AttendanceStatus.ABSENT);
        Long noEndAt = enrollEnded("종료일 없음", StudyKind.STUDY, null, ParticipantStatus.COMPLETED);
        StudyParticipant noEndMe = participant(MEMBER_ID, noEndAt);
        attend(
                noEndMe,
                meeting(noEndMe, now.minus(DAY.multipliedBy(7)), true),
                AttendanceStatus.PRESENT);
        attend(noEndMe, meeting(noEndMe, now.plus(DAY), false), AttendanceStatus.ABSENT);

        List<Map<String, Object>> items = items(MEMBER_ID);

        assertThat(item(items, ended)).containsEntry("finished", true);
        assertThat(item(items, noEndAt)).containsEntry("finished", true);
    }

    @Test
    @DisplayName("성공 - 클럽은 완료하면 결석이 있어도 완주이고, 완료가 아니면 결석이 없어도 완주가 아니다")
    void clubFinishesOnCompletionOnly() {
        Long club = enrollEnded("클럽", StudyKind.CLUB, now.minus(DAY), ParticipantStatus.COMPLETED);
        StudyParticipant clubMe = participant(MEMBER_ID, club);
        attend(
                clubMe,
                meeting(clubMe, now.minus(DAY.multipliedBy(7)), true),
                AttendanceStatus.ABSENT);
        Long withdrawnClub =
                enrollEnded("중단한 클럽", StudyKind.CLUB, now.minus(DAY), ParticipantStatus.WITHDRAWN);

        List<Map<String, Object>> items = items(MEMBER_ID);

        assertThat(item(items, club)).containsEntry("finished", true);
        assertThat(item(items, withdrawnClub)).containsEntry("finished", false);
    }

    @Test
    @DisplayName("성공 - 반을 옮겼으면 옛 반 회차의 결석도 센다")
    void countsAbsenceInPreviousGroup() {
        Long studyId =
                enrollEnded("반 이동", StudyKind.STUDY, now.minus(DAY), ParticipantStatus.COMPLETED);
        StudyParticipant me = participant(MEMBER_ID, studyId);
        StudyGroup previous =
                studyGroupRepository.save(
                        new StudyGroup(
                                studyId,
                                "월요일반",
                                now.minus(DAY.multipliedBy(60)),
                                "Asia/Seoul",
                                10));
        Long previousMeeting =
                studyMeetingRepository
                        .save(
                                new StudyMeeting(
                                        previous.getId(),
                                        now.minus(DAY.multipliedBy(30)),
                                        now.minus(DAY.multipliedBy(30)),
                                        null))
                        .getId();
        studyAttendanceRepository.save(
                StudyAttendance.builder()
                        .accountId(MEMBER_ID)
                        .studyId(studyId)
                        .studyGroupId(previous.getId())
                        .studyMeetingId(previousMeeting)
                        .status(AttendanceStatus.ABSENT)
                        .build());
        attend(me, meeting(me, now.minus(DAY.multipliedBy(7)), true), AttendanceStatus.PRESENT);

        assertThat(item(items(MEMBER_ID), studyId)).containsEntry("finished", false);
    }

    // ── helpers ──────────────────────────────────────────────────────────────

    /** 끝난 스터디 · 반 · MEMBER_ID 명부 한 줄. 60일 전에 시작했고 그때 편입했다. 종료일은 null 이면 없다. */
    private Long enrollEnded(
            String title, StudyKind kind, Instant endAt, ParticipantStatus status) {
        Instant startAt = now.minus(DAY.multipliedBy(60));
        StudyProgram program =
                studyProgramRepository.save(
                        StudyProgram.builder().title(title).studyKind(kind).build());
        Study study =
                studyRepository.save(
                        Study.builder()
                                .programId(program.getId())
                                .title(title)
                                .oneLineSummary("소개")
                                .category(StudyCategory.SOFTWARE)
                                .status(StudyStatus.ENDED)
                                .startAt(startAt)
                                .endAt(endAt)
                                .build());
        StudyGroup group =
                studyGroupRepository.save(
                        new StudyGroup(study.getId(), "수요일반", startAt, "Asia/Seoul", 10));
        studyParticipantRepository.save(
                StudyParticipant.builder()
                        .accountId(MEMBER_ID)
                        .studyId(study.getId())
                        .studyGroupId(group.getId())
                        .status(status)
                        .participantRole(ParticipantRole.MEMBER)
                        .joinedAt(startAt)
                        .build());
        return study.getId();
    }

    /** 스터디 · 반 · MEMBER_ID 명부 한 줄. 명부 편입은 10일 전. */
    private Long enroll(String title, Instant startAt, ParticipantStatus status) {
        return enroll(title, startAt, status, null);
    }

    private Long enroll(String title, Instant startAt, ParticipantStatus status, Long createdBy) {
        Study study = createStudy(title, startAt, createdBy);
        StudyGroup group =
                studyGroupRepository.save(
                        new StudyGroup(study.getId(), "수요일반", startAt, "Asia/Seoul", 10));
        studyParticipantRepository.save(
                StudyParticipant.builder()
                        .accountId(MEMBER_ID)
                        .studyId(study.getId())
                        .studyGroupId(group.getId())
                        .status(status)
                        .participantRole(ParticipantRole.MEMBER)
                        .joinedAt(now.minus(DAY.multipliedBy(10)))
                        .build());
        return study.getId();
    }

    private Study createStudy(String title, Instant startAt, Long createdBy) {
        // 종류는 프로그램이 갖는다 — 응답의 studyKind 가 여기서 온다
        StudyProgram program =
                studyProgramRepository.save(
                        StudyProgram.builder().title(title).studyKind(StudyKind.STUDY).build());
        Study study =
                studyRepository.save(
                        Study.builder()
                                .programId(program.getId())
                                .title(title)
                                .oneLineSummary("소개")
                                .category(StudyCategory.SOFTWARE)
                                .status(StudyStatus.ONGOING)
                                .startAt(startAt)
                                .discordChannelUrl(DISCORD_URL)
                                .driveUrl(DRIVE_URL)
                                .createdBy(createdBy)
                                .ownerCaptainId(createdBy)
                                .build());
        return study;
    }

    private StudyParticipant participant(Long accountId, Long studyId) {
        return studyParticipantRepository.findByAccountId(accountId).stream()
                .filter(p -> p.getStudyId().equals(studyId))
                .findFirst()
                .orElseThrow();
    }

    private Long meeting(StudyParticipant p, Instant scheduledAt, boolean held) {
        return studyMeetingRepository
                .save(
                        new StudyMeeting(
                                p.getStudyGroupId(),
                                scheduledAt,
                                held ? scheduledAt : null,
                                held ? scheduledAt.plus(Duration.ofHours(2)) : null))
                .getId();
    }

    private void attend(StudyParticipant p, Long meetingId, AttendanceStatus status) {
        studyAttendanceRepository.save(
                StudyAttendance.builder()
                        .accountId(p.getAccountId())
                        .studyId(p.getStudyId())
                        .studyGroupId(p.getStudyGroupId())
                        .studyMeetingId(meetingId)
                        .status(status)
                        .build());
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> items(Long accountId) {
        HttpHeaders headers = new HttpHeaders();
        String email = accountRepository.findById(accountId).orElseThrow().getEmail();
        headers.setBearerAuth(jwtService.issueAccess(String.valueOf(accountId), email));
        ResponseEntity<Map> response =
                rest.exchange(
                        "/api/me/studies", HttpMethod.GET, new HttpEntity<>(headers), Map.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        return (List<Map<String, Object>>) response.getBody().get("items");
    }

    private static Map<String, Object> item(List<Map<String, Object>> items, Long studyId) {
        return items.stream()
                .filter(i -> ((Number) i.get("studyId")).longValue() == studyId)
                .findFirst()
                .orElseThrow();
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> meetings(Map<String, Object> study) {
        return (List<Map<String, Object>>) study.get("meetings");
    }

    private static Map<String, Object> meeting(List<Map<String, Object>> meetings, Long id) {
        return meetings.stream()
                .filter(m -> ((Number) m.get("meetingId")).longValue() == id)
                .findFirst()
                .orElseThrow();
    }

    private void insertAccountIfAbsent(Long id) {
        if (accountRepository.findById(id).isPresent()) {
            return;
        }
        Timestamp ts = Timestamp.from(Instant.now());
        jdbcTemplate.update(
                "INSERT INTO ACCOUNT (ID, EMAIL, NICKNAME, SYSTEM_ROLE, TIME_ZONE,"
                        + " ONBOARDING_COMPLETED_AT, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                id,
                "my-studies-" + id + "@example.test",
                "my_studies_" + id,
                SystemRole.MEMBER.name(),
                "Asia/Seoul",
                ts,
                ts,
                ts);
    }
}
