package com.studyclub.api.studygroup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.studyclub.api.auth.JwtService;
import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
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
import java.time.LocalTime;
import java.time.ZoneId;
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
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 반 수정 ({@code PATCH /api/admin/studies/{studyId}/groups/{groupId}}) — specs/study-group/spec.md.
 * 이름 · 요일 · 시간대를 각각 독립적으로 보낼 수 있다(보낸 필드만 반영).
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
class AdminStudyGroupUpdateIntegrationTest {
    private static final Long ACTOR = 9_001L;

    private static final Long ADMIN_ID = 8605L;
    private static final Long MEMBER_ID = 8606L;
    private static final long MISSING_ID = 999_999_995L;
    private static final String URL = "/api/admin/studies/{studyId}/groups/{groupId}";

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwt;
    @Autowired AccountRepository accountRepository;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired StudyProgramRepository studyProgramRepo;
    @Autowired StudyRepository studyRepo;
    @Autowired StudyGroupRepository studyGroupRepo;
    @Autowired StudyMeetingRepository studyMeetingRepo;
    @Autowired AdminStudyGroupService adminStudyGroupService;
    @Autowired TransactionTemplate transactionTemplate;

    private Study study;
    private StudyGroup group;

    @BeforeEach
    void setUp() {
        rest.getRestTemplate().setRequestFactory(new JdkClientHttpRequestFactory());
        insertAccountIfAbsent(ADMIN_ID, "수정캡틴", "admin@group-update-test.com", SystemRole.ADMIN);
        insertAccountIfAbsent(MEMBER_ID, "수정크루", "member@group-update-test.com", SystemRole.MEMBER);

        var program =
                studyProgramRepo.save(
                        StudyProgram.builder().title("수정 프로그램").studyKind(StudyKind.STUDY).build());
        study =
                studyRepo.save(
                        Study.builder()
                                .programId(program.getId())
                                .title("반 수정 테스트")
                                .oneLineSummary("테스트용")
                                .category(StudyCategory.ALGORITHM)
                                .description("설명")
                                .status(StudyStatus.DRAFT)
                                .createdBy(ADMIN_ID)
                                .ownerCaptainId(ADMIN_ID)
                                .build());
        group = studyGroupRepo.save(StudyGroup.create(study.getId(), "원래반"));
    }

    @Test
    @DisplayName("성공 - 이름을 바꾼다. 앞뒤 공백을 잘라 저장한다")
    void updatesName() {
        var response = patch(Map.of("name", "  새이름  "), ADMIN_ID, study.getId(), group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody())
                .containsEntry("groupId", group.getId().intValue())
                .containsEntry("name", "새이름");
        assertThat(studyGroupRepo.findById(group.getId()).orElseThrow().getName()).isEqualTo("새이름");
    }

    @Test
    @DisplayName("성공 - 같은 이름(대소문자 포함)으로 보내면 중복 검사 없이 그대로 200")
    void sameNameIsAllowed() {
        var response = patch(Map.of("name", "원래반"), ADMIN_ID, study.getId(), group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(studyGroupRepo.findById(group.getId()).orElseThrow().getName()).isEqualTo("원래반");
    }

    @Test
    @DisplayName("실패 - 같은 스터디의 다른 반과 이름이 겹치면 409 CONFLICT")
    void duplicateNameWithOtherGroup() {
        studyGroupRepo.save(StudyGroup.create(study.getId(), "B반"));

        var response = patch(Map.of("name", "B반"), ADMIN_ID, study.getId(), group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("errorCode", "CONFLICT");
        assertThat(studyGroupRepo.findById(group.getId()).orElseThrow().getName()).isEqualTo("원래반");
    }

    @Test
    @DisplayName("실패 - 이름이 공백뿐이거나 21자면 400 INVALID_INPUT")
    void invalidName() {
        var blank = patch(Map.of("name", "   "), ADMIN_ID, study.getId(), group.getId());
        assertThat(blank.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(blank.getBody()).containsEntry("errorCode", "INVALID_INPUT");

        var tooLong = patch(Map.of("name", "가".repeat(21)), ADMIN_ID, study.getId(), group.getId());
        assertThat(tooLong.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(tooLong.getBody()).containsEntry("errorCode", "INVALID_INPUT");

        assertThat(studyGroupRepo.findById(group.getId()).orElseThrow().getName()).isEqualTo("원래반");
    }

    @Test
    @DisplayName("실패 - 없는 반 → 404 NOT_FOUND")
    void missingGroup() {
        var response = patch(Map.of("name", "새이름"), ADMIN_ID, study.getId(), MISSING_ID);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(response.getBody()).containsEntry("errorCode", "NOT_FOUND");
    }

    @Test
    @DisplayName("성공 - 요일을 저장한다")
    void updatesDaysOfWeek() {
        var response =
                patch(
                        Map.of("daysOfWeek", List.of("mon", "wed")),
                        ADMIN_ID,
                        study.getId(),
                        group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).containsEntry("daysOfWeek", List.of("mon", "wed"));
        assertThat(studyGroupRepo.findById(group.getId()).orElseThrow().getDaysOfWeek())
                .isEqualTo(List.of("mon", "wed"));
    }

    @Test
    @DisplayName("성공 - daysOfWeek · timezone · startTime null 이면 기존 값 그대로")
    void nullFieldsAreIgnored() {
        group.changeDaysOfWeek(List.of("mon"));
        group.changeTimezone("Asia/Seoul");
        group.changeStartAt(
                LocalTime.parse("20:00")
                        .atDate(LocalDate.EPOCH)
                        .atZone(ZoneId.of("Asia/Seoul"))
                        .toInstant());
        studyGroupRepo.saveAndFlush(group);

        var body = new HashMap<String, Object>();
        body.put("daysOfWeek", null);
        body.put("timezone", null);
        body.put("startTime", null);
        var response = patch(body, ADMIN_ID, study.getId(), group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        var saved = studyGroupRepo.findById(group.getId()).orElseThrow();
        assertThat(saved.getDaysOfWeek()).isEqualTo(List.of("mon"));
        assertThat(saved.getTimezone()).isEqualTo("Asia/Seoul");
        assertThat(saved.getStartAt()).isNotNull();
    }

    @Test
    @DisplayName("실패 - 유효하지 않은 요일 값이면 400 INVALID_INPUT")
    void invalidDayOfWeek() {
        var response =
                patch(
                        Map.of("daysOfWeek", List.of("monday")),
                        ADMIN_ID,
                        study.getId(),
                        group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
    }

    @Test
    @DisplayName("실패 - 빈 요일 목록은 400 INVALID_INPUT")
    void emptyDaysOfWeek() {
        var response =
                patch(Map.of("daysOfWeek", List.of()), ADMIN_ID, study.getId(), group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
    }

    @Test
    @DisplayName("성공 - 시간대를 저장한다")
    void updatesTimezone() {
        var response =
                patch(
                        Map.of("timezone", "America/New_York"),
                        ADMIN_ID,
                        study.getId(),
                        group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).containsEntry("timezone", "America/New_York");
        assertThat(studyGroupRepo.findById(group.getId()).orElseThrow().getTimezone())
                .isEqualTo("America/New_York");
    }

    @Test
    @DisplayName("실패 - 오프셋만 있는 시간대 · 모르는 ID 면 400 INVALID_INPUT")
    void invalidTimezone() {
        for (String zone : List.of("+01:00", "GMT+1", "Not/AZone")) {
            var response = patch(Map.of("timezone", zone), ADMIN_ID, study.getId(), group.getId());

            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
            assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
        }
    }

    @Test
    @DisplayName("성공 - 네 개 목록 밖의 IANA(파리)도 받고, deprecated 링크는 정본 ID 로 저장한다")
    void acceptsAnyIanaTimezone() {
        assertThat(
                        patch(
                                        Map.of("timezone", "Europe/Paris"),
                                        ADMIN_ID,
                                        study.getId(),
                                        group.getId())
                                .getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(studyGroupRepo.findById(group.getId()).orElseThrow().getTimezone())
                .isEqualTo("Europe/Paris");

        patch(Map.of("timezone", "Asia/Calcutta"), ADMIN_ID, study.getId(), group.getId());
        assertThat(studyGroupRepo.findById(group.getId()).orElseThrow().getTimezone())
                .isEqualTo("Asia/Kolkata");
    }

    @Test
    @DisplayName("성공 - 이름·요일·시간대를 한 번에 바꾼다")
    void updatesAllFields() {
        var response =
                patch(
                        Map.of(
                                "name", "새이름",
                                "daysOfWeek", List.of("tue", "fri"),
                                "timezone", "America/Vancouver"),
                        ADMIN_ID,
                        study.getId(),
                        group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        var saved = studyGroupRepo.findById(group.getId()).orElseThrow();
        assertThat(saved.getName()).isEqualTo("새이름");
        assertThat(saved.getDaysOfWeek()).isEqualTo(List.of("tue", "fri"));
        assertThat(saved.getTimezone()).isEqualTo("America/Vancouver");
    }

    @Test
    @DisplayName("성공 - startTime 과 timezone 을 함께 보내 저장한다")
    void updatesStartTime() {
        var response =
                patch(
                        Map.of("startTime", "20:30", "timezone", "Asia/Seoul"),
                        ADMIN_ID,
                        study.getId(),
                        group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).containsEntry("startTime", "20:30");
        assertThat(studyGroupRepo.findById(group.getId()).orElseThrow().getStartAt()).isNotNull();
    }

    @Test
    @DisplayName("성공 - timezone 없이 startTime 만 보내면 기본 시간대(Asia/Seoul)로 저장한다")
    void startTimeWithoutTimezoneUsesDefault() {
        var response = patch(Map.of("startTime", "20:00"), ADMIN_ID, study.getId(), group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(studyGroupRepo.findById(group.getId()).orElseThrow().getStartAt()).isNotNull();
    }

    @Test
    @DisplayName("실패 - startTime 형식이 잘못되면 400 INVALID_INPUT")
    void invalidStartTime() {
        var response =
                patch(
                        Map.of("startTime", "9:00", "timezone", "Asia/Seoul"),
                        ADMIN_ID,
                        study.getId(),
                        group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
    }

    @Test
    @DisplayName("성공 - 이름만 보내면 요일·시간대는 그대로")
    void nameOnlyDoesNotClearOthers() {
        group.changeDaysOfWeek(List.of("sat"));
        group.changeTimezone("Asia/Seoul");
        studyGroupRepo.saveAndFlush(group);

        var response = patch(Map.of("name", "새이름2"), ADMIN_ID, study.getId(), group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        var saved = studyGroupRepo.findById(group.getId()).orElseThrow();
        assertThat(saved.getDaysOfWeek()).isEqualTo(List.of("sat"));
        assertThat(saved.getTimezone()).isEqualTo("Asia/Seoul");
    }

    @Test
    @DisplayName("실패 - 캡틴이 아니면 403, 토큰이 없으면 401")
    void permission() {
        var member = patch(Map.of("name", "새이름"), MEMBER_ID, study.getId(), group.getId());
        assertThat(member.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(member.getBody()).containsEntry("errorCode", "FORBIDDEN");

        var anonymous = patch(Map.of("name", "새이름"), null, study.getId(), group.getId());
        assertThat(anonymous.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(anonymous.getBody()).containsEntry("errorCode", "UNAUTHORIZED");
    }

    @Test
    @DisplayName("성공 - 회차도 옮기기를 고르면 시작 전 회차만 같은 날짜의 새 시간대 · 시각으로 옮기고, 시작한 회차는 그대로 둔다")
    void movesUpcomingMeetings() {
        ZoneId seoul = ZoneId.of("Asia/Seoul");
        ZoneId newYork = ZoneId.of("America/New_York");
        LocalDate nextWeek = LocalDate.now(seoul).plusDays(7);
        Meetings m = seedSeoulGroupWithMeetings(nextWeek);

        var response =
                patch(
                        Map.of(
                                "startTime", "21:00",
                                "timezone", "America/New_York",
                                "moveUpcomingMeetings", true),
                        ADMIN_ID,
                        study.getId(),
                        group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(scheduledAt(m.upcoming()))
                .isEqualTo(nextWeek.atTime(21, 0).atZone(newYork).toInstant());
        assertThat(scheduledAt(m.upcomingLater()))
                .isEqualTo(nextWeek.plusDays(7).atTime(21, 0).atZone(newYork).toInstant());
        assertThat(scheduledAt(m.past())).isEqualTo(m.past().getScheduledAt());
        assertThat(scheduledAt(m.startedEarly())).isEqualTo(m.startedEarly().getScheduledAt());
    }

    @Test
    @DisplayName("성공 - 시간대만 바꾸고 회차도 옮기면 회차마다 벽시계 시각을 그대로 둔다")
    void movesUpcomingMeetingsKeepingWallClock() {
        ZoneId seoul = ZoneId.of("Asia/Seoul");
        LocalDate nextWeek = LocalDate.now(seoul).plusDays(7);
        Meetings m = seedSeoulGroupWithMeetings(nextWeek);

        var response =
                patch(
                        Map.of("timezone", "America/Los_Angeles", "moveUpcomingMeetings", true),
                        ADMIN_ID,
                        study.getId(),
                        group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(scheduledAt(m.upcoming()))
                .isEqualTo(
                        nextWeek.atTime(20, 0)
                                .atZone(ZoneId.of("America/Los_Angeles"))
                                .toInstant());
        assertThat(scheduledAt(m.past())).isEqualTo(m.past().getScheduledAt());
    }

    @Test
    @DisplayName("성공 - 회차 옮기기를 고르지 않으면 반 시각만 바뀌고 회차는 그대로다")
    void keepsMeetingsWithoutMoveFlag() {
        LocalDate nextWeek = LocalDate.now(ZoneId.of("Asia/Seoul")).plusDays(7);
        Meetings m = seedSeoulGroupWithMeetings(nextWeek);

        var response =
                patch(
                        Map.of("startTime", "21:00", "timezone", "America/New_York"),
                        ADMIN_ID,
                        study.getId(),
                        group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).containsEntry("startTime", "21:00");
        assertThat(scheduledAt(m.upcoming())).isEqualTo(m.upcoming().getScheduledAt());
        assertThat(scheduledAt(m.upcomingLater())).isEqualTo(m.upcomingLater().getScheduledAt());
    }

    @Test
    @DisplayName("실패 - 옮기면 지난 시각이 되는 회차가 있으면 400 이고 반 시각도 바뀌지 않는다")
    void rejectsMoveIntoPast() {
        ZoneId seoul = ZoneId.of("Asia/Seoul");
        group.changeTimezone("Asia/Seoul");
        group.changeStartAt(LocalTime.of(20, 0).atDate(LocalDate.EPOCH).atZone(seoul).toInstant());
        studyGroupRepo.saveAndFlush(group);
        // 오늘 안의 곧 올 회차 — 같은 날 00:00 으로 옮기면 지난 시각이 된다
        StudyMeeting soon =
                studyMeetingRepo.save(
                        StudyMeeting.schedule(group.getId(), Instant.now().plusSeconds(60), null));

        var response =
                patch(
                        Map.of("startTime", "00:00", "moveUpcomingMeetings", true),
                        ADMIN_ID,
                        study.getId(),
                        group.getId());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("errorCode", "INVALID_INPUT");
        assertThat(scheduledAt(soon)).isEqualTo(soon.getScheduledAt());
        assertThat(studyGroupRepo.findById(group.getId()).orElseThrow().getStartAt())
                .isEqualTo(group.getStartAt());
    }

    @Test
    @DisplayName(
            "실패 - 끝난 스터디에서 회차도 옮기기를 고르면 409 STUDY_ENDED, 반 시각 · 회차 모두 그대로. 옮기기를 고르지 않으면 반 시각은 바뀐다")
    void endedStudyRejectsMovingMeetings() {
        LocalDate nextWeek = LocalDate.now(ZoneId.of("Asia/Seoul")).plusDays(7);
        Meetings m = seedSeoulGroupWithMeetings(nextWeek);
        endStudy("ENDED", Instant.now().minusSeconds(3600));

        var moving =
                patch(
                        Map.of("startTime", "21:00", "moveUpcomingMeetings", true),
                        ADMIN_ID,
                        study.getId(),
                        group.getId());

        assertThat(moving.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(moving.getBody()).containsEntry("errorCode", "STUDY_ENDED");
        assertThat(scheduledAt(m.upcoming())).isEqualTo(m.upcoming().getScheduledAt());
        assertThat(studyGroupRepo.findById(group.getId()).orElseThrow().getStartAt())
                .isEqualTo(group.getStartAt());

        var timeOnly = patch(Map.of("startTime", "21:00"), ADMIN_ID, study.getId(), group.getId());
        assertThat(timeOnly.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(timeOnly.getBody()).containsEntry("startTime", "21:00");
        assertThat(scheduledAt(m.upcoming())).isEqualTo(m.upcoming().getScheduledAt());
    }

    @Test
    @DisplayName("성공 - 끝난 스터디라도 시각이 바뀌는 회차가 없으면 회차도 옮기기를 골라도 반 시각은 바뀐다")
    void endedStudyWithoutUpcomingMeetingsStillChangesGroupTime() {
        LocalDate nextWeek = LocalDate.now(ZoneId.of("Asia/Seoul")).plusDays(7);
        Meetings m = seedSeoulGroupWithMeetings(nextWeek);
        studyMeetingRepo.deleteAll(List.of(m.upcoming(), m.upcomingLater()));
        endStudy("ENDED", Instant.now().minusSeconds(3600));

        var moving =
                patch(
                        Map.of("startTime", "21:00", "moveUpcomingMeetings", true),
                        ADMIN_ID,
                        study.getId(),
                        group.getId());

        assertThat(moving.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(moving.getBody()).containsEntry("startTime", "21:00");
        assertThat(scheduledAt(m.past())).isEqualTo(m.past().getScheduledAt());
        assertThat(scheduledAt(m.startedEarly())).isEqualTo(m.startedEarly().getScheduledAt());
    }

    @Test
    @DisplayName("실패 - 종료일에 걸린 회차 옮기기는 회차를 고치기 전에 거절한다 — 같은 트랜잭션에서 읽어도 회차 시각이 그대로")
    void rejectsMoveOntoStudyEndBeforeTouchingMeetings() {
        ZoneId seoul = ZoneId.of("Asia/Seoul");
        LocalDate nextWeek = LocalDate.now(seoul).plusDays(7);
        Meetings m = seedSeoulGroupWithMeetings(nextWeek);
        endStudy("OPEN", nextWeek.plusDays(7).atTime(21, 0).atZone(seoul).toInstant());
        StudyGroupUpdateRequest request = new StudyGroupUpdateRequest();
        request.setStartTime("21:00");
        request.setMoveUpcomingMeetings(true);

        transactionTemplate.executeWithoutResult(
                status -> {
                    StudyMeeting upcoming =
                            studyMeetingRepo.findById(m.upcoming().getId()).orElseThrow();
                    assertThatThrownBy(
                                    () ->
                                            adminStudyGroupService.update(
                                                    study.getId(), group.getId(), request, ACTOR))
                            .isInstanceOfSatisfying(
                                    BusinessException.class,
                                    e ->
                                            assertThat(e.errorCode())
                                                    .isEqualTo(ErrorCode.MEETING_AFTER_STUDY_END));
                    // 종료일 전으로 가는 회차도 옮기지 않은 채다 — 하나라도 걸리면 아무것도 바꾸지 않는다
                    assertThat(upcoming.getScheduledAt()).isEqualTo(m.upcoming().getScheduledAt());
                    status.setRollbackOnly();
                });
    }

    @Test
    @DisplayName(
            "실패 - 옮긴 회차가 종료일과 같은 시각이 되면 400 MEETING_AFTER_STUDY_END 이고 반 시각도 바뀌지 않는다. 종료일 전이면 옮긴다")
    void rejectsMoveOntoStudyEnd() {
        ZoneId seoul = ZoneId.of("Asia/Seoul");
        LocalDate nextWeek = LocalDate.now(seoul).plusDays(7);
        Meetings m = seedSeoulGroupWithMeetings(nextWeek);
        // 늦은 예정 회차(서울 20:00) 한 시간 뒤에 끝난다
        endStudy("OPEN", nextWeek.plusDays(7).atTime(21, 0).atZone(seoul).toInstant());

        var ontoEnd =
                patch(
                        Map.of("startTime", "21:00", "moveUpcomingMeetings", true),
                        ADMIN_ID,
                        study.getId(),
                        group.getId());

        assertThat(ontoEnd.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(ontoEnd.getBody()).containsEntry("errorCode", "MEETING_AFTER_STUDY_END");
        assertThat(scheduledAt(m.upcoming())).isEqualTo(m.upcoming().getScheduledAt());
        assertThat(scheduledAt(m.upcomingLater())).isEqualTo(m.upcomingLater().getScheduledAt());
        assertThat(studyGroupRepo.findById(group.getId()).orElseThrow().getStartAt())
                .isEqualTo(group.getStartAt());

        var beforeEnd =
                patch(
                        Map.of("startTime", "20:30", "moveUpcomingMeetings", true),
                        ADMIN_ID,
                        study.getId(),
                        group.getId());
        assertThat(beforeEnd.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(scheduledAt(m.upcomingLater()))
                .isEqualTo(nextWeek.plusDays(7).atTime(20, 30).atZone(seoul).toInstant());
    }

    private void endStudy(String status, Instant endAt) {
        jdbcTemplate.update(
                "UPDATE STUDY SET STATUS = ?, END_AT = ? WHERE ID = ?",
                status,
                Timestamp.from(endAt),
                study.getId());
    }

    private record Meetings(
            StudyMeeting past,
            StudyMeeting startedEarly,
            StudyMeeting upcoming,
            StudyMeeting upcomingLater) {}

    /** 서울 20:00 반 — 지난 회차 · 디스코드가 일찍 연 회차 · 예정 회차 둘. */
    private Meetings seedSeoulGroupWithMeetings(LocalDate nextWeek) {
        ZoneId seoul = ZoneId.of("Asia/Seoul");
        group.changeTimezone("Asia/Seoul");
        group.changeStartAt(LocalTime.of(20, 0).atDate(LocalDate.EPOCH).atZone(seoul).toInstant());
        studyGroupRepo.saveAndFlush(group);
        Instant lastWeek = nextWeek.minusDays(14).atTime(20, 0).atZone(seoul).toInstant();
        Instant tomorrow = LocalDate.now(seoul).plusDays(1).atTime(20, 0).atZone(seoul).toInstant();
        return new Meetings(
                studyMeetingRepo.save(
                        new StudyMeeting(group.getId(), lastWeek, lastWeek, lastWeek)),
                studyMeetingRepo.save(
                        new StudyMeeting(group.getId(), tomorrow, Instant.now(), null)),
                studyMeetingRepo.save(
                        StudyMeeting.schedule(
                                group.getId(),
                                nextWeek.atTime(20, 0).atZone(seoul).toInstant(),
                                null)),
                studyMeetingRepo.save(
                        StudyMeeting.schedule(
                                group.getId(),
                                nextWeek.plusDays(7).atTime(20, 0).atZone(seoul).toInstant(),
                                null)));
    }

    private Instant scheduledAt(StudyMeeting meeting) {
        return studyMeetingRepo.findById(meeting.getId()).orElseThrow().getScheduledAt();
    }

    @SuppressWarnings({"rawtypes"})
    private ResponseEntity<Map> patch(Object body, Long accountId, Object studyId, Object groupId) {
        HttpHeaders headers = new HttpHeaders();
        if (accountId != null) {
            String email = accountRepository.findById(accountId).orElseThrow().getEmail();
            headers.setBearerAuth(jwt.issueAccess(String.valueOf(accountId), email));
        }
        headers.setContentType(MediaType.APPLICATION_JSON);
        return rest.exchange(
                URL,
                HttpMethod.PATCH,
                new HttpEntity<>(body, headers),
                Map.class,
                studyId,
                groupId);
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
