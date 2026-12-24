package com.studyclub.api.discord;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.account.Account;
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
import com.studyclub.domain.study.GroupType;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyKind;
import com.studyclub.domain.study.StudyMeeting;
import com.studyclub.domain.study.StudyMeetingRepository;
import com.studyclub.domain.study.StudyProgram;
import com.studyclub.domain.study.StudyProgramRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

/** 회차 선택 규칙, 반 가르기, 덮어쓰기 보호의 세부. HTTP 표면은 {@link DiscordAttendanceIntegrationTest} 가 본다. */
@ExtendWith(MockitoExtension.class)
class DiscordAttendanceServiceTest {

    private static final String DISCORD_STUDY_ID = "1327394882193883136";
    private static final String LEADER_DISCORD_ID = "1327394882193880001";
    private static final String MEMBER_DISCORD_ID = "1327394882193880002";
    private static final String OTHER_GROUP_DISCORD_ID = "1327394882193880003";
    private static final Long PROGRAM_ID = 3L;
    private static final Long STUDY_ID = 7L;
    private static final Long NEXT_COHORT_ID = 8L;
    private static final Long NEXT_COHORT_GROUP = 80L;
    private static final Long GROUP_A = 70L;
    private static final Long GROUP_B = 71L;
    private static final Long KICKOFF_GROUP = 79L;
    private static final Long LEADER_ACCOUNT_ID = 700L;
    private static final Long MEMBER_ACCOUNT_ID = 701L;
    private static final Long OTHER_GROUP_ACCOUNT_ID = 702L;
    private static final ZoneId KST = ZoneId.of("Asia/Seoul");

    @Mock StudyDiscordLinkRepository studyDiscordLinkRepository;
    @Mock StudyMeetingRepository studyMeetingRepository;
    @Mock StudyParticipantRepository studyParticipantRepository;
    @Mock StudyAttendanceRepository studyAttendanceRepository;
    @Mock AccountRepository accountRepository;
    @Mock com.studyclub.domain.study.StudyGroupRepository studyGroupRepository;
    @Mock com.studyclub.domain.study.StudyRepository studyRepository;
    @Mock StudyProgramRepository studyProgramRepository;
    @Mock Clock clock;

    @InjectMocks DiscordAttendanceService service;

    @BeforeEach
    void 지금은_실제_시각() {
        lenient().when(clock.instant()).thenAnswer(i -> Instant.now());
    }

    @Test
    @DisplayName("진행_중인_회차가_있으면_그_회차에_찍고_새로_시작하지_않는다")
    void 진행_중인_회차가_있으면_그_회차에_찍고_새로_시작하지_않는다() {
        StudyMeeting inProgress =
                meeting(1L, GROUP_A, Instant.now().minus(1, ChronoUnit.HOURS), true);
        StudyMeeting upcoming = meeting(2L, GROUP_A, Instant.now(), false);
        givenOneGroupStudy();
        givenMeetings(GROUP_A, List.of(inProgress, upcoming));
        givenAccounts();

        DiscordAttendanceResponse response = service.mark(DISCORD_STUDY_ID, request());

        assertThat(response.groups())
                .singleElement()
                .satisfies(
                        g -> {
                            assertThat(g.studyGroupId()).isEqualTo(GROUP_A);
                            assertThat(g.studyMeetingNumber()).isEqualTo(1);
                            verifyMarkedOn(GROUP_A, 1L);
                            assertThat(g.meetingStarted()).isFalse();
                        });
        assertThat(upcoming.getStartAt()).isNull();
    }

    @Test
    @DisplayName("진행_중인_회차가_없으면_2시간_이내_예정_회차를_시작시킨다")
    void 진행_중인_회차가_없으면_2시간_이내_예정_회차를_시작시킨다() {
        StudyMeeting upcoming =
                meeting(2L, GROUP_A, Instant.now().plus(90, ChronoUnit.MINUTES), false);
        givenOneGroupStudy();
        givenMeetings(GROUP_A, List.of(upcoming));
        givenAccounts();

        DiscordAttendanceResponse response = service.mark(DISCORD_STUDY_ID, request());

        assertThat(response.groups())
                .singleElement()
                .satisfies(
                        g -> {
                            assertThat(g.studyMeetingNumber()).isEqualTo(1);
                            verifyMarkedOn(GROUP_A, 2L);
                            assertThat(g.meetingStarted()).isTrue();
                        });
        assertThat(upcoming.getStartAt()).isNotNull();
    }

    @Test
    @DisplayName("예정_회차가_2시간_밖이면_찍지_않고_noMeeting_으로_돌려준다")
    void 예정_회차가_2시간_밖이면_찍지_않고_noMeeting_으로_돌려준다() {
        StudyMeeting far = meeting(2L, GROUP_A, Instant.now().plus(3, ChronoUnit.HOURS), false);
        givenOneGroupStudy();
        givenMeetings(GROUP_A, List.of(far));
        givenAccounts();

        DiscordAttendanceResponse response = service.mark(DISCORD_STUDY_ID, request());

        assertThat(response.groups()).isEmpty();
        assertThat(response.noMeeting())
                .containsExactlyInAnyOrder(LEADER_DISCORD_ID, MEMBER_DISCORD_ID);
        // 반장이 시각이 어긋난 걸 알도록 그 반의 가장 가까운 회차를 같이 준다
        assertThat(response.noMeetingGroups())
                .singleElement()
                .satisfies(
                        g -> {
                            assertThat(g.studyGroupId()).isEqualTo(GROUP_A);
                            assertThat(g.nearestMeeting().scheduledAt())
                                    .isEqualTo(far.getScheduledAt());
                        });
        assertThat(far.getStartAt()).isNull();
        verify(studyAttendanceRepository, never()).markPresent(any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("끝난_회차만_있으면_소급_입력하지_않는다")
    void 끝난_회차만_있으면_소급_입력하지_않는다() {
        Instant scheduledAt = Instant.now().minus(30, ChronoUnit.MINUTES);
        StudyMeeting done =
                withId(
                        new StudyMeeting(
                                GROUP_A,
                                scheduledAt,
                                scheduledAt,
                                Instant.now().minus(5, ChronoUnit.MINUTES)),
                        3L);
        givenOneGroupStudy();
        givenMeetings(GROUP_A, List.of(done));
        givenAccounts();

        DiscordAttendanceResponse response = service.mark(DISCORD_STUDY_ID, request());

        assertThat(response.groups()).isEmpty();
        assertThat(response.noMeeting()).isNotEmpty();
    }

    @Test
    @DisplayName("시작할_회차_후보가_2개면_예정_시각이_가장_가까운_것을_고른다")
    void 시작할_회차_후보가_2개면_예정_시각이_가장_가까운_것을_고른다() {
        givenOneGroupStudy();
        givenMeetings(
                GROUP_A,
                List.of(
                        meeting(5L, GROUP_A, Instant.now().plus(10, ChronoUnit.MINUTES), false),
                        meeting(4L, GROUP_A, Instant.now().plus(50, ChronoUnit.MINUTES), false)));
        givenAccounts();

        DiscordAttendanceResponse response = service.mark(DISCORD_STUDY_ID, request());

        assertThat(response.groups())
                .singleElement()
                .satisfies(
                        g -> {
                            assertThat(g.studyMeetingNumber()).isEqualTo(1);
                            verifyMarkedOn(GROUP_A, 5L);
                            assertThat(g.meetingStarted()).isTrue();
                        });
    }

    @Test
    @DisplayName("진행_중인_회차가_2개여도_거절하지_않고_가장_최근에_시작한_것을_고른다")
    void 진행_중인_회차가_2개여도_거절하지_않고_가장_최근에_시작한_것을_고른다() {
        // 한 스터디가 보이스 채널 둘을 쓰고 각각 세션이 열려 있는 정상 운영 상황.
        StudyMeeting older = meeting(6L, GROUP_A, Instant.now().minus(3, ChronoUnit.HOURS), true);
        StudyMeeting newer =
                meeting(7L, GROUP_A, Instant.now().minus(20, ChronoUnit.MINUTES), true);
        givenOneGroupStudy();
        givenMeetings(GROUP_A, List.of(older, newer));
        givenAccounts();

        DiscordAttendanceResponse response = service.mark(DISCORD_STUDY_ID, request());

        assertThat(response.groups())
                .singleElement()
                .satisfies(
                        g -> {
                            assertThat(g.studyMeetingNumber()).isEqualTo(2);
                            verifyMarkedOn(GROUP_A, 7L);
                            assertThat(g.meetingStarted()).isFalse();
                        });
    }

    @Test
    @DisplayName("회차_행_ID_가_아니라_분반_회차_번호와_종류_제목을_돌려준다")
    void 회차_행_ID_가_아니라_분반_회차_번호와_종류_제목을_돌려준다() {
        // 행 ID 는 모든 스터디가 같이 쓰는 번호라, 분반 2번째 회차가 28 일 수 있다 (2026-11-01).
        StudyMeeting past = meeting(27L, GROUP_A, Instant.now().minus(7, ChronoUnit.DAYS), true);
        StudyMeeting upcoming =
                withId(
                        StudyMeeting.schedule(
                                GROUP_A, Instant.now().plus(30, ChronoUnit.MINUTES), "OT"),
                        28L);
        StudyMeeting future =
                withId(
                        StudyMeeting.schedule(
                                GROUP_A, Instant.now().plus(7, ChronoUnit.DAYS), null),
                        29L);
        givenOneGroupStudy();
        givenMeetings(GROUP_A, List.of(past, upcoming, future));
        givenAccounts();

        DiscordAttendanceResponse response = service.mark(DISCORD_STUDY_ID, request());

        assertThat(response.groups())
                .singleElement()
                .satisfies(
                        g -> {
                            assertThat(g.studyMeetingNumber()).isEqualTo(2);
                            assertThat(g.meetingType()).isEqualTo("REGULAR");
                            assertThat(g.meetingTitle()).isEqualTo("OT");
                        });
        verifyMarkedOn(GROUP_A, 28L);
    }

    @Test
    @DisplayName("반에_열린_회차가_없고_지금이_킥오프면_킥오프에_찍는다")
    void 반에_열린_회차가_없고_지금이_킥오프면_킥오프에_찍는다() {
        // 일반 회차는 킥오프 날짜 뒤로만 만들 수 있어 킥오프 날에는 반에 열린 회차가 없다
        StudyMeeting first = meeting(2L, GROUP_A, Instant.now().plus(7, ChronoUnit.DAYS), false);
        StudyMeeting kickoff =
                meeting(90L, KICKOFF_GROUP, Instant.now().minus(30, ChronoUnit.MINUTES), false);
        givenOneGroupStudy();
        givenMeetings(GROUP_A, List.of(first));
        givenKickoff(List.of(kickoff));
        givenAccounts();

        DiscordAttendanceResponse response = service.mark(DISCORD_STUDY_ID, request());

        assertThat(response.groups())
                .singleElement()
                .satisfies(
                        g -> {
                            assertThat(g.studyGroupId()).isEqualTo(GROUP_A);
                            assertThat(g.studyMeetingNumber()).isZero();
                            assertThat(g.meetingType()).isEqualTo("KICKOFF");
                            assertThat(g.meetingStarted()).isTrue();
                        });
        assertThat(response.noMeeting()).isEmpty();
        // 출석 행의 반은 크루의 반이다 (화면 출석 저장과 같다)
        verifyMarkedOn(GROUP_A, 90L);
        assertThat(kickoff.getStartAt()).isNotNull();
        assertThat(first.getStartAt()).isNull();
    }

    @Test
    @DisplayName("킥오프가_2시간_밖이면_찍지_않는다_지금_통화가_킥오프가_아니다")
    void 킥오프가_2시간_밖이면_찍지_않는다() {
        StudyMeeting kickoff =
                meeting(90L, KICKOFF_GROUP, Instant.now().minus(1, ChronoUnit.DAYS), false);
        givenOneGroupStudy();
        givenMeetings(GROUP_A, List.of());
        givenKickoff(List.of(kickoff));
        givenAccounts();

        DiscordAttendanceResponse response = service.mark(DISCORD_STUDY_ID, request());

        assertThat(response.groups()).isEmpty();
        assertThat(response.noMeeting())
                .containsExactlyInAnyOrder(LEADER_DISCORD_ID, MEMBER_DISCORD_ID);
        assertThat(kickoff.getStartAt()).isNull();
        verify(studyAttendanceRepository, never()).markPresent(any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("끝난_킥오프에는_소급_입력하지_않는다")
    void 끝난_킥오프에는_소급_입력하지_않는다() {
        Instant scheduledAt = Instant.now().minus(30, ChronoUnit.MINUTES);
        StudyMeeting kickoff =
                withId(
                        new StudyMeeting(KICKOFF_GROUP, scheduledAt, scheduledAt, Instant.now()),
                        90L);
        givenOneGroupStudy();
        givenMeetings(GROUP_A, List.of());
        givenKickoff(List.of(kickoff));
        givenAccounts();

        DiscordAttendanceResponse response = service.mark(DISCORD_STUDY_ID, request());

        assertThat(response.groups()).isEmpty();
        verify(studyAttendanceRepository, never()).markPresent(any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("반에_열린_회차가_있으면_킥오프를_보지_않는다")
    void 반에_열린_회차가_있으면_킥오프를_보지_않는다() {
        StudyMeeting inProgress =
                meeting(1L, GROUP_A, Instant.now().minus(1, ChronoUnit.HOURS), true);
        givenOneGroupStudy();
        givenMeetings(GROUP_A, List.of(inProgress));
        givenAccounts();

        DiscordAttendanceResponse response = service.mark(DISCORD_STUDY_ID, request());

        assertThat(response.groups())
                .singleElement()
                .satisfies(g -> assertThat(g.meetingType()).isEqualTo("REGULAR"));
        verify(studyGroupRepository, never()).findByStudyIdAndGroupType(any(), any());
    }

    @Test
    @DisplayName("반이_여러_개면_각자_자기_반_회차에_찍힌다")
    void 반이_여러_개면_각자_자기_반_회차에_찍힌다() {
        givenLink();
        when(studyParticipantRepository.findByStudyId(STUDY_ID))
                .thenReturn(
                        List.of(
                                participant(LEADER_ACCOUNT_ID, GROUP_A, ParticipantRole.LEADER),
                                participant(MEMBER_ACCOUNT_ID, GROUP_A, ParticipantRole.MEMBER),
                                participant(
                                        OTHER_GROUP_ACCOUNT_ID, GROUP_B, ParticipantRole.MEMBER)));
        givenMeetings(GROUP_A, List.of(meeting(1L, GROUP_A, Instant.now(), true)));
        givenMeetings(GROUP_B, List.of(meeting(9L, GROUP_B, Instant.now(), true)));
        when(accountRepository.findByDiscordIdIn(any()))
                .thenReturn(
                        List.of(
                                account(LEADER_ACCOUNT_ID, LEADER_DISCORD_ID),
                                account(MEMBER_ACCOUNT_ID, MEMBER_DISCORD_ID),
                                account(OTHER_GROUP_ACCOUNT_ID, OTHER_GROUP_DISCORD_ID)));

        DiscordAttendanceResponse response =
                service.mark(
                        DISCORD_STUDY_ID,
                        new DiscordAttendanceRequest(
                                LEADER_DISCORD_ID,
                                List.of(
                                        LEADER_DISCORD_ID,
                                        MEMBER_DISCORD_ID,
                                        OTHER_GROUP_DISCORD_ID)));

        assertThat(response.groups()).hasSize(2);
        assertThat(response.groups())
                .anySatisfy(
                        g -> {
                            assertThat(g.studyGroupId()).isEqualTo(GROUP_A);
                            assertThat(g.studyMeetingNumber()).isEqualTo(1);
                            verifyMarkedOn(GROUP_A, 1L);
                            assertThat(g.marked())
                                    .containsExactlyInAnyOrder(
                                            LEADER_DISCORD_ID, MEMBER_DISCORD_ID);
                        })
                .anySatisfy(
                        g -> {
                            assertThat(g.studyGroupId()).isEqualTo(GROUP_B);
                            assertThat(g.studyMeetingNumber()).isEqualTo(1);
                            verifyMarkedOn(GROUP_B, 9L);
                            assertThat(g.marked()).containsExactly(OTHER_GROUP_DISCORD_ID);
                        });
        assertThat(response.noMeeting()).isEmpty();
    }

    @Test
    @DisplayName("한_반만_모이는_중이면_나머지_반_사람은_noMeeting_이고_전체가_실패하지_않는다")
    void 한_반만_모이는_중이면_나머지_반_사람은_noMeeting_이고_전체가_실패하지_않는다() {
        givenLink();
        when(studyParticipantRepository.findByStudyId(STUDY_ID))
                .thenReturn(
                        List.of(
                                participant(LEADER_ACCOUNT_ID, GROUP_A, ParticipantRole.LEADER),
                                participant(
                                        OTHER_GROUP_ACCOUNT_ID, GROUP_B, ParticipantRole.MEMBER)));
        givenMeetings(GROUP_A, List.of(meeting(1L, GROUP_A, Instant.now(), true)));
        givenMeetings(GROUP_B, List.of());
        when(accountRepository.findByDiscordIdIn(any()))
                .thenReturn(
                        List.of(
                                account(LEADER_ACCOUNT_ID, LEADER_DISCORD_ID),
                                account(OTHER_GROUP_ACCOUNT_ID, OTHER_GROUP_DISCORD_ID)));

        DiscordAttendanceResponse response =
                service.mark(
                        DISCORD_STUDY_ID,
                        new DiscordAttendanceRequest(
                                LEADER_DISCORD_ID,
                                List.of(LEADER_DISCORD_ID, OTHER_GROUP_DISCORD_ID)));

        assertThat(response.groups())
                .singleElement()
                .satisfies(
                        g -> {
                            assertThat(g.studyGroupId()).isEqualTo(GROUP_A);
                            assertThat(g.marked()).containsExactly(LEADER_DISCORD_ID);
                        });
        assertThat(response.noMeeting()).containsExactly(OTHER_GROUP_DISCORD_ID);
    }

    @Test
    @DisplayName("옆_반_반장이_쳐도_통과한다_공부방을_같이_쓴다")
    void 옆_반_반장이_쳐도_통과한다_공부방을_같이_쓴다() {
        givenLink();
        when(studyParticipantRepository.findByStudyId(STUDY_ID))
                .thenReturn(
                        List.of(
                                participant(LEADER_ACCOUNT_ID, GROUP_B, ParticipantRole.LEADER),
                                participant(MEMBER_ACCOUNT_ID, GROUP_A, ParticipantRole.MEMBER)));
        givenMeetings(GROUP_A, List.of(meeting(1L, GROUP_A, Instant.now(), true)));
        givenAccounts();

        DiscordAttendanceResponse response =
                service.mark(
                        DISCORD_STUDY_ID,
                        new DiscordAttendanceRequest(
                                LEADER_DISCORD_ID, List.of(MEMBER_DISCORD_ID)));

        assertThat(response.groups())
                .singleElement()
                .satisfies(
                        g -> {
                            assertThat(g.studyGroupId()).isEqualTo(GROUP_A);
                            assertThat(g.marked()).containsExactly(MEMBER_DISCORD_ID);
                        });
    }

    @Test
    @DisplayName("호출자가_반장이_아니면_403_회차를_건드리지_않는다")
    void 호출자가_반장이_아니면_403_회차를_건드리지_않는다() {
        givenLink();
        when(studyParticipantRepository.findByStudyId(STUDY_ID))
                .thenReturn(
                        List.of(participant(LEADER_ACCOUNT_ID, GROUP_A, ParticipantRole.MEMBER)));
        givenAccounts();

        assertThatThrownBy(() -> service.mark(DISCORD_STUDY_ID, request()))
                .isInstanceOf(BusinessException.class)
                .extracting(e -> ((BusinessException) e).errorCode())
                .isEqualTo(ErrorCode.FORBIDDEN);
        verify(studyMeetingRepository, never()).findByStudyGroupIdForUpdate(any());
    }

    @Test
    @DisplayName("하차한_전_반장은_역할이_남아있어도_403")
    void 하차한_전_반장은_역할이_남아있어도_403() {
        givenLink();
        when(studyParticipantRepository.findByStudyId(STUDY_ID))
                .thenReturn(
                        List.of(
                                participant(
                                        LEADER_ACCOUNT_ID,
                                        GROUP_A,
                                        ParticipantRole.LEADER,
                                        ParticipantStatus.WITHDRAWN)));
        givenAccounts();

        assertThatThrownBy(() -> service.mark(DISCORD_STUDY_ID, request()))
                .isInstanceOf(BusinessException.class)
                .extracting(e -> ((BusinessException) e).errorCode())
                .isEqualTo(ErrorCode.FORBIDDEN);
    }

    @Test
    @DisplayName("출석은_조회_없이_반별_회차로_한_문장씩_찍는다")
    void 출석은_조회_없이_반별_회차로_한_문장씩_찍는다() {
        givenOneGroupStudy();
        givenMeetings(GROUP_A, List.of(meeting(1L, GROUP_A, Instant.now(), true)));
        givenAccounts();

        service.mark(DISCORD_STUDY_ID, request());

        // 기존 상태 보존(LATE·EXCUSED)과 중복 INSERT 방지는 markPresent 의 SQL 한 문장이 진다.
        // 그 보장은 H2 mock 으로 못 보므로 DiscordAttendanceIntegrationTest 가 검증한다.
        verify(studyAttendanceRepository)
                .markPresent(eq(LEADER_ACCOUNT_ID), eq(STUDY_ID), eq(GROUP_A), eq(1L), any());
        verify(studyAttendanceRepository)
                .markPresent(eq(MEMBER_ACCOUNT_ID), eq(STUDY_ID), eq(GROUP_A), eq(1L), any());
        verify(studyAttendanceRepository, never()).saveAll(any());
    }

    @Test
    @DisplayName("4시간_넘은_진행중_회차는_자동으로_닫고_다음_예정_회차를_시작한다")
    void 오래된_진행중_회차는_자동으로_닫고_다음_예정_회차를_시작한다() {
        // 1주차가 열린 채 방치됨 — 2주차 출석이 1주차에 쌓이는 버그 케이스
        StudyMeeting stale = meeting(1L, GROUP_A, Instant.now().minus(5, ChronoUnit.HOURS), true);
        StudyMeeting week2 =
                meeting(2L, GROUP_A, Instant.now().minus(30, ChronoUnit.MINUTES), false);
        givenOneGroupStudy();
        givenMeetings(GROUP_A, List.of(stale, week2));
        givenAccounts();

        DiscordAttendanceResponse response = service.mark(DISCORD_STUDY_ID, request());

        // 1주차는 닫히고, 2주차에 출석이 찍혀야 한다
        assertThat(stale.getEndAt()).isNotNull();
        assertThat(response.groups())
                .singleElement()
                .satisfies(g -> assertThat(g.meetingStarted()).isTrue());
        assertThat(week2.getStartAt()).isNotNull();
    }

    @Test
    @DisplayName("4시간_이내_진행중_회차는_닫지_않는다")
    void 창_안에_있는_진행중_회차는_닫지_않는다() {
        StudyMeeting recent = meeting(1L, GROUP_A, Instant.now().minus(3, ChronoUnit.HOURS), true);
        givenOneGroupStudy();
        givenMeetings(GROUP_A, List.of(recent));
        givenAccounts();

        service.mark(DISCORD_STUDY_ID, request());

        assertThat(recent.getEndAt()).isNull();
        assertThat(recent.getStartAt()).isNotNull();
    }

    @Test
    @DisplayName("연동_안된_유저는_에러가_아니라_unmatched_로_돌려준다")
    void 연동_안된_유저는_에러가_아니라_unmatched_로_돌려준다() {
        givenOneGroupStudy();
        givenMeetings(GROUP_A, List.of(meeting(1L, GROUP_A, Instant.now(), true)));
        when(accountRepository.findByDiscordIdIn(any()))
                .thenReturn(List.of(account(LEADER_ACCOUNT_ID, LEADER_DISCORD_ID)));

        DiscordAttendanceResponse response = service.mark(DISCORD_STUDY_ID, request());

        assertThat(response.unmatched()).containsExactly(MEMBER_DISCORD_ID);
        assertThat(response.groups().get(0).marked()).containsExactly(LEADER_DISCORD_ID);
    }

    // ── 클럽: 같은 프로그램의 두 기수 중 그날(KST)이 속한 달의 기수에 찍는다 ─────────────────────

    @Test
    @DisplayName("클럽은_말일까지_이번_달_기수에_찍는다")
    void 클럽은_말일까지_이번_달_기수에_찍는다() {
        Instant lastDay = ZonedDateTime.of(2027, 1, 31, 23, 59, 0, 0, KST).toInstant();
        givenClubOn(lastDay);
        givenClubCohort(STUDY_ID, GROUP_A, LocalDate.of(2027, 1, 1), lastDay);

        service.mark(DISCORD_STUDY_ID, request());

        verify(studyAttendanceRepository)
                .markPresent(eq(LEADER_ACCOUNT_ID), eq(STUDY_ID), eq(GROUP_A), eq(1L), any());
        verify(studyParticipantRepository, never()).findByStudyId(NEXT_COHORT_ID);
    }

    @Test
    @DisplayName("클럽은_1일부터_다음_달_기수에_찍는다")
    void 클럽은_1일부터_다음_달_기수에_찍는다() {
        Instant firstDay = ZonedDateTime.of(2027, 2, 1, 0, 0, 0, 0, KST).toInstant();
        givenClubOn(firstDay);
        givenClubCohort(NEXT_COHORT_ID, NEXT_COHORT_GROUP, LocalDate.of(2027, 2, 1), firstDay);

        service.mark(DISCORD_STUDY_ID, request());

        verify(studyAttendanceRepository)
                .markPresent(
                        eq(LEADER_ACCOUNT_ID),
                        eq(NEXT_COHORT_ID),
                        eq(NEXT_COHORT_GROUP),
                        eq(1L),
                        any());
        verify(studyParticipantRepository, never()).findByStudyId(STUDY_ID);
    }

    @Test
    @DisplayName("클럽에_그_달_기수가_없으면_404_이고_지난_기수에도_찍지_않는다")
    void 클럽에_그_달_기수가_없으면_404_이고_지난_기수에도_찍지_않는다() {
        givenClubOn(ZonedDateTime.of(2027, 2, 1, 9, 0, 0, 0, KST).toInstant());
        when(studyRepository.findByProgramIdAndCohortMonth(PROGRAM_ID, LocalDate.of(2027, 2, 1)))
                .thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.mark(DISCORD_STUDY_ID, request()))
                .isInstanceOf(BusinessException.class)
                .extracting(e -> ((BusinessException) e).errorCode())
                .isEqualTo(ErrorCode.NOT_FOUND);
        verify(studyParticipantRepository, never()).findByStudyId(any());
        verify(studyAttendanceRepository, never()).markPresent(any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("종료일이 다음 달로 넘어간 기수는 다음 기수가 시작하기 전까지 그 기수에 찍는다")
    void 기수_기간이_다음_달로_넘어가면_그_기수에_찍는다() {
        Instant now = ZonedDateTime.of(2027, 4, 2, 9, 0, 0, 0, KST).toInstant();
        givenClubOn(now);
        givenClubCohort(NEXT_COHORT_ID, NEXT_COHORT_GROUP, LocalDate.of(2027, 3, 1), now);
        Study march =
                withId(
                        Study.builder()
                                .programId(PROGRAM_ID)
                                .title("기수")
                                .startAt(ZonedDateTime.of(2027, 3, 1, 0, 0, 0, 0, KST).toInstant())
                                .endAt(ZonedDateTime.of(2027, 4, 5, 0, 0, 0, 0, KST).toInstant())
                                .build(),
                        NEXT_COHORT_ID);
        when(studyRepository
                        .findFirstByProgramIdAndCohortMonthNotNullAndStartAtLessThanEqualAndEndAtAfterOrderByStartAtDesc(
                                PROGRAM_ID, now, now))
                .thenReturn(Optional.of(march));
        when(studyRepository.findById(NEXT_COHORT_ID)).thenReturn(Optional.of(march));
        org.mockito.Mockito.lenient()
                .when(
                        studyRepository.findByProgramIdAndCohortMonth(
                                PROGRAM_ID, LocalDate.of(2027, 4, 1)))
                .thenReturn(
                        Optional.of(
                                withId(
                                        cohort(
                                                ZonedDateTime.of(2027, 4, 5, 0, 0, 0, 0, KST)
                                                        .toInstant()),
                                        STUDY_ID)));

        service.mark(DISCORD_STUDY_ID, request());

        verify(studyAttendanceRepository)
                .markPresent(
                        eq(LEADER_ACCOUNT_ID),
                        eq(NEXT_COHORT_ID),
                        eq(NEXT_COHORT_GROUP),
                        eq(1L),
                        any());
    }

    private void givenClubOn(Instant now) {
        when(clock.instant()).thenReturn(now);
        when(studyDiscordLinkRepository.findByDiscordStudyId(DISCORD_STUDY_ID))
                .thenReturn(Optional.of(link()));
        when(studyProgramRepository.findById(PROGRAM_ID))
                .thenReturn(Optional.of(program(StudyKind.CLUB)));
    }

    /** 그 달 기수 — 1일에 시작했고, 반장 · 크루가 한 반에 있으며, 그날 회차가 지금 열려 있다. */
    private void givenClubCohort(Long studyId, Long groupId, LocalDate month, Instant now) {
        Study cohort = withId(cohort(month.atStartOfDay(KST).toInstant()), studyId);
        // 진행 중 조회가 먼저 잡는 테스트는 이 달 조회를 타지 않는다
        org.mockito.Mockito.lenient()
                .when(studyRepository.findByProgramIdAndCohortMonth(PROGRAM_ID, month))
                .thenReturn(Optional.of(cohort));
        when(studyRepository.isClub(studyId)).thenReturn(true);
        when(studyRepository.findById(studyId)).thenReturn(Optional.of(cohort));
        when(studyParticipantRepository.findByStudyId(studyId))
                .thenReturn(
                        List.of(
                                participant(LEADER_ACCOUNT_ID, groupId, ParticipantRole.LEADER),
                                participant(MEMBER_ACCOUNT_ID, groupId, ParticipantRole.MEMBER)));
        Instant today = LocalDate.ofInstant(now, KST).atStartOfDay(KST).toInstant();
        givenMeetings(groupId, List.of(withId(new StudyMeeting(groupId, today, now, null), 1L)));
        givenAccounts();
    }

    private DiscordAttendanceRequest request() {
        return new DiscordAttendanceRequest(
                LEADER_DISCORD_ID, List.of(LEADER_DISCORD_ID, MEMBER_DISCORD_ID));
    }

    private void givenOneGroupStudy() {
        givenLink();
        when(studyParticipantRepository.findByStudyId(STUDY_ID))
                .thenReturn(
                        List.of(
                                participant(LEADER_ACCOUNT_ID, GROUP_A, ParticipantRole.LEADER),
                                participant(MEMBER_ACCOUNT_ID, GROUP_A, ParticipantRole.MEMBER)));
    }

    /** 일반 스터디 — 프로그램 하나에 기수 하나. */
    private void givenLink() {
        when(studyDiscordLinkRepository.findByDiscordStudyId(DISCORD_STUDY_ID))
                .thenReturn(Optional.of(link()));
        when(studyProgramRepository.findById(PROGRAM_ID))
                .thenReturn(Optional.of(program(StudyKind.STUDY)));
        when(studyRepository.findFirstByProgramIdOrderByIdDesc(PROGRAM_ID))
                .thenReturn(Optional.of(withId(cohort(null), STUDY_ID)));
    }

    private void givenMeetings(Long groupId, List<StudyMeeting> meetings) {
        when(studyMeetingRepository.findByStudyGroupIdForUpdate(groupId)).thenReturn(meetings);
    }

    private void givenKickoff(List<StudyMeeting> kickoffMeetings) {
        when(studyGroupRepository.findByStudyIdAndGroupType(STUDY_ID, GroupType.KICKOFF))
                .thenReturn(Optional.of(withId(StudyGroup.createKickoff(STUDY_ID), KICKOFF_GROUP)));
        when(studyMeetingRepository.findByStudyGroupIdForUpdate(KICKOFF_GROUP))
                .thenReturn(kickoffMeetings);
    }

    /** 응답은 번호만 주므로 어느 회차 행에 찍혔는지는 출석 쓰기로 본다. */
    private void verifyMarkedOn(Long groupId, Long meetingId) {
        verify(studyAttendanceRepository, atLeastOnce())
                .markPresent(any(), eq(STUDY_ID), eq(groupId), eq(meetingId), any());
    }

    private void givenAccounts() {
        when(accountRepository.findByDiscordIdIn(any()))
                .thenReturn(
                        List.of(
                                account(LEADER_ACCOUNT_ID, LEADER_DISCORD_ID),
                                account(MEMBER_ACCOUNT_ID, MEMBER_DISCORD_ID)));
    }

    private StudyDiscordLink link() {
        return new StudyDiscordLink(PROGRAM_ID, DISCORD_STUDY_ID, "1327394882193883140");
    }

    private StudyProgram program(StudyKind kind) {
        return withId(StudyProgram.builder().title("프로그램").studyKind(kind).build(), PROGRAM_ID);
    }

    private Study cohort(Instant startAt) {
        return Study.builder().programId(PROGRAM_ID).title("기수").startAt(startAt).build();
    }

    private StudyParticipant participant(Long accountId, Long groupId, ParticipantRole role) {
        return participant(accountId, groupId, role, ParticipantStatus.ACTIVE);
    }

    private StudyParticipant participant(
            Long accountId, Long groupId, ParticipantRole role, ParticipantStatus status) {
        return StudyParticipant.builder()
                .accountId(accountId)
                .studyGroupId(groupId)
                .studyId(STUDY_ID)
                .status(status)
                .participantRole(role)
                .joinedAt(Instant.now())
                .build();
    }

    private StudyAttendance attendance(Long accountId, AttendanceStatus status) {
        return StudyAttendance.builder()
                .accountId(accountId)
                .studyId(STUDY_ID)
                .studyGroupId(GROUP_A)
                .studyMeetingId(1L)
                .status(status)
                .build();
    }

    private Account account(Long id, String discordId) {
        Account account = new Account("a" + id + "@test.com", "n" + id, null, SystemRole.MEMBER);
        ReflectionTestUtils.setField(account, "discordId", discordId);
        return withId(account, id);
    }

    private StudyMeeting meeting(Long id, Long groupId, Instant scheduledAt, boolean started) {
        return withId(
                new StudyMeeting(groupId, scheduledAt, started ? scheduledAt : null, null), id);
    }

    /** 엔티티 ID 는 DB 가 채우므로 단위 테스트에서는 직접 넣는다. */
    private <T> T withId(T entity, Long id) {
        ReflectionTestUtils.setField(entity, "id", id);
        return entity;
    }
}
