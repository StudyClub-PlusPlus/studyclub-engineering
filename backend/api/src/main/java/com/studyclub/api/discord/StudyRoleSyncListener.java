package com.studyclub.api.discord;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.event.EventMeta;
import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.discord.StudyDiscordLink;
import com.studyclub.domain.discord.StudyDiscordLinkRepository;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipantJoined;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.participant.StudyParticipantRoleChanged;
import com.studyclub.domain.participant.StudyParticipantWithdrawn;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.util.StringUtils;

/**
 * 명부 편입({@code study_participant.joined}, DSC-07)·역할 변경({@code study_participant.role_changed},
 * DSC-08)·참여 중단({@code study_participant.withdrawn}, DSC-09)이 커밋되면 디스코드 role 을 명부에 맞춘다.
 *
 * <ul>
 *   <li>스터디 role — 기수가 속한 프로그램의 연결로 맞춘다. 그 프로그램의 어느 기수에든 명부에 있으면(ACTIVE) 붙이고, 어느 기수에도 없으면 뗀다
 *       (DSC-07 · DSC-09). 클럽은 다음 달 기수도 같은 카테고리·역할을 쓰므로, 다음 기수에서만 빠진 사람은 이번 기수에 참여 중이라 role 이 남는다.
 *       참여 완료(COMPLETED)는 회수 신호가 아니다 — 끝난 기수의 role 은 캡틴이 손으로 뗀다
 *   <li>navigator role — 진행 중 스터디(OPEN·ONGOING) 어디서든 활성 LEADER 면 붙이고, 아니면 뗀다 (DSC-08 · DSC-09). 길드에
 *       하나라 스터디 A 에서 LEADER 가 아니어도 B 에서 LEADER 면 role 을 유지한다
 * </ul>
 *
 * <p>커밋 뒤·별도 스레드에서 돈다 — 봇은 최대 30초 걸린다. 어떻게 실패해도 던지지 않는다: 명부는 이미 커밋됐고, 어긋난 role 은 운영자가 손으로 맞춘다. 봇
 * role 창구가 멱등이라 같은 신호가 두 번 와도 안전하다. 신호 순서는 뒤바뀔 수 있으므로({@code joined} 직후 {@code withdrawn}) 이벤트가 아니라
 * 명부의 지금 상태를 따른다.
 *
 * <p>같은 프로그램·계정은 {@link #roleLock} 으로 줄 세운다 — role 이 프로그램 단위라 기수가 달라도 같은 role 을 바꾼다. 잠금 안에서 최신 명부를
 * 읽고 봇을 부르므로, 커밋마다 구독자가 하나씩 뒤따르는 한 마지막 구독자가 최신 상태를 반영한다.
 */
@Component
public class StudyRoleSyncListener {

    private static final Logger log = LoggerFactory.getLogger(StudyRoleSyncListener.class);
    private static final List<ParticipantStatus> HOLDS_ROLE = List.of(ParticipantStatus.ACTIVE);
    // shortcut: JVM 안 잠금이라 API 인스턴스가 하나일 때만 줄이 선다, 여러 대로 늘리면 DB 잠금이나 outbox 로 바꾼다
    private static final Object[] ROLE_LOCKS = new Object[64];

    static {
        Arrays.setAll(ROLE_LOCKS, i -> new Object());
    }

    private final DiscordBotClient discordBotClient;
    private final StudyParticipantRepository studyParticipantRepository;
    private final StudyDiscordLinkRepository studyDiscordLinkRepository;
    private final AccountRepository accountRepository;
    private final String guildId;

    public StudyRoleSyncListener(
            DiscordBotClient discordBotClient,
            StudyParticipantRepository studyParticipantRepository,
            StudyDiscordLinkRepository studyDiscordLinkRepository,
            AccountRepository accountRepository,
            @Value("${discord.guild-id:}") String guildId) {
        this.discordBotClient = discordBotClient;
        this.studyParticipantRepository = studyParticipantRepository;
        this.studyDiscordLinkRepository = studyDiscordLinkRepository;
        this.accountRepository = accountRepository;
        this.guildId = guildId;
    }

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onJoined(StudyParticipantJoined event) {
        sync(event.name(), event.meta(), event.studyId(), event.accountId(), null);
    }

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onWithdrawn(StudyParticipantWithdrawn event) {
        sync(event.name(), event.meta(), event.studyId(), event.accountId(), event.discordUserId());
        if (event.participantRole() == ParticipantRole.LEADER) {
            syncNavigator(event.name(), event.meta(), event.accountId(), event.discordUserId());
        }
    }

    /** 역할이 LEADER 로 바뀌거나 LEADER 에서 바뀌면 navigator role 을 명부에 맞춘다 (DSC-08). */
    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onRoleChanged(StudyParticipantRoleChanged event) {
        if (event.previousRole() == ParticipantRole.LEADER
                || event.newRole() == ParticipantRole.LEADER) {
            syncNavigator(event.name(), event.meta(), event.accountId(), null);
        }
    }

    private void sync(
            String eventName,
            EventMeta meta,
            Long studyId,
            Long accountId,
            String discordIdAtWithdrawal) {
        if (!discordBotClient.isConfigured()) {
            log.info("{} {}: 스터디 role 맞추기 건너뜀, 봇 설정 없음", eventName, meta.eventId());
            return;
        }
        try {
            Optional<StudyDiscordLink> link = studyDiscordLinkRepository.findForStudy(studyId);
            if (link.isEmpty()) {
                log.info("{} {}: 스터디 {} 는 디스코드 연결 없음", eventName, meta.eventId(), studyId);
                return;
            }
            synchronized (roleLock(link.get().getProgramId(), accountId)) {
                syncStudyRole(
                        eventName, meta, link.get(), studyId, accountId, discordIdAtWithdrawal);
            }
        } catch (BusinessException e) {
            log.warn(
                    "{} {}: 스터디 {} 계정 {} 스터디 role 맞추기 실패, 손으로 맞춘다: {}",
                    eventName,
                    meta.eventId(),
                    studyId,
                    accountId,
                    e.getMessage());
        } catch (RuntimeException e) {
            // 메시지는 남기지 않는다 — HTTP 클라이언트 예외 메시지에 헤더 값(API 키)이 실릴 수 있다
            log.warn(
                    "{} {}: 스터디 {} 계정 {} 스터디 role 맞추기 실패 ({}), 손으로 맞춘다",
                    eventName,
                    meta.eventId(),
                    studyId,
                    accountId,
                    e.getClass().getName());
        }
    }

    private void syncStudyRole(
            String eventName,
            EventMeta meta,
            StudyDiscordLink link,
            Long studyId,
            Long accountId,
            String discordIdAtWithdrawal) {
        Long programId = link.getProgramId();
        boolean holds =
                studyParticipantRepository.existsByProgramIdAndAccountIdAndStatusIn(
                        programId, accountId, HOLDS_ROLE);
        // 뗄 때는 중단 시점의 ID 가 먼저다 — 그사이 연결을 해제했으면 지금 계정에는 ID 가 없다
        Optional<String> discordUserId =
                Optional.ofNullable(holds ? null : discordIdAtWithdrawal)
                        .filter(StringUtils::hasText)
                        .or(
                                () ->
                                        accountRepository
                                                .findById(accountId)
                                                .map(Account::getDiscordId)
                                                .filter(StringUtils::hasText));
        if (discordUserId.isEmpty()) {
            log.info("{} {}: 계정 {} 은 디스코드 미연동", eventName, meta.eventId(), accountId);
            return;
        }
        if (!holds && heldByAnotherAccount(discordUserId.get(), accountId, programId)) {
            log.info(
                    "{} {}: 스터디 {} 계정 {} 의 디스코드 ID 는 같은 프로그램에 참여 중인 다른 계정으로 옮겨 가 role 을 둔다",
                    eventName,
                    meta.eventId(),
                    studyId,
                    accountId);
            return;
        }

        String requesterId = discordBotClient.systemUserId();
        String roleId = link.getDiscordRoleId();
        String discordStudyId = link.getDiscordStudyId();
        List<String> users = List.of(discordUserId.get());
        DiscordBotClient.RoleChangeResult result =
                holds
                        ? discordBotClient.assignRole(requesterId, roleId, discordStudyId, users)
                        : discordBotClient.removeRole(requesterId, roleId, discordStudyId, users);
        String action = holds ? "부여" : "회수";
        if (!result.failed().isEmpty()) {
            // 부여의 NOT_IN_GUILD 는 연동 뒤 길드를 나간 사람이다 — 다시 들어오면 손으로 붙인다
            log.warn(
                    "{} {}: 스터디 {} 계정 {} 스터디 role {} 실패 (봇 응답), 손으로 맞춘다: {}",
                    eventName,
                    meta.eventId(),
                    studyId,
                    accountId,
                    action,
                    result.failed());
            return;
        }
        log.info(
                "{} {}: 스터디 {} 계정 {} 스터디 role {}",
                eventName,
                meta.eventId(),
                studyId,
                accountId,
                action);
    }

    private void syncNavigator(
            String eventName, EventMeta meta, Long accountId, String discordIdAtEvent) {
        if (!discordBotClient.isConfigured()) {
            log.info("{} {}: navigator role 맞추기 건너뜀, 봇 설정 없음", eventName, meta.eventId());
            return;
        }
        if (!StringUtils.hasText(guildId)) {
            log.info("{} {}: navigator role 맞추기 건너뜀, 길드 ID 없음", eventName, meta.eventId());
            return;
        }
        try {
            synchronized (roleLock(null, accountId)) {
                syncNavigatorRole(eventName, meta, accountId, discordIdAtEvent);
            }
        } catch (BusinessException e) {
            log.warn(
                    "{} {}: 계정 {} navigator role 맞추기 실패, 손으로 맞춘다: {}",
                    eventName,
                    meta.eventId(),
                    accountId,
                    e.getMessage());
        } catch (RuntimeException e) {
            log.warn(
                    "{} {}: 계정 {} navigator role 맞추기 실패 ({}), 손으로 맞춘다",
                    eventName,
                    meta.eventId(),
                    accountId,
                    e.getClass().getName());
        }
    }

    private void syncNavigatorRole(
            String eventName, EventMeta meta, Long accountId, String discordIdAtEvent) {
        boolean holds =
                studyParticipantRepository.existsActiveNavigatorInAnyActiveStudy(
                        accountId, Instant.now());
        // 뗄 때는 이벤트 시점의 ID 가 먼저다 — 그사이 연결을 해제해도 옛 계정에서 role 을 뗀다
        Optional<String> discordUserId =
                Optional.ofNullable(!holds ? discordIdAtEvent : null)
                        .filter(StringUtils::hasText)
                        .or(
                                () ->
                                        accountRepository
                                                .findById(accountId)
                                                .map(Account::getDiscordId)
                                                .filter(StringUtils::hasText));
        if (discordUserId.isEmpty()) {
            log.info(
                    "{} {}: 계정 {} 은 디스코드 미연동, navigator role 건너뜀",
                    eventName,
                    meta.eventId(),
                    accountId);
            return;
        }
        if (!holds && navigatorHeldByAnotherAccount(discordUserId.get(), accountId)) {
            log.info(
                    "{} {}: 계정 {} 의 디스코드 ID 는 네비게이터인 다른 계정으로 옮겨 가 navigator role 을 둔다",
                    eventName,
                    meta.eventId(),
                    accountId);
            return;
        }
        String requesterId = discordBotClient.systemUserId();
        List<String> users = List.of(discordUserId.get());
        // navigator role 은 길드에 하나라 스터디가 없다 — discordStudyId 는 봇이 로그에만 쓰므로 길드 ID 를 싣는다
        DiscordBotClient.RoleChangeResult result =
                holds
                        ? discordBotClient.assignNavigatorRole(requesterId, guildId, users)
                        : discordBotClient.removeNavigatorRole(requesterId, guildId, users);
        String action = holds ? "부여" : "회수";
        if (!result.failed().isEmpty()) {
            log.warn(
                    "{} {}: 계정 {} navigator role {} 실패 (봇 응답), 손으로 맞춘다: {}",
                    eventName,
                    meta.eventId(),
                    accountId,
                    action,
                    result.failed());
            return;
        }
        log.info("{} {}: 계정 {} navigator role {}", eventName, meta.eventId(), accountId, action);
    }

    // 연결 해제 뒤 같은 디스코드 ID 를 다른 계정이 연동해 같은 프로그램에 들어왔으면, 옛 계정의 중단으로 그 role 을 떼지 않는다
    private boolean heldByAnotherAccount(String discordUserId, Long accountId, Long programId) {
        return accountRepository
                .findByDiscordId(discordUserId)
                .filter(owner -> !owner.getId().equals(accountId))
                .filter(
                        owner ->
                                studyParticipantRepository.existsByProgramIdAndAccountIdAndStatusIn(
                                        programId, owner.getId(), HOLDS_ROLE))
                .isPresent();
    }

    // 회수가 늦게 도는 사이 같은 디스코드 ID 를 이어받은 계정이 네비게이터면 옛 계정의 회수로 role 을 떼지 않는다
    private boolean navigatorHeldByAnotherAccount(String discordUserId, Long accountId) {
        return accountRepository
                .findByDiscordId(discordUserId)
                .filter(owner -> !owner.getId().equals(accountId))
                .filter(
                        owner ->
                                studyParticipantRepository.existsActiveNavigatorInAnyActiveStudy(
                                        owner.getId(), Instant.now()))
                .isPresent();
    }

    /** 같은 프로그램·계정의 스터디 role 을 바꾸는 구독자가 잡는 잠금. navigator role 은 프로그램 자리에 null 을 넣는다. */
    static Object roleLock(Long programId, Long accountId) {
        return ROLE_LOCKS[Math.floorMod(Objects.hash(programId, accountId), ROLE_LOCKS.length)];
    }
}
