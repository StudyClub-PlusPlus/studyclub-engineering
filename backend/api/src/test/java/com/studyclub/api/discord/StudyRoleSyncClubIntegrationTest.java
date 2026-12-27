package com.studyclub.api.discord;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.studyclub.common.event.EventMeta;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.discord.StudyDiscordLink;
import com.studyclub.domain.discord.StudyDiscordLinkRepository;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantJoined;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.participant.StudyParticipantWithdrawn;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyCategory;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyKind;
import com.studyclub.domain.study.StudyProgram;
import com.studyclub.domain.study.StudyProgramRepository;
import com.studyclub.domain.study.StudyRepository;
import com.studyclub.domain.study.StudyStatus;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * 클럽의 두 기수(같은 프로그램, 다른 달)가 한 연결을 쓸 때 role 판정이 실제 명부 조회로 맞는지. 봇만 목이고 저장소는 실제다 — 판정의 세부는 {@link
 * StudyRoleSyncListenerTest} 가 본다.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
class StudyRoleSyncClubIntegrationTest {

    private static final AtomicLong NEXT_ACCOUNT_ID = new AtomicLong(23_500L);
    private static final String SYSTEM_ID = "1327394882193880000";
    private static final DiscordBotClient.RoleChangeResult OK =
            new DiscordBotClient.RoleChangeResult(1, List.of());

    @Autowired StudyProgramRepository studyProgramRepository;
    @Autowired StudyRepository studyRepository;
    @Autowired StudyGroupRepository studyGroupRepository;
    @Autowired StudyParticipantRepository studyParticipantRepository;
    @Autowired StudyDiscordLinkRepository studyDiscordLinkRepository;
    @Autowired AccountRepository accountRepository;
    @Autowired JdbcTemplate jdbcTemplate;

    private final DiscordBotClient bot = mock(DiscordBotClient.class);
    private StudyRoleSyncListener listener;

    private Long accountId;
    private String discordUserId;
    private StudyDiscordLink link;
    private Study january;
    private Study february;

    @BeforeEach
    void 클럽_두_기수와_프로그램의_연결() {
        when(bot.isConfigured()).thenReturn(true);
        when(bot.systemUserId()).thenReturn(SYSTEM_ID);
        when(bot.assignRole(anyString(), anyString(), anyString(), anyList())).thenReturn(OK);
        when(bot.removeRole(anyString(), anyString(), anyString(), anyList())).thenReturn(OK);
        listener =
                new StudyRoleSyncListener(
                        bot,
                        studyParticipantRepository,
                        studyDiscordLinkRepository,
                        accountRepository,
                        "");

        accountId = NEXT_ACCOUNT_ID.getAndIncrement();
        discordUserId = snowflake();
        insertAccount(accountId, discordUserId);

        StudyProgram club =
                studyProgramRepository.save(
                        StudyProgram.builder().title("역할 클럽").studyKind(StudyKind.CLUB).build());
        january = cohort(club, LocalDate.of(2099, 1, 1));
        february = cohort(club, LocalDate.of(2099, 2, 1));
        link =
                studyDiscordLinkRepository.save(
                        new StudyDiscordLink(club.getId(), snowflake(), snowflake()));
    }

    @Test
    @DisplayName("다음_달_기수에_새로_신청해_들어온_사람은_클럽의_role_을_받는다")
    void 다음_달_기수의_새_참여자는_클럽의_role_을_받는다() {
        StudyParticipant joined = participate(february, ParticipantStatus.ACTIVE);

        listener.onJoined(
                new StudyParticipantJoined(
                        EventMeta.now(accountId),
                        february.getId(),
                        joined.getId(),
                        accountId,
                        ParticipantRole.MEMBER));

        verify(bot)
                .assignRole(
                        SYSTEM_ID,
                        link.getDiscordRoleId(),
                        link.getDiscordStudyId(),
                        List.of(discordUserId));
    }

    @Test
    @DisplayName("다음_달_기수에서만_중단하고_이번_달_기수에_참여_중이면_role_을_떼지_않는다")
    void 한_기수에서만_중단하면_role_을_둔다() {
        participate(january, ParticipantStatus.ACTIVE);
        StudyParticipant withdrawn = participate(february, ParticipantStatus.WITHDRAWN);

        listener.onWithdrawn(withdrawnEvent(february, withdrawn));

        verify(bot, never()).removeRole(any(), any(), any(), any());
        // 판정이 끝까지 돌았다 — 아직 참여 중이라 role 을 다시 맞춘다
        verify(bot)
                .assignRole(
                        SYSTEM_ID,
                        link.getDiscordRoleId(),
                        link.getDiscordStudyId(),
                        List.of(discordUserId));
    }

    @Test
    @DisplayName("어느_기수에도_참여_중이_아니면_role_을_뗀다")
    void 어느_기수에도_참여_중이_아니면_role_을_뗀다() {
        participate(january, ParticipantStatus.COMPLETED);
        StudyParticipant withdrawn = participate(february, ParticipantStatus.WITHDRAWN);

        listener.onWithdrawn(withdrawnEvent(february, withdrawn));

        verify(bot)
                .removeRole(
                        SYSTEM_ID,
                        link.getDiscordRoleId(),
                        link.getDiscordStudyId(),
                        List.of(discordUserId));
    }

    private StudyParticipantWithdrawn withdrawnEvent(Study cohort, StudyParticipant participant) {
        return new StudyParticipantWithdrawn(
                EventMeta.now(accountId),
                cohort.getId(),
                participant.getId(),
                accountId,
                ParticipantRole.MEMBER,
                discordUserId);
    }

    private Study cohort(StudyProgram club, LocalDate month) {
        Study study =
                studyRepository.save(
                        Study.builder()
                                .programId(club.getId())
                                .title("역할 클럽 " + month.getMonthValue() + "월")
                                .oneLineSummary("테스트용")
                                .category(StudyCategory.ALGORITHM)
                                .description("설명")
                                .status(StudyStatus.OPEN)
                                .startAt(month.atStartOfDay(ZoneOffset.UTC).toInstant())
                                .cohortMonth(month)
                                .build());
        studyGroupRepository.save(StudyGroup.defaultOf(study.getId()));
        return study;
    }

    private StudyParticipant participate(Study cohort, ParticipantStatus status) {
        Long groupId = studyGroupRepository.findByStudyId(cohort.getId()).getFirst().getId();
        return studyParticipantRepository.save(
                StudyParticipant.builder()
                        .accountId(accountId)
                        .studyGroupId(groupId)
                        .studyId(cohort.getId())
                        .status(status)
                        .participantRole(ParticipantRole.MEMBER)
                        .joinedAt(Instant.now())
                        .build());
    }

    private void insertAccount(Long id, String discordId) {
        Timestamp now = Timestamp.from(Instant.now());
        jdbcTemplate.update(
                "INSERT INTO ACCOUNT (REAL_NAME, JOB_TITLE, COUNTRY_CODE, CITY, ID, EMAIL, NICKNAME, SYSTEM_ROLE, TIME_ZONE, DISCORD_ID,"
                        + " ONBOARDING_COMPLETED_AT, CREATED_AT, UPDATED_AT)"
                        + " VALUES ('홍길동', 'BE', 'KR', 'Seoul', ?, ?, ?, 'MEMBER', 'Asia/Seoul', ?, ?, ?, ?)",
                id,
                "role-club-" + id + "@example.test",
                "role_club_" + id,
                discordId,
                now,
                now,
                now);
    }

    private static String snowflake() {
        return String.valueOf(
                ThreadLocalRandom.current().nextLong(100_000_000_000_000_000L, Long.MAX_VALUE));
    }
}
