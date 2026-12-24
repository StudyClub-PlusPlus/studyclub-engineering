package com.studyclub.api.attendance;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.studyclub.api.auth.JwtService;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.attendance.AttendanceStatus;
import com.studyclub.domain.attendance.StudyAttendance;
import com.studyclub.domain.attendance.StudyAttendanceRepository;
import com.studyclub.domain.audit.AdminAuditAction;
import com.studyclub.domain.audit.AdminAuditLog;
import com.studyclub.domain.audit.AdminAuditLogRepository;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.participant.StudyParticipantWithdrawn;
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
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * 백오피스 출석부 — {@code /api/admin/studies/{studyId}/attendances} 조회와 저장의 참여 중단
 * (specs/attendance/spec.md · specs/study-participant/spec.md 「백오피스 경로」, 2026-10-23 기획 결정).
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
class AdminAttendanceIntegrationTest {

    private static final Long OWNER_ID = 3201L; // 담당 캡틴 (STUDY.OWNER_CAPTAIN_ID)
    private static final Long OTHER_CAPTAIN_ID = 3202L; // 담당이 아닌 캡틴
    private static final Long NAV_A_ID = 3203L;
    private static final Long CREW_1_ID = 3204L;
    private static final Long CREW_B_ID = 3205L;
    private static final Long NAV_B_ID = 3206L;

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwt;
    @Autowired AccountRepository accountRepository;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired AdminWithdrawnEvents events;

    @Autowired StudyProgramRepository studyProgramRepo;
    @Autowired StudyRepository studyRepo;
    @Autowired StudyGroupRepository studyGroupRepo;
    @Autowired StudyMeetingRepository studyMeetingRepo;
    @Autowired StudyParticipantRepository studyParticipantRepo;
    @Autowired StudyAttendanceRepository studyAttendanceRepo;
    @Autowired AdminAuditLogRepository auditLogRepo;

    private Long programId;
    private Study study;
    private StudyGroup groupA;
    private StudyGroup groupB;
    private StudyMeeting meeting;
    private StudyParticipant navA;
    private StudyParticipant crew1;
    private StudyParticipant crewB;
    private StudyParticipant navB;

    @BeforeEach
    void setUp() {
        events.received.clear();
        auditLogRepo.deleteAll();
        studyAttendanceRepo.deleteAll();
        studyParticipantRepo.deleteAll();
        studyMeetingRepo.deleteAll();
        studyGroupRepo.deleteAll();
        studyRepo.deleteAll();
        studyProgramRepo.deleteAll();

        insertAccountIfAbsent(OWNER_ID, "담당캡틴", "owner@admin-att-test.com", SystemRole.ADMIN);
        insertAccountIfAbsent(
                OTHER_CAPTAIN_ID, "다른캡틴", "other@admin-att-test.com", SystemRole.ADMIN);
        insertAccountIfAbsent(NAV_A_ID, "네비A", "nav-a@admin-att-test.com", SystemRole.MEMBER);
        insertAccountIfAbsent(CREW_1_ID, "크루1", "crew1@admin-att-test.com", SystemRole.MEMBER);
        insertAccountIfAbsent(CREW_B_ID, "크루B", "crew-b@admin-att-test.com", SystemRole.MEMBER);
        insertAccountIfAbsent(NAV_B_ID, "네비B", "nav-b@admin-att-test.com", SystemRole.MEMBER);

        programId =
                studyProgramRepo
                        .save(
                                StudyProgram.builder()
                                        .title("백오피스 출석 테스트 프로그램")
                                        .studyKind(StudyKind.STUDY)
                                        .build())
                        .getId();
        study = saveStudy();

        groupA =
                studyGroupRepo.save(
                        new StudyGroup(study.getId(), "A반", Instant.now(), "Asia/Seoul", 10));
        groupB =
                studyGroupRepo.save(
                        new StudyGroup(study.getId(), "B반", Instant.now(), "Asia/Seoul", 10));

        navA = saveParticipant(NAV_A_ID, groupA, ParticipantRole.LEADER);
        crew1 = saveParticipant(CREW_1_ID, groupA, ParticipantRole.MEMBER);
        crewB = saveParticipant(CREW_B_ID, groupB, ParticipantRole.MEMBER);
        navB = saveParticipant(NAV_B_ID, groupB, ParticipantRole.LEADER);

        meeting =
                studyMeetingRepo.save(
                        new StudyMeeting(
                                groupA.getId(),
                                Instant.now().minus(7, ChronoUnit.DAYS),
                                null,
                                null));
        studyAttendanceRepo.save(
                StudyAttendance.builder()
                        .accountId(CREW_1_ID)
                        .studyId(study.getId())
                        .studyGroupId(groupA.getId())
                        .studyMeetingId(meeting.getId())
                        .status(AttendanceStatus.PRESENT)
                        .build());
    }

    // ── 조회 ────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("조회 성공 - 운영진 명단은 참여를 중단한 연동 회원의 서버 별명도 기존 정책대로 내려준다")
    void adminRosterKeepsServerNicknameOfWithdrawnMember() {
        jdbcTemplate.update(
                "UPDATE ACCOUNT SET DISCORD_NICKNAME = '크루/BE/서울', DISCORD_ID = '55500001' WHERE ID = ?",
                CREW_1_ID);
        withdraw(crew1);

        var response =
                rest.exchange(
                        "/api/admin/studies/{studyId}/attendances"
                                + "?studyGroupId={groupId}&includeWithdrawn=true",
                        HttpMethod.GET,
                        authenticatedRequest(null, OTHER_CAPTAIN_ID),
                        Map.class,
                        study.getId(),
                        groupA.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map<?, ?> row =
                findParticipant((List<?>) response.getBody().get("participants"), crew1.getId());
        assertThat(row.get("participantStatus")).isEqualTo("WITHDRAWN");
        assertThat(row.get("discordNickname")).isEqualTo("크루/BE/서울");
    }

    @Test
    @DisplayName("조회 성공 - 캡틴은 참여하지 않은 분반의 명부도 본다")
    void captainGetsRoster() {
        var response = get(groupA.getId(), OTHER_CAPTAIN_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map<?, ?> summary = (Map<?, ?>) response.getBody().get("study");
        assertThat(summary.get("participantCount")).isEqualTo(2);
        assertThat(summary.get("totalMeetings")).isEqualTo(1);
        List<?> participants = (List<?>) response.getBody().get("participants");
        assertThat(participants).hasSize(2);
        Map<?, ?> row = findParticipant(participants, crew1.getId());
        assertThat(row.get("participantRole")).isEqualTo("MEMBER");
        assertThat(((Map<?, ?>) ((List<?>) row.get("attendances")).get(0)).get("status"))
                .isEqualTo("PRESENT");
    }

    @Test
    @DisplayName("조회 실패 - 로그인 안 함 → 401")
    void getUnauthenticated() {
        var response =
                rest.exchange(
                        "/api/admin/studies/{studyId}/attendances?studyGroupId={groupId}",
                        HttpMethod.GET,
                        HttpEntity.EMPTY,
                        Map.class,
                        study.getId(),
                        groupA.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    @DisplayName("조회 실패 - 캡틴이 아니면 그 분반 네비게이터도 403")
    void getNavigatorForbidden() {
        assertError(get(groupA.getId(), NAV_A_ID), HttpStatus.FORBIDDEN, "FORBIDDEN");
    }

    @Test
    @DisplayName("조회 실패 - 없는 분반 → 404")
    void getUnknownGroup() {
        assertError(get(999_999L, OWNER_ID), HttpStatus.NOT_FOUND, "NOT_FOUND");
    }

    @Test
    @DisplayName("조회 실패 - 다른 스터디의 분반 → 400")
    void getGroupOfAnotherStudy() {
        Study other = saveStudy();
        StudyGroup otherGroup =
                studyGroupRepo.save(
                        new StudyGroup(other.getId(), "다른반", Instant.now(), "Asia/Seoul", 10));

        assertError(get(otherGroup.getId(), OWNER_ID), HttpStatus.BAD_REQUEST, "INVALID_INPUT");
    }

    // ── 스터디 출석률 요약 ────────────────────────────────────────────────────

    @Test
    @DisplayName("요약 성공 - 모든 반을 가중평균한다 (킥오프·휴가 제외, 하차 전 결석은 산입)")
    void summaryWeightsAcrossGroups() {
        // A반: crew1 출석(setUp) · navA 휴가(분모 제외) · 킥오프 반 결석(출석률 제외)
        saveAttendance(NAV_A_ID, groupA, meeting, AttendanceStatus.EXCUSED);
        StudyGroup kickoffGroup = studyGroupRepo.save(StudyGroup.createKickoff(study.getId()));
        StudyMeeting kickoffA =
                studyMeetingRepo.save(
                        new StudyMeeting(
                                kickoffGroup.getId(),
                                Instant.now().minus(14, ChronoUnit.DAYS),
                                null,
                                null));
        saveAttendance(CREW_1_ID, kickoffGroup, kickoffA, AttendanceStatus.ABSENT);
        // B반: crewB 지각 · navB 결석 후 하차 → 떠나기 전 결석은 그대로 센다
        StudyMeeting meetingB =
                studyMeetingRepo.save(
                        new StudyMeeting(
                                groupB.getId(),
                                Instant.now().minus(7, ChronoUnit.DAYS),
                                null,
                                null));
        saveAttendance(CREW_B_ID, groupB, meetingB, AttendanceStatus.LATE);
        saveAttendance(NAV_B_ID, groupB, meetingB, AttendanceStatus.ABSENT);
        navB.markWithdrawn(Instant.now().minus(3, ChronoUnit.DAYS));
        studyParticipantRepo.save(navB);

        var response = getSummary(study.getId(), OTHER_CAPTAIN_ID);

        // (1 + 0.5 + 0) / 3 = 0.5 — 반별 평균(A 1.0 · B 0.25)의 단순 평균 0.625 가 아니다
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(((Number) response.getBody().get("attendanceRate")).doubleValue())
                .isCloseTo(0.5, within(1e-9));
    }

    @Test
    @DisplayName("요약 성공 - 체크된 회차가 없으면 null")
    void summaryNullWithoutCheckedMeetings() {
        studyAttendanceRepo.deleteAll();

        var response = getSummary(study.getId(), OWNER_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).containsEntry("attendanceRate", null);
    }

    @Test
    @DisplayName("요약 실패 - 캡틴이 아니면 403")
    void summaryNavigatorForbidden() {
        assertError(getSummary(study.getId(), NAV_A_ID), HttpStatus.FORBIDDEN, "FORBIDDEN");
    }

    @Test
    @DisplayName("요약 실패 - 없는 스터디 → 404")
    void summaryUnknownStudy() {
        assertError(getSummary(999_999L, OWNER_ID), HttpStatus.NOT_FOUND, "NOT_FOUND");
    }

    // ── 저장 + 참여 중단 ──────────────────────────────────────────────────────

    @Test
    @DisplayName("담당 캡틴 - 크루 · 네비게이터를 한 번에 중단하고, 다른 분반 행도 된다. 감사 로그 · 이벤트가 남는다")
    void ownerWithdrawsCrewAndNavigator() {
        var response =
                post(
                        body(
                                groupA,
                                List.of(update(meeting, crew1, "LATE")),
                                List.of(crew1.getId(), navA.getId(), navB.getId())),
                        OWNER_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(studyAttendanceRepo.findAll())
                .singleElement()
                .satisfies(a -> assertThat(a.getStatus()).isEqualTo(AttendanceStatus.LATE));
        for (StudyParticipant p : List.of(crew1, navA, navB)) {
            StudyParticipant reloaded = studyParticipantRepo.findById(p.getId()).orElseThrow();
            assertThat(reloaded.getStatus()).isEqualTo(ParticipantStatus.WITHDRAWN);
            assertThat(reloaded.getLeftAt()).isNotNull();
        }

        List<AdminAuditLog> logs = auditLogRepo.findAll();
        assertThat(logs).hasSize(3);
        assertThat(logs)
                .allSatisfy(
                        log -> {
                            assertThat(log.getAction()).isEqualTo(AdminAuditAction.WITHDRAW);
                            assertThat(log.getActorAccountId()).isEqualTo(OWNER_ID);
                        });

        List<StudyParticipantWithdrawn> published = List.copyOf(events.received);
        assertThat(published).hasSize(3);
        assertThat(published)
                .filteredOn(e -> e.participantRole() == ParticipantRole.LEADER)
                .hasSize(2);
    }

    @Test
    @DisplayName("STUDY.OWNER_CAPTAIN_ID 가 NULL 이면 캡틴 누구나 담당 — 네비게이터를 중단한다")
    void anyCaptainWhenCreatedByNull() {
        jdbcTemplate.update("UPDATE STUDY SET OWNER_CAPTAIN_ID = NULL WHERE ID = ?", study.getId());

        var response = post(body(groupA, List.of(), List.of(navA.getId())), OTHER_CAPTAIN_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(statusOf(navA)).isEqualTo(ParticipantStatus.WITHDRAWN);
    }

    @Test
    @DisplayName("담당이 아닌 캡틴 - 출석만이면 204")
    void otherCaptainUpdatesOnly() {
        var response =
                post(
                        body(groupA, List.of(update(meeting, crew1, "ABSENT")), null),
                        OTHER_CAPTAIN_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(studyAttendanceRepo.findAll().get(0).getStatus())
                .isEqualTo(AttendanceStatus.ABSENT);
        assertThat(statusOf(crew1)).isEqualTo(ParticipantStatus.ACTIVE);
    }

    @Test
    @DisplayName("담당이 아닌 캡틴 - 중단이 있으면 403 이고 같은 요청의 출석도 반영되지 않는다")
    void otherCaptainWithdrawalForbidden() {
        var response =
                post(
                        body(
                                groupA,
                                List.of(update(meeting, crew1, "ABSENT")),
                                List.of(crew1.getId())),
                        OTHER_CAPTAIN_ID);

        assertError(response, HttpStatus.FORBIDDEN, "FORBIDDEN");
        assertThat(studyAttendanceRepo.findAll().get(0).getStatus())
                .isEqualTo(AttendanceStatus.PRESENT);
        assertThat(statusOf(crew1)).isEqualTo(ParticipantStatus.ACTIVE);
        assertThat(auditLogRepo.findAll()).isEmpty();
    }

    @Test
    @DisplayName("담당 캡틴 - 자기 명부 행 → 400 CANNOT_WITHDRAW_SELF")
    void ownerCannotWithdrawSelf() {
        StudyParticipant ownerRow = saveParticipant(OWNER_ID, groupA, ParticipantRole.MEMBER);

        assertError(
                post(body(groupA, List.of(), List.of(ownerRow.getId())), OWNER_ID),
                HttpStatus.BAD_REQUEST,
                "CANNOT_WITHDRAW_SELF");
    }

    @Test
    @DisplayName("탈퇴한 행 → 409 PARTICIPANT_NOT_ACTIVE")
    void deletedRow() {
        navA.markDeletedDueToAccountDeletion(Instant.now());
        studyParticipantRepo.save(navA);

        assertError(
                post(body(groupA, List.of(), List.of(navA.getId())), OWNER_ID),
                HttpStatus.CONFLICT,
                "PARTICIPANT_NOT_ACTIVE");
    }

    @Test
    @DisplayName("끝난 스터디 → 409 STUDY_ENDED")
    void endedStudy() {
        jdbcTemplate.update("UPDATE STUDY SET STATUS = 'ENDED' WHERE ID = ?", study.getId());

        assertError(
                post(body(groupA, List.of(), List.of(crew1.getId())), OWNER_ID),
                HttpStatus.CONFLICT,
                "STUDY_ENDED");
    }

    @Test
    @DisplayName("다른 스터디의 명부 행 → 400")
    void rowOfAnotherStudy() {
        Study other = saveStudy();
        StudyGroup otherGroup =
                studyGroupRepo.save(
                        new StudyGroup(other.getId(), "다른반", Instant.now(), "Asia/Seoul", 10));
        StudyParticipant stranger = saveParticipant(CREW_1_ID, otherGroup, ParticipantRole.MEMBER);

        assertError(
                post(body(groupA, List.of(), List.of(stranger.getId())), OWNER_ID),
                HttpStatus.BAD_REQUEST,
                "INVALID_INPUT");
    }

    @Test
    @DisplayName("사용자 사이트 경로는 그대로 - 담당 캡틴도 네비게이터는 중단하지 못한다 → 403")
    void sitePathStillForbidsNavigatorTarget() {
        var response =
                rest.exchange(
                        "/api/me/studies/{studyId}/attendances",
                        HttpMethod.POST,
                        authenticatedRequest(
                                body(groupA, List.of(), List.of(navA.getId())), OWNER_ID),
                        Map.class,
                        study.getId());

        assertError(response, HttpStatus.FORBIDDEN, "FORBIDDEN");
        assertThat(statusOf(navA)).isEqualTo(ParticipantStatus.ACTIVE);
    }

    @Test
    @DisplayName("백오피스에서 중단된 네비게이터는 역할이 LEADER 로 남아도 사이트 운영 권한이 없다 → 출석 저장 · 출석부 · 회차 추가 403")
    void withdrawnNavigatorLosesSitePermissions() {
        assertThat(post(body(groupA, List.of(), List.of(navA.getId())), OWNER_ID).getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
        StudyParticipant reloaded = studyParticipantRepo.findById(navA.getId()).orElseThrow();
        assertThat(reloaded.getStatus()).isEqualTo(ParticipantStatus.WITHDRAWN);
        // 중단 직전 역할은 남긴다 — withdrawn 이벤트가 싣고, DSC-06 네비게이터 role 회수가 쓴다
        assertThat(reloaded.getParticipantRole()).isEqualTo(ParticipantRole.LEADER);

        var save =
                rest.exchange(
                        "/api/me/studies/{studyId}/attendances",
                        HttpMethod.POST,
                        authenticatedRequest(
                                body(groupA, List.of(update(meeting, crew1, "LATE")), null),
                                NAV_A_ID),
                        Map.class,
                        study.getId());
        assertError(save, HttpStatus.FORBIDDEN, "FORBIDDEN");

        var roster =
                rest.exchange(
                        "/api/me/studies/{studyId}/attendances?studyGroupId={groupId}",
                        HttpMethod.GET,
                        authenticatedRequest(null, NAV_A_ID),
                        Map.class,
                        study.getId(),
                        groupA.getId());
        assertError(roster, HttpStatus.FORBIDDEN, "FORBIDDEN");

        var addMeeting =
                rest.exchange(
                        "/api/studies/{studyId}/meetings",
                        HttpMethod.POST,
                        authenticatedRequest(
                                Map.of(
                                        "studyGroupId",
                                        groupA.getId(),
                                        "scheduledAts",
                                        List.of(
                                                Instant.now()
                                                        .plus(3, ChronoUnit.DAYS)
                                                        .truncatedTo(ChronoUnit.SECONDS)
                                                        .toString())),
                                NAV_A_ID),
                        Map.class,
                        study.getId());
        assertError(addMeeting, HttpStatus.FORBIDDEN, "FORBIDDEN");

        assertThat(studyAttendanceRepo.findAll())
                .singleElement()
                .satisfies(a -> assertThat(a.getStatus()).isEqualTo(AttendanceStatus.PRESENT));
    }

    // ── 참여 중단 취소 (클럽 기수) ──────────────────────────────────────────────

    @Test
    @DisplayName("중단 취소 - 담당 캡틴이 되살리면 중단 기간에 빠졌던 날이 출석률 분모에 다시 들어온다")
    void ownerUndoesWithdrawalAndGapDayCountsAgain() {
        makeClub();
        // crew1: 7일 전 출석(setUp) · 3일 전 결석, 5일 전에 중단 → 3일 전은 분모 밖
        StudyMeeting gapDay =
                studyMeetingRepo.save(
                        new StudyMeeting(
                                groupA.getId(),
                                Instant.now().minus(3, ChronoUnit.DAYS),
                                null,
                                null));
        saveAttendance(CREW_1_ID, groupA, gapDay, AttendanceStatus.ABSENT);
        withdraw(crew1);
        assertThat(rateOf(crew1)).isCloseTo(1.0, within(1e-9));

        var response = post(undoBody(groupA, crew1), OWNER_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        StudyParticipant reloaded = studyParticipantRepo.findById(crew1.getId()).orElseThrow();
        assertThat(reloaded.getStatus()).isEqualTo(ParticipantStatus.ACTIVE);
        assertThat(reloaded.getLeftAt()).isNull();
        assertThat(rateOf(crew1)).isCloseTo(0.5, within(1e-9));
    }

    @Test
    @DisplayName("중단 취소 - 담당이 아닌 캡틴 → 403, 중단은 그대로")
    void otherCaptainCannotUndoWithdrawal() {
        makeClub();
        withdraw(crew1);

        assertError(
                post(undoBody(groupA, crew1), OTHER_CAPTAIN_ID), HttpStatus.FORBIDDEN, "FORBIDDEN");
        assertThat(statusOf(crew1)).isEqualTo(ParticipantStatus.WITHDRAWN);
    }

    @Test
    @DisplayName("중단 취소 - 끝난 기수 → 409 STUDY_ENDED, 중단은 그대로")
    void undoWithdrawalOnEndedCohort() {
        makeClub();
        withdraw(crew1);
        endCohort();

        assertError(post(undoBody(groupA, crew1), OWNER_ID), HttpStatus.CONFLICT, "STUDY_ENDED");
        assertThat(statusOf(crew1)).isEqualTo(ParticipantStatus.WITHDRAWN);
    }

    @Test
    @DisplayName("중단 취소 - WITHDRAWN 이 아닌 행(탈퇴) → 400, 상태는 그대로")
    void undoWithdrawalOfNonWithdrawnRow() {
        makeClub();
        crew1.markDeletedDueToAccountDeletion(Instant.now());
        studyParticipantRepo.save(crew1);

        assertError(
                post(undoBody(groupA, crew1), OWNER_ID), HttpStatus.BAD_REQUEST, "INVALID_INPUT");
        assertThat(statusOf(crew1)).isEqualTo(ParticipantStatus.DELETED);
    }

    @Test
    @DisplayName("중단 취소 - 다른 기수의 명부 행 → 400, 중단은 그대로")
    void undoWithdrawalOfRowOfAnotherCohort() {
        makeClub();
        Study other = saveStudy();
        StudyGroup otherGroup =
                studyGroupRepo.save(
                        new StudyGroup(other.getId(), "다른반", Instant.now(), "Asia/Seoul", 10));
        StudyParticipant stranger = saveParticipant(CREW_1_ID, otherGroup, ParticipantRole.MEMBER);
        withdraw(stranger);

        assertError(
                post(undoBody(groupA, stranger), OWNER_ID),
                HttpStatus.BAD_REQUEST,
                "INVALID_INPUT");
        assertThat(statusOf(stranger)).isEqualTo(ParticipantStatus.WITHDRAWN);
    }

    @Test
    @DisplayName("중단 취소 - 클럽이 아닌 스터디 → 400")
    void undoWithdrawalOnNonClubStudy() {
        withdraw(crew1);

        assertError(
                post(undoBody(groupA, crew1), OWNER_ID), HttpStatus.BAD_REQUEST, "INVALID_INPUT");
        assertThat(statusOf(crew1)).isEqualTo(ParticipantStatus.WITHDRAWN);
    }

    /** 요청은 서버 스레드에서 처리되므로 커밋 뒤 구독자 하나를 붙여 실제 구독자와 같은 시점에 받는다. */
    @TestConfiguration
    static class EventCapture {
        @Bean
        AdminWithdrawnEvents adminWithdrawnEvents() {
            return new AdminWithdrawnEvents();
        }
    }

    static class AdminWithdrawnEvents {
        final List<StudyParticipantWithdrawn> received = new CopyOnWriteArrayList<>();

        @TransactionalEventListener
        void on(StudyParticipantWithdrawn event) {
            received.add(event);
        }
    }

    // ── helpers ──────────────────────────────────────────────────────────────

    private Study saveStudy() {
        return studyRepo.save(
                Study.builder()
                        .programId(programId)
                        .title("백오피스 출석 테스트 스터디")
                        .oneLineSummary("테스트용")
                        .category(StudyCategory.ALGORITHM)
                        .description("설명")
                        .status(StudyStatus.ONGOING)
                        .startAt(Instant.now().minus(30, ChronoUnit.DAYS))
                        .createdBy(OWNER_ID)
                        .ownerCaptainId(OWNER_ID)
                        .build());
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
                        .joinedAt(Instant.now().minus(21, ChronoUnit.DAYS))
                        .build());
    }

    private ParticipantStatus statusOf(StudyParticipant participant) {
        return studyParticipantRepo.findById(participant.getId()).orElseThrow().getStatus();
    }

    private void makeClub() {
        jdbcTemplate.update("UPDATE STUDY_PROGRAM SET STUDY_KIND = 'CLUB' WHERE ID = ?", programId);
    }

    private void endCohort() {
        jdbcTemplate.update(
                "UPDATE STUDY SET END_AT = ? WHERE ID = ?",
                Timestamp.from(Instant.now().minus(1, ChronoUnit.DAYS)),
                study.getId());
    }

    private void withdraw(StudyParticipant participant) {
        participant.markWithdrawn(Instant.now().minus(5, ChronoUnit.DAYS));
        studyParticipantRepo.save(participant);
    }

    private double rateOf(StudyParticipant participant) {
        var response =
                rest.exchange(
                        "/api/admin/studies/{studyId}/attendances"
                                + "?studyGroupId={groupId}&includeWithdrawn=true",
                        HttpMethod.GET,
                        authenticatedRequest(null, OWNER_ID),
                        Map.class,
                        study.getId(),
                        participant.getStudyGroupId());
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        List<?> participants = (List<?>) response.getBody().get("participants");
        return ((Number) findParticipant(participants, participant.getId()).get("attendanceRate"))
                .doubleValue();
    }

    private static Map<?, ?> findParticipant(List<?> participants, Long participantId) {
        return participants.stream()
                .map(p -> (Map<?, ?>) p)
                .filter(
                        p ->
                                participantId.intValue()
                                        == ((Number) p.get("participantId")).intValue())
                .findFirst()
                .orElseThrow();
    }

    private static Map<String, Object> update(
            StudyMeeting meeting, StudyParticipant p, String status) {
        return Map.of("meetingId", meeting.getId(), "participantId", p.getId(), "status", status);
    }

    private static Map<String, Object> body(
            StudyGroup group, List<Map<String, Object>> updates, List<Long> withdrawals) {
        Map<String, Object> body = new HashMap<>();
        body.put("studyGroupId", group.getId());
        body.put("updates", updates);
        if (withdrawals != null) {
            body.put("withdrawals", withdrawals);
        }
        return body;
    }

    private static Map<String, Object> undoBody(StudyGroup group, StudyParticipant target) {
        return Map.of("studyGroupId", group.getId(), "undoWithdrawals", List.of(target.getId()));
    }

    private void saveAttendance(
            Long accountId, StudyGroup group, StudyMeeting meeting, AttendanceStatus status) {
        studyAttendanceRepo.save(
                StudyAttendance.builder()
                        .accountId(accountId)
                        .studyId(group.getStudyId())
                        .studyGroupId(group.getId())
                        .studyMeetingId(meeting.getId())
                        .status(status)
                        .build());
    }

    @SuppressWarnings("rawtypes")
    private ResponseEntity<Map> getSummary(Long studyId, Long callerAccountId) {
        return rest.exchange(
                "/api/admin/studies/{studyId}/attendances/summary",
                HttpMethod.GET,
                authenticatedRequest(null, callerAccountId),
                Map.class,
                studyId);
    }

    @SuppressWarnings("rawtypes")
    private ResponseEntity<Map> get(Long groupId, Long callerAccountId) {
        return rest.exchange(
                "/api/admin/studies/{studyId}/attendances?studyGroupId={groupId}",
                HttpMethod.GET,
                authenticatedRequest(null, callerAccountId),
                Map.class,
                study.getId(),
                groupId);
    }

    @SuppressWarnings("rawtypes")
    private ResponseEntity<Map> post(Object body, Long callerAccountId) {
        return rest.exchange(
                "/api/admin/studies/{studyId}/attendances",
                HttpMethod.POST,
                authenticatedRequest(body, callerAccountId),
                Map.class,
                study.getId());
    }

    @SuppressWarnings("rawtypes")
    private static void assertError(
            ResponseEntity<Map> response, HttpStatus status, String errorCode) {
        assertThat(response.getStatusCode()).isEqualTo(status);
        assertThat(response.getBody()).containsEntry("errorCode", errorCode);
    }

    private HttpEntity<Object> authenticatedRequest(Object body, Long accountId) {
        String email = accountRepository.findById(accountId).orElseThrow().getEmail();
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(jwt.issueAccess(String.valueOf(accountId), email));
        headers.setContentType(MediaType.APPLICATION_JSON);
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
