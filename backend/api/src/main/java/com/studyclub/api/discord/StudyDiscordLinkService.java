package com.studyclub.api.discord;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.discord.StudyDiscordLink;
import com.studyclub.domain.discord.StudyDiscordLinkRepository;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyProgramRepository;
import com.studyclub.domain.study.StudyRepository;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 봇 create-study 를 불러 STUDY_DISCORD_LINK 를 만든다 (specs/discord-study-link/spec.md). 연결은 기수가 속한 프로그램에
 * 걸린다 — 클럽의 다음 기수는 같은 연결을 쓰므로 새로 만들지 않는다.
 *
 * <p><b>일부러 {@code @Transactional} 을 붙이지 않는다.</b> 봇은 느려질 수 있어서 그동안 DB 커넥션을 잡고 있으면 안 되고, 봇이 성공한 뒤 우리
 * 쪽이 롤백되면 디스코드에 고아 카테고리가 남는다. 조회와 저장은 리포지토리 각자의 짧은 트랜잭션이다.
 */
@Service
public class StudyDiscordLinkService {

    private static final Logger log = LoggerFactory.getLogger(StudyDiscordLinkService.class);
    private static final List<ParticipantStatus> HOLDS_ROLE = List.of(ParticipantStatus.ACTIVE);
    private static final int ROLE_BATCH_SIZE = 100;

    private final DiscordBotClient discordBotClient;
    private final StudyDiscordLinkRepository studyDiscordLinkRepository;
    private final StudyRepository studyRepository;
    private final StudyProgramRepository studyProgramRepository;
    private final AccountRepository accountRepository;
    private final StudyParticipantRepository studyParticipantRepository;
    private final TransactionTemplate transactionTemplate;
    private final String guildId;

    public StudyDiscordLinkService(
            DiscordBotClient discordBotClient,
            StudyDiscordLinkRepository studyDiscordLinkRepository,
            StudyRepository studyRepository,
            StudyProgramRepository studyProgramRepository,
            AccountRepository accountRepository,
            StudyParticipantRepository studyParticipantRepository,
            TransactionTemplate transactionTemplate,
            @Value("${discord.guild-id:}") String guildId) {
        this.guildId = guildId;
        this.discordBotClient = discordBotClient;
        this.studyDiscordLinkRepository = studyDiscordLinkRepository;
        this.studyRepository = studyRepository;
        this.studyProgramRepository = studyProgramRepository;
        this.accountRepository = accountRepository;
        this.studyParticipantRepository = studyParticipantRepository;
        this.transactionTemplate = transactionTemplate;
    }

    /**
     * 스터디 등록이 커밋된 뒤 부른다. 어떻게 실패해도 던지지 않는다 — 스터디는 이미 만들어졌고, 연결 없는 스터디는 정상 상태다. 봇이 설정되지 않은
     * 환경(로컬·테스트)에서는 부르지도 않는다.
     */
    public void linkAfterCreate(Long accountId, Long studyId) {
        if (!discordBotClient.isConfigured()) {
            log.info("스터디 {} 디스코드 연결 건너뜀: 봇 설정 없음", studyId);
            return;
        }
        if (studyDiscordLinkRepository.existsForStudy(studyId)) {
            log.info("스터디 {} 디스코드 연결 건너뜀: 같은 프로그램이 이미 연결됨", studyId);
            return;
        }
        try {
            create(accountId, studyId, findStudy(studyId), null);
        } catch (BusinessException e) {
            log.warn(
                    "스터디 {} 디스코드 연결 실패, POST /api/admin/studies/{}/discord-link 로 다시 붙인다: {}",
                    studyId,
                    studyId,
                    e.getMessage());
        } catch (RuntimeException e) {
            // 메시지는 남기지 않는다 — HTTP 클라이언트 예외 메시지에 헤더 값(API 키)이 실릴 수 있다
            log.warn(
                    "스터디 {} 디스코드 연결 실패 ({}), POST /api/admin/studies/{}/discord-link 로 다시 붙인다",
                    studyId,
                    e.getClass().getName(),
                    studyId);
        }
    }

    /**
     * 운영자가 다시 만들 때. 등록 직후의 자동 연결({@link #linkAfterCreate})과 달리 채널 주소가 있으면 거절한다.
     *
     * @param studyName 디스코드에 만들 이름. null 이면 스터디 제목
     */
    public StudyDiscordLinkResponse link(Long accountId, Long studyId, String studyName) {
        Study study = findStudy(studyId);
        // 이미 연결됨은 create 가 따로 알린다 — 여기서는 주소만 본다
        if (!study.canLinkDiscord(false)
                && !studyDiscordLinkRepository.existsByProgramId(study.getProgramId())) {
            throw new BusinessException(
                    ErrorCode.CONFLICT, "디스코드 채널 주소가 이미 있습니다. 주소를 지우고 저장하면 만들 수 있습니다.");
        }
        return create(accountId, studyId, study, studyName);
    }

    private Study findStudy(Long studyId) {
        return studyRepository
                .findById(studyId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "스터디를 찾을 수 없습니다."));
    }

    private StudyDiscordLinkResponse create(
            Long accountId, Long studyId, Study study, String studyName) {
        // 봇을 먼저 부르면 PROGRAM_ID UNIQUE 에 막혀 저장만 실패하고 디스코드에 고아 카테고리가 남는다
        if (studyDiscordLinkRepository.existsByProgramId(study.getProgramId())) {
            throw new BusinessException(ErrorCode.CONFLICT, "이미 디스코드에 연결된 스터디입니다.");
        }
        String discordUserId = accountRepository.findById(accountId).orElseThrow().getDiscordId();
        if (discordUserId == null || discordUserId.isBlank()) {
            throw new BusinessException(
                    ErrorCode.CONFLICT, "디스코드 계정을 연동한 계정만 디스코드 스터디를 만들 수 있습니다.");
        }

        String name = studyName != null ? studyName.trim() : study.getTitle();
        DiscordBotClient.CreatedStudy created = discordBotClient.createStudy(name, discordUserId);

        try {
            saveLink(studyId, study.getProgramId(), created);
        } catch (RuntimeException e) {
            log.error(
                    "스터디 {} 디스코드는 만들어졌는데 연결 저장 실패, 손으로 붙이거나 정리: category {}, role {}",
                    studyId,
                    created.discordStudyId(),
                    created.discordRoleId(),
                    e);
            throw e;
        }
        log.info(
                "스터디 {} 디스코드 연결: category {}, role {}",
                studyId,
                created.discordStudyId(),
                created.discordRoleId());
        try {
            syncExistingParticipants(
                    studyId,
                    study.getProgramId(),
                    created.discordStudyId(),
                    created.discordRoleId());
        } catch (RuntimeException e) {
            log.warn("스터디 {} 기존 참여자 role 부여 실패 ({}), 손으로 맞춘다", studyId, e.getClass().getName());
        }
        try {
            fillChannelUrl(studyId, discordUserId, created.discordStudyId());
        } catch (RuntimeException e) {
            log.warn("스터디 {} 디스코드 주소 채우기 실패 ({}), 손으로 넣는다", studyId, e.getClass().getName());
        }
        return new StudyDiscordLinkResponse(created.discordStudyId(), created.discordRoleId());
    }

    /** 스터디 디스코드 주소가 비어 있으면 방금 만든 카테고리의 첫 텍스트 채널 주소로 채운다. 캡틴이 넣어 둔 주소는 건드리지 않는다. 실패해도 연결은 그대로다. */
    private void fillChannelUrl(Long studyId, String requesterId, String discordStudyId) {
        if (guildId == null || guildId.isBlank()) {
            return;
        }
        String channelId =
                discordBotClient.getStudyChannels(requesterId, discordStudyId).stream()
                        .filter(c -> c.discordChannelType() == DiscordBotClient.ChannelType.TEXT)
                        .map(DiscordBotClient.StudyChannel::discordChannelId)
                        .findFirst()
                        .orElse(null);
        if (channelId == null) {
            return;
        }
        String url = "https://discord.com/channels/" + guildId + "/" + channelId;
        transactionTemplate.execute(
                status -> {
                    studyRepository
                            .findByIdForUpdate(studyId)
                            .filter(s -> s.getDiscordChannelUrl() == null)
                            .ifPresent(s -> s.changeDiscordChannelUrl(url));
                    return null;
                });
    }

    /**
     * 연결 직후 이미 ACTIVE 인 참여자에게 디스코드 role 을 부여한다. 늦게 연결된 스터디에서 기존 참여자가 음성 채널에 들어가지 못하는 문제를 해소한다. 연결이
     * 프로그램 단위라 같은 프로그램의 모든 기수에서 모은다. 실패해도 던지지 않는다 — 연결은 이미 저장됐고, 어긋난 role 은 손으로 맞춘다.
     */
    private void syncExistingParticipants(
            Long studyId, Long programId, String discordStudyId, String discordRoleId) {
        List<Long> accountIds =
                studyParticipantRepository.findAccountIdsByProgramIdAndStatusIn(
                        programId, HOLDS_ROLE);
        if (accountIds.isEmpty()) {
            return;
        }
        List<String> discordUserIds = accountRepository.findDiscordIdsByIdIn(accountIds);
        if (discordUserIds.isEmpty()) {
            log.info("스터디 {} 기존 참여자 중 디스코드 연동 계정 없음", studyId);
            return;
        }
        String requesterId = discordBotClient.systemUserId();
        for (int i = 0; i < discordUserIds.size(); i += ROLE_BATCH_SIZE) {
            List<String> batch =
                    discordUserIds.subList(i, Math.min(i + ROLE_BATCH_SIZE, discordUserIds.size()));
            DiscordBotClient.RoleChangeResult result =
                    discordBotClient.assignRole(requesterId, discordRoleId, discordStudyId, batch);
            if (!result.failed().isEmpty()) {
                log.warn("스터디 {} 기존 참여자 role 부여 일부 실패, 손으로 맞춘다: {}", studyId, result.failed());
            }
        }
        log.info("스터디 {} 기존 참여자 {} 명 디스코드 role 부여", studyId, discordUserIds.size());
    }

    /**
     * 봇을 기다리는 동안 스터디가 지워졌거나 다른 요청이 먼저 연결했을 수 있다. 스터디 행을 잠그고 다시 확인한 뒤 저장한다 — 삭제({@code
     * StudyService.delete})도 같은 행을 먼저 잠그므로 둘이 엇갈리지 않는다. 같은 클럽의 다른 기수에서 들어온 연결과는 프로그램 행 잠금으로 줄을 선다.
     * 트랜잭션은 이 저장만 감싸고 봇 호출은 밖에 둔다.
     */
    private void saveLink(Long studyId, Long programId, DiscordBotClient.CreatedStudy created) {
        transactionTemplate.execute(
                status -> {
                    if (studyRepository.findByIdForUpdate(studyId).isEmpty()) {
                        throw new BusinessException(
                                ErrorCode.NOT_FOUND, "디스코드를 만드는 사이 스터디가 삭제되었습니다.");
                    }
                    studyProgramRepository.findByIdForUpdate(programId);
                    if (studyDiscordLinkRepository.existsByProgramId(programId)) {
                        throw new BusinessException(
                                ErrorCode.CONFLICT, "디스코드를 만드는 사이 다른 요청이 먼저 연결했습니다.");
                    }
                    return studyDiscordLinkRepository.save(
                            new StudyDiscordLink(
                                    programId, created.discordStudyId(), created.discordRoleId()));
                });
    }
}
