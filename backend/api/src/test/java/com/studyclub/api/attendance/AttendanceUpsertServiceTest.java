package com.studyclub.api.attendance;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.attendance.AttendanceStatus;
import com.studyclub.domain.attendance.StudyAttendanceRepository;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyMeeting;
import com.studyclub.domain.study.StudyMeetingRepository;
import com.studyclub.domain.study.StudyRepository;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class AttendanceUpsertServiceTest {

    @Mock StudyRepository studyRepository;
    @Mock StudyGroupRepository studyGroupRepository;
    @Mock StudyParticipantRepository studyParticipantRepository;
    @Mock StudyMeetingRepository studyMeetingRepository;
    @Mock StudyAttendanceRepository attendanceRepository;
    @Mock org.springframework.context.ApplicationEventPublisher eventPublisher;

    @InjectMocks AttendanceUpsertService service;

    private static final Long STUDY_ID = 1L;
    private static final Long MEETING_ID = 100L;
    private static final Long PARTICIPANT_ID = 200L;
    private static final Long ACCOUNT_ID = 300L;
    private static final Long GROUP_ID = 400L;

    @Test
    @DisplayName("유효하지 않은 status 문자열이면 INVALID_INPUT")
    void 유효하지_않은_status_문자열이면_INVALID_INPUT() {
        givenStudyExists();
        givenGroupBelongsToStudy();

        var request =
                new AttendanceUpsertRequest(
                        GROUP_ID,
                        List.of(
                                new AttendanceUpsertRequest.AttendanceUpsertItem(
                                        MEETING_ID, PARTICIPANT_ID, "NOT_A_STATUS")));

        assertThatThrownBy(() -> service.upsert(STUDY_ID, GROUP_ID, request))
                .isInstanceOf(BusinessException.class)
                .satisfies(
                        e ->
                                assertThat(((BusinessException) e).errorCode())
                                        .isEqualTo(ErrorCode.INVALID_INPUT));
    }

    @Test
    @DisplayName("meetingId·participantId 중복 쌍이면 INVALID_INPUT")
    void meetingId_participantId_중복_쌍이면_INVALID_INPUT() {
        givenStudyExists();
        givenGroupBelongsToStudy();

        var item =
                new AttendanceUpsertRequest.AttendanceUpsertItem(
                        MEETING_ID, PARTICIPANT_ID, "PRESENT");
        var request = new AttendanceUpsertRequest(GROUP_ID, List.of(item, item));

        assertThatThrownBy(() -> service.upsert(STUDY_ID, GROUP_ID, request))
                .isInstanceOf(BusinessException.class)
                .satisfies(
                        e ->
                                assertThat(((BusinessException) e).errorCode())
                                        .isEqualTo(ErrorCode.INVALID_INPUT));
    }

    @Test
    @DisplayName("스터디에 속하지 않는 meetingId이면 INVALID_INPUT")
    void 스터디에_속하지_않는_meetingId이면_INVALID_INPUT() {
        givenStudyExists();
        givenGroupBelongsToStudy();
        when(studyMeetingRepository.findByIdInAndStudyId(any(), eq(STUDY_ID)))
                .thenReturn(List.of());

        var request =
                new AttendanceUpsertRequest(
                        GROUP_ID,
                        List.of(
                                new AttendanceUpsertRequest.AttendanceUpsertItem(
                                        MEETING_ID, PARTICIPANT_ID, "PRESENT")));

        assertThatThrownBy(() -> service.upsert(STUDY_ID, GROUP_ID, request))
                .isInstanceOf(BusinessException.class)
                .satisfies(
                        e ->
                                assertThat(((BusinessException) e).errorCode())
                                        .isEqualTo(ErrorCode.INVALID_INPUT));
    }

    @Test
    @DisplayName("잠금을 기다리는 사이 회차가 지워졌으면 INVALID_INPUT")
    void 잠금_대기_중_회차가_지워지면_INVALID_INPUT() {
        givenStudyExists();
        givenGroupBelongsToStudy();
        StudyMeeting meeting = mock(StudyMeeting.class);
        when(meeting.getStudyGroupId()).thenReturn(GROUP_ID);
        when(studyMeetingRepository.findByIdInAndStudyId(any(), eq(STUDY_ID)))
                .thenReturn(List.of(meeting));
        when(studyMeetingRepository.findByStudyGroupIdForUpdate(GROUP_ID)).thenReturn(List.of());

        var request =
                new AttendanceUpsertRequest(
                        GROUP_ID,
                        List.of(
                                new AttendanceUpsertRequest.AttendanceUpsertItem(
                                        MEETING_ID, PARTICIPANT_ID, "PRESENT")));

        assertThatThrownBy(() -> service.upsert(STUDY_ID, GROUP_ID, request))
                .isInstanceOf(BusinessException.class)
                .satisfies(
                        e ->
                                assertThat(((BusinessException) e).errorCode())
                                        .isEqualTo(ErrorCode.INVALID_INPUT));
        verify(attendanceRepository, never())
                .upsertStatus(any(), any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("스터디에 속하지 않는 participantId이면 INVALID_INPUT")
    void 스터디에_속하지_않는_participantId이면_INVALID_INPUT() {
        givenStudyExists();
        givenGroupBelongsToStudy();
        givenMeetingInGroup();
        when(studyParticipantRepository.findByIdInAndStudyId(any(), eq(STUDY_ID)))
                .thenReturn(List.of());

        var request =
                new AttendanceUpsertRequest(
                        GROUP_ID,
                        List.of(
                                new AttendanceUpsertRequest.AttendanceUpsertItem(
                                        MEETING_ID, PARTICIPANT_ID, "PRESENT")));

        assertThatThrownBy(() -> service.upsert(STUDY_ID, GROUP_ID, request))
                .isInstanceOf(BusinessException.class)
                .satisfies(
                        e ->
                                assertThat(((BusinessException) e).errorCode())
                                        .isEqualTo(ErrorCode.INVALID_INPUT));
    }

    @Test
    @DisplayName("항목마다 참여자의 계정·분반으로 한 문장 upsert 를 부른다")
    void 항목마다_한_문장_upsert를_부른다() {
        givenHappyPath();

        service.upsert(
                STUDY_ID,
                GROUP_ID,
                new AttendanceUpsertRequest(
                        GROUP_ID,
                        List.of(
                                new AttendanceUpsertRequest.AttendanceUpsertItem(
                                        MEETING_ID, PARTICIPANT_ID, "late"))));

        verify(attendanceRepository)
                .upsertStatus(
                        eq(ACCOUNT_ID),
                        eq(STUDY_ID),
                        eq(GROUP_ID),
                        eq(MEETING_ID),
                        eq(AttendanceStatus.LATE.name()),
                        any());
        verify(attendanceRepository, never()).saveAll(any());
    }

    @Test
    @DisplayName("클럽 기수 미래 회차에 EXCUSED 가 아닌 출석을 저장하면 INVALID_INPUT")
    void 클럽_기수_미래_회차에_EXCUSED_아닌_출석은_400() {
        givenClubCohort();
        givenGroupBelongsToStudy();
        givenMeetingInClubCohort(tomorrowKstMidnight());
        when(studyParticipantRepository.findByIdInAndStudyId(any(), eq(STUDY_ID)))
                .thenReturn(List.of(stubParticipant()));

        var request =
                new AttendanceUpsertRequest(
                        GROUP_ID,
                        List.of(
                                new AttendanceUpsertRequest.AttendanceUpsertItem(
                                        MEETING_ID, PARTICIPANT_ID, "PRESENT")));

        assertThatThrownBy(() -> service.upsert(STUDY_ID, GROUP_ID, request))
                .isInstanceOf(BusinessException.class)
                .satisfies(
                        e ->
                                assertThat(((BusinessException) e).errorCode())
                                        .isEqualTo(ErrorCode.INVALID_INPUT));
    }

    @Test
    @DisplayName("클럽 기수 미래 회차에 EXCUSED 는 저장 허용")
    void 클럽_기수_미래_회차에_EXCUSED는_허용() {
        givenClubCohort();
        givenGroupBelongsToStudy();
        givenMeetingInClubCohort(tomorrowKstMidnight());
        when(studyParticipantRepository.findByIdInAndStudyId(any(), eq(STUDY_ID)))
                .thenReturn(List.of(stubParticipant()));

        service.upsert(
                STUDY_ID,
                GROUP_ID,
                new AttendanceUpsertRequest(
                        GROUP_ID,
                        List.of(
                                new AttendanceUpsertRequest.AttendanceUpsertItem(
                                        MEETING_ID, PARTICIPANT_ID, "EXCUSED"))));

        verify(attendanceRepository)
                .upsertStatus(
                        any(), any(), any(), any(), eq(AttendanceStatus.EXCUSED.name()), any());
        verify(attendanceRepository, never()).findForUpdateByMeetingsAndAccounts(any(), any());
        verifyNoInteractions(eventPublisher);
    }

    @Test
    @DisplayName("클럽 기수 미래 회차에 null(지우기)는 허용")
    void 클럽_기수_미래_회차에_null은_허용() {
        givenClubCohort();
        givenGroupBelongsToStudy();
        givenMeetingInClubCohort(tomorrowKstMidnight());
        when(studyParticipantRepository.findByIdInAndStudyId(any(), eq(STUDY_ID)))
                .thenReturn(List.of(stubParticipant()));

        service.upsert(
                STUDY_ID,
                GROUP_ID,
                new AttendanceUpsertRequest(
                        GROUP_ID,
                        List.of(
                                new AttendanceUpsertRequest.AttendanceUpsertItem(
                                        MEETING_ID, PARTICIPANT_ID, null))));

        verify(attendanceRepository).deleteByStudyMeetingIdAndAccountId(eq(MEETING_ID), any());
    }

    @Test
    @DisplayName("클럽 기수 참여 중단 뒤의 회차는 값과 상관없이 INVALID_INPUT")
    void 클럽_기수_참여중단_뒤_회차는_400() {
        givenClubCohort();
        givenGroupBelongsToStudy();
        // meeting: 어제 — 미래 회차 규칙은 걸리지 않는다
        Instant yesterdayKst =
                LocalDate.now(ZoneId.of("Asia/Seoul"))
                        .minusDays(1)
                        .atStartOfDay(ZoneId.of("Asia/Seoul"))
                        .toInstant();
        givenMeetingInClubCohort(yesterdayKst);
        // participant: 2일 전 참여 중단 → 어제 회차는 중단 뒤
        Instant twoDaysAgo = Instant.now().minus(2, ChronoUnit.DAYS);
        StudyParticipant withdrawnParticipant =
                StudyParticipant.builder()
                        .id(PARTICIPANT_ID)
                        .accountId(ACCOUNT_ID)
                        .studyGroupId(GROUP_ID)
                        .studyId(STUDY_ID)
                        .status(ParticipantStatus.WITHDRAWN)
                        .participantRole(ParticipantRole.MEMBER)
                        .joinedAt(Instant.now().minus(10, ChronoUnit.DAYS))
                        .leftAt(twoDaysAgo)
                        .build();
        when(studyParticipantRepository.findByIdInAndStudyId(any(), eq(STUDY_ID)))
                .thenReturn(List.of(withdrawnParticipant));

        var request =
                new AttendanceUpsertRequest(
                        GROUP_ID,
                        List.of(
                                new AttendanceUpsertRequest.AttendanceUpsertItem(
                                        MEETING_ID, PARTICIPANT_ID, "EXCUSED")));

        assertThatThrownBy(() -> service.upsert(STUDY_ID, GROUP_ID, request))
                .isInstanceOf(BusinessException.class)
                .satisfies(
                        e ->
                                assertThat(((BusinessException) e).errorCode())
                                        .isEqualTo(ErrorCode.INVALID_INPUT));
    }

    @Test
    @DisplayName("클럽 기수 시작 전 날(회색 칸)에 출석을 저장하면 INVALID_INPUT")
    void 클럽_기수_시작_전_날에_저장하면_400() {
        givenClubCohort();
        givenGroupBelongsToStudy();
        StudyMeeting meeting = givenMeetingInClubCohort(yesterdayKstMidnight());
        when(meeting.isBeforeCohortStart(any())).thenReturn(true);
        when(studyParticipantRepository.findByIdInAndStudyId(any(), eq(STUDY_ID)))
                .thenReturn(List.of(stubParticipant()));

        var request =
                new AttendanceUpsertRequest(
                        GROUP_ID,
                        List.of(
                                new AttendanceUpsertRequest.AttendanceUpsertItem(
                                        MEETING_ID, PARTICIPANT_ID, "PRESENT")));

        assertThatThrownBy(() -> service.upsert(STUDY_ID, GROUP_ID, request))
                .isInstanceOf(BusinessException.class)
                .satisfies(
                        e ->
                                assertThat(((BusinessException) e).errorCode())
                                        .isEqualTo(ErrorCode.INVALID_INPUT));
    }

    @Test
    @DisplayName("클럽 기수 시작 전 날이라도 null(지우기)는 허용 — 예전에 들어간 값을 치운다")
    void 클럽_기수_시작_전_날에_null은_허용() {
        givenClubCohort();
        givenGroupBelongsToStudy();
        StudyMeeting meeting = givenMeetingInClubCohort(yesterdayKstMidnight());
        // 지우기는 시작 전 날인지 묻지 않고 통과한다 — 판정이 true 여도 막지 않음을 보이려고 남겨 둔다
        lenient().when(meeting.isBeforeCohortStart(any())).thenReturn(true);
        when(studyParticipantRepository.findByIdInAndStudyId(any(), eq(STUDY_ID)))
                .thenReturn(List.of(stubParticipant()));

        service.upsert(
                STUDY_ID,
                GROUP_ID,
                new AttendanceUpsertRequest(
                        GROUP_ID,
                        List.of(
                                new AttendanceUpsertRequest.AttendanceUpsertItem(
                                        MEETING_ID, PARTICIPANT_ID, null))));

        verify(attendanceRepository).deleteByStudyMeetingIdAndAccountId(MEETING_ID, ACCOUNT_ID);
    }

    @Test
    @DisplayName("클럽 기수가 시작하기 전에는 미리 내는 휴가도 저장하면 INVALID_INPUT — 지우기는 허용")
    void 클럽_기수_시작_전에는_저장_400() {
        givenClubCohort();
        Study notStarted = studyRepository.findById(STUDY_ID).orElseThrow();
        when(notStarted.getStartAt()).thenReturn(Instant.now().plusSeconds(10L * 86400));
        givenGroupBelongsToStudy();
        givenMeetingInClubCohort(tomorrowKstMidnight());
        when(studyParticipantRepository.findByIdInAndStudyId(any(), eq(STUDY_ID)))
                .thenReturn(List.of(stubParticipant()));

        var excused =
                new AttendanceUpsertRequest(
                        GROUP_ID,
                        List.of(
                                new AttendanceUpsertRequest.AttendanceUpsertItem(
                                        MEETING_ID, PARTICIPANT_ID, "EXCUSED")));
        assertThatThrownBy(() -> service.upsert(STUDY_ID, GROUP_ID, excused))
                .isInstanceOf(BusinessException.class)
                .satisfies(
                        e ->
                                assertThat(((BusinessException) e).errorCode())
                                        .isEqualTo(ErrorCode.INVALID_INPUT));

        service.upsert(
                STUDY_ID,
                GROUP_ID,
                new AttendanceUpsertRequest(
                        GROUP_ID,
                        List.of(
                                new AttendanceUpsertRequest.AttendanceUpsertItem(
                                        MEETING_ID, PARTICIPANT_ID, null))));
        verify(attendanceRepository).deleteByStudyMeetingIdAndAccountId(MEETING_ID, ACCOUNT_ID);
    }

    private void givenClubCohort() {
        Study study = mock(Study.class);
        // 기수는 이미 시작했다 — 시작 전에는 출석을 받지 않는다
        lenient().when(study.getId()).thenReturn(STUDY_ID);
        lenient().when(study.getStartAt()).thenReturn(Instant.now().minusSeconds(30L * 86400));
        when(studyRepository.findById(STUDY_ID)).thenReturn(Optional.of(study));
        when(studyRepository.isClub(STUDY_ID)).thenReturn(true);
    }

    private StudyMeeting givenMeetingInClubCohort(Instant scheduledAt) {
        StudyMeeting meeting = mock(StudyMeeting.class);
        when(meeting.getId()).thenReturn(MEETING_ID);
        when(meeting.getStudyGroupId()).thenReturn(GROUP_ID);
        when(meeting.getScheduledAt()).thenReturn(scheduledAt);
        when(studyMeetingRepository.findByIdInAndStudyId(any(), eq(STUDY_ID)))
                .thenReturn(List.of(meeting));
        when(studyMeetingRepository.findByStudyGroupIdForUpdate(GROUP_ID))
                .thenReturn(List.of(meeting));
        return meeting;
    }

    private static Instant yesterdayKstMidnight() {
        return LocalDate.now(ZoneId.of("Asia/Seoul"))
                .minusDays(1)
                .atStartOfDay(ZoneId.of("Asia/Seoul"))
                .toInstant();
    }

    private static Instant tomorrowKstMidnight() {
        return LocalDate.now(ZoneId.of("Asia/Seoul"))
                .plusDays(1)
                .atStartOfDay(ZoneId.of("Asia/Seoul"))
                .toInstant();
    }

    private void givenStudyExists() {
        when(studyRepository.findById(STUDY_ID)).thenReturn(Optional.of(mock(Study.class)));
    }

    private void givenGroupBelongsToStudy() {
        StudyGroup group = mock(StudyGroup.class);
        when(group.getStudyId()).thenReturn(STUDY_ID);
        when(studyGroupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));
    }

    private StudyParticipant stubParticipant() {
        return StudyParticipant.builder()
                .id(PARTICIPANT_ID)
                .accountId(ACCOUNT_ID)
                .studyGroupId(GROUP_ID)
                .studyId(STUDY_ID)
                .status(ParticipantStatus.ACTIVE)
                .participantRole(ParticipantRole.MEMBER)
                .joinedAt(Instant.now())
                .build();
    }

    private void givenHappyPath() {
        givenStudyExists();
        givenGroupBelongsToStudy();
        givenMeetingInGroup();
        when(studyParticipantRepository.findByIdInAndStudyId(any(), eq(STUDY_ID)))
                .thenReturn(List.of(stubParticipant()));
    }

    private void givenMeetingInGroup() {
        StudyMeeting meeting = mock(StudyMeeting.class);
        when(meeting.getId()).thenReturn(MEETING_ID);
        when(meeting.getStudyGroupId()).thenReturn(GROUP_ID);
        when(studyMeetingRepository.findByIdInAndStudyId(any(), eq(STUDY_ID)))
                .thenReturn(List.of(meeting));
        when(studyMeetingRepository.findByStudyGroupIdForUpdate(GROUP_ID))
                .thenReturn(List.of(meeting));
    }
}
