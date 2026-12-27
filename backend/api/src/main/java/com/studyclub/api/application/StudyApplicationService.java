package com.studyclub.api.application;

import com.studyclub.api.application.StudyApplicationRequests.SubmitStudyApplicationRequest;
import com.studyclub.api.application.StudyApplicationResponses.MyStudyApplicationResponse;
import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.AccountActivatedEvent;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.ActivationAction;
import com.studyclub.domain.application.ApplicationDay;
import com.studyclub.domain.application.ApplicationFormQuestion;
import com.studyclub.domain.application.ApplicationQuestionSnapshot;
import com.studyclub.domain.application.ApplicationQuestionVersion;
import com.studyclub.domain.application.StudyApplication;
import com.studyclub.domain.application.StudyApplicationAnswer;
import com.studyclub.domain.application.StudyApplicationRepository;
import com.studyclub.domain.application.StudyApplicationSubmitted;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantJoined;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.GroupType;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyRecruitment;
import com.studyclub.domain.study.StudyRecruitmentRepository;
import com.studyclub.domain.study.StudyRepository;
import com.studyclub.domain.study.StudyStatus;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

@Service
public class StudyApplicationService {

    private static final Logger log = LoggerFactory.getLogger(StudyApplicationService.class);

    private final StudyRepository studyRepository;
    private final StudyRecruitmentRepository studyRecruitmentRepository;
    private final AccountRepository accountRepository;
    private final StudyApplicationRepository studyApplicationRepository;
    private final ObjectMapper objectMapper;
    private final StudyParticipantRepository studyParticipantRepository;
    private final ApplicationEventPublisher eventPublisher;
    private final StudyGroupRepository studyGroupRepository;
    private final ApplicationFormQuestionReader formQuestionReader;

    public StudyApplicationService(
            StudyRepository studyRepository,
            StudyRecruitmentRepository studyRecruitmentRepository,
            StudyApplicationRepository studyApplicationRepository,
            StudyParticipantRepository studyParticipantRepository,
            AccountRepository accountRepository,
            ObjectMapper objectMapper,
            ApplicationEventPublisher eventPublisher,
            StudyGroupRepository studyGroupRepository,
            ApplicationFormQuestionReader formQuestionReader) {
        this.studyRepository = studyRepository;
        this.studyRecruitmentRepository = studyRecruitmentRepository;
        this.accountRepository = accountRepository;
        this.studyApplicationRepository = studyApplicationRepository;
        this.objectMapper = objectMapper;
        this.studyParticipantRepository = studyParticipantRepository;
        this.eventPublisher = eventPublisher;
        this.studyGroupRepository = studyGroupRepository;
        this.formQuestionReader = formQuestionReader;
    }

    // REPEATABLE READ 면 잠금 전 첫 SELECT 에서 스냅샷이 고정돼 잠금 뒤 정원 COUNT 가 앞 신청의 커밋을 못 본다
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Long submit(Long accountId, Long studyId, SubmitStudyApplicationRequest request) {
        Account account =
                accountRepository
                        .findByIdForUpdate(accountId)
                        .orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED));
        if (!account.isDiscordLinked()) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "디스코드 연동이 필요합니다.");
        }

        Study study =
                studyRepository
                        .findByIdForUpdate(studyId)
                        .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
        if (isWithdrawn(accountId, studyId)) {
            throw new BusinessException(ErrorCode.STUDY_WITHDRAWN);
        }
        if (studyApplicationRepository.existsByStudyIdAndAccountId(studyId, accountId)) {
            throw new BusinessException(ErrorCode.CONFLICT, "이미 신청한 스터디입니다.");
        }
        if (isParticipating(accountId, studyId)) {
            throw new BusinessException(ErrorCode.CONFLICT, "이미 참여 중인 스터디입니다.");
        }
        // 신청은 OPEN 에서만 받는다. isPubliclyVisible() 은 「DRAFT 가 아니다」(조회 공개)라 진행 중·종료도 참이다
        if (study.getStatus() != StudyStatus.OPEN) {
            throw new BusinessException(ErrorCode.NOT_FOUND);
        }
        // 끝난 스터디는 받지 않는다 — 종료일이 지나 스케줄러가 ENDED 로 저장하기 전 1분이다. 완료 전환으로 ACTIVE 가 줄면 정원이 다시 비고,
        // 신청서 없는 완료 행이 아래 joinRoster 에서 되살아난다
        if (study.isEnded(Instant.now())) {
            throw new BusinessException(ErrorCode.CONFLICT, "모집이 마감되었습니다.");
        }
        StudyRecruitment recruitment = openRecruitment(studyId);
        checkCapacity(recruitment, studyId);
        List<ApplicationFormQuestion> questions = formQuestionReader.questionsOf(study);
        List<ApplicationQuestionSnapshot> questionsSnapshot =
                ApplicationQuestionSnapshot.snapshotOf(questions);
        checkQuestionVersion(request.questionVersion(), questionsSnapshot);
        StudyApplicationAnswer answer = normalizeAnswer(study, request, questions);
        StudyApplication application =
                StudyApplication.builder()
                        .accountId(accountId)
                        .recruitmentId(recruitment.getId())
                        .formAnswer(writeAnswer(answer, studyId))
                        .questionsSnapshot(questionsSnapshot)
                        .build();

        StudyApplication saved = studyApplicationRepository.save(application);
        StudyParticipant participant = joinRoster(accountId, studyId);
        saveDiscordNicknameIfAbsent(account, answer.discordNickname());
        eventPublisher.publishEvent(
                StudyApplicationSubmitted.of(
                        saved.getId(),
                        studyId,
                        study.getTitle(),
                        accountId,
                        account.getNickname()));
        eventPublisher.publishEvent(StudyParticipantJoined.of(accountId, participant));
        // 첫 활성화 — 계정 행을 잠근 트랜잭션이라 행사 신청과 동시에 와도 한쪽만 기록한다 (specs/analytics 「활성화」)
        if (account.activate(ActivationAction.STUDY_APPLIED, Instant.now())) {
            eventPublisher.publishEvent(AccountActivatedEvent.byStudy(accountId, studyId));
        }
        return saved.getId();
    }

    // 신청서는 열려 있는 모집 회차(없으면 가장 최근 회차) 것을 먼저 보고, 없으면 이 스터디 다른 회차의 것을 본다.
    // 제출이 스터디 전체로 중복을 막으므로 applied 도 스터디 전체 기준이다.
    // 신청서가 없어도 참여 중이면(이어서 참여) applied 다 — 화면이 409 가 날 신청하기를 열지 않게
    @Transactional(readOnly = true)
    public MyStudyApplicationResponse findMine(Long accountId, Long studyId) {
        // 탈퇴해도 신청서는 남는다 — 계정이 지워진 토큰으로는 조회하지 못하게 submit 과 같이 401
        if (!accountRepository.existsById(accountId)) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED);
        }
        if (!studyRepository.existsById(studyId)) {
            throw new BusinessException(ErrorCode.NOT_FOUND);
        }
        boolean withdrawn = isWithdrawn(accountId, studyId);
        return currentRecruitment(studyId)
                .flatMap(
                        recruitment ->
                                studyApplicationRepository.findByRecruitmentIdAndAccountId(
                                        recruitment.getId(), accountId))
                .or(
                        () ->
                                studyApplicationRepository
                                        .findByStudyIdAndAccountIdOrderByIdDesc(studyId, accountId)
                                        .stream()
                                        .findFirst())
                .map(
                        application ->
                                new MyStudyApplicationResponse(
                                        true,
                                        application.getId(),
                                        application.getCreatedAt(),
                                        withdrawn))
                .orElseGet(
                        () ->
                                new MyStudyApplicationResponse(
                                        isParticipating(accountId, studyId),
                                        null,
                                        null,
                                        withdrawn));
    }

    private boolean isParticipating(Long accountId, Long studyId) {
        return studyParticipantRepository.existsByStudyIdAndAccountIdAndStatusIn(
                studyId, accountId, List.of(ParticipantStatus.ACTIVE));
    }

    private boolean isWithdrawn(Long accountId, Long studyId) {
        return studyParticipantRepository.existsByStudyIdAndAccountIdAndStatusIn(
                studyId, accountId, List.of(ParticipantStatus.WITHDRAWN));
    }

    private Optional<StudyRecruitment> currentRecruitment(Long studyId) {
        return studyRecruitmentRepository.findOpenByStudyIdOrderByStartAtDesc(studyId).stream()
                .findFirst()
                .or(
                        () ->
                                studyRecruitmentRepository
                                        .findFirstByStudyIdOrderByStartAtDescIdDesc(studyId));
    }

    // 질문 버전을 보내지 않은 요청은 이 필드를 모르는 옛 화면이다 — 배포 사이에 그 신청을 막지 않는다
    private void checkQuestionVersion(
            String requestedVersion, List<ApplicationQuestionSnapshot> questionsSnapshot) {
        if (requestedVersion != null
                && !requestedVersion.equals(ApplicationQuestionVersion.of(questionsSnapshot))) {
            throw new BusinessException(ErrorCode.APPLICATION_FORM_CHANGED);
        }
    }

    private void checkCapacity(StudyRecruitment recruitment, Long studyId) {
        long activeCrewCount =
                studyParticipantRepository.countByStudyIdAndStatusAndParticipantRoleIn(
                        studyId, ParticipantStatus.ACTIVE, ParticipantRole.CAPACITY_ROLES);
        if (recruitment.isFull(activeCrewCount)) {
            throw new BusinessException(ErrorCode.CONFLICT, "정원이 가득 찼습니다.");
        }
    }

    // 신청이 명부를 늘리므로 회차 행을 잠근 뒤 정원을 센다 — 마지막 한 자리에 두 명이 동시에 들어오지 않게.
    // 잠금 순서는 신청 계정 → 스터디 → 모집 회차. 스터디 잠금은 담당자 변경·탈퇴와 메일 예약도 직렬화한다.
    private StudyRecruitment openRecruitment(Long studyId) {
        Long recruitmentId =
                studyRecruitmentRepository.findOpenByStudyIdOrderByStartAtDesc(studyId).stream()
                        .findFirst()
                        .map(StudyRecruitment::getId)
                        .orElseThrow(
                                () -> new BusinessException(ErrorCode.CONFLICT, "모집이 마감되었습니다."));
        return studyRecruitmentRepository
                .findByIdForUpdate(recruitmentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.CONFLICT, "모집이 마감되었습니다."));
    }

    // 신청 제출 = 명부 편입. 기본 반에 넣고, 반을 나누면 캡틴이 옮긴다.
    // 이 스터디 명부에서 빠졌던 사람(ACTIVE·WITHDRAWN 은 앞에서 409)은 옛 행을 되살린다.
    // 새 행이든 되살린 행이든 들어온 행을 돌려준다 — study_participant.joined 는 둘 다 낸다
    private StudyParticipant joinRoster(Long accountId, Long studyId) {
        Instant now = Instant.now();
        return studyParticipantRepository
                .findFirstByStudyIdAndAccountId(studyId, accountId)
                .map(
                        former -> {
                            former.rejoinByApplication(now);
                            return former;
                        })
                .orElseGet(
                        () ->
                                studyParticipantRepository.save(
                                        StudyParticipant.joinByApplication(
                                                accountId, studyId, defaultGroupId(studyId), now)));
    }

    // 기본 반은 처음 만든 일반 반이다 — 킥오프 반에는 신청자를 넣지 않는다 (반 삭제 · 참여 명단과 같은 기준).
    // 기본 반이 없는 스터디(기본 반을 만들기 전에 등록된 것)는 첫 신청 때 만든다.
    // 모집 회차 행을 잠근 뒤라 같은 스터디의 첫 신청 둘이 기본 반을 두 개 만들지 않는다
    private Long defaultGroupId(Long studyId) {
        return studyGroupRepository
                .findFirstByStudyIdAndGroupTypeOrderByIdAsc(studyId, GroupType.REGULAR)
                .orElseGet(() -> studyGroupRepository.save(StudyGroup.defaultOf(studyId)))
                .getId();
    }

    /** 계정에 별명이 없을 때만 신청 값을 계정에도 저장한다. 이미 있으면 덮어쓰지 않는다 (2026-12-24). */
    private static void saveDiscordNicknameIfAbsent(Account account, String submitted) {
        String stored = account.getDiscordNickname();
        if (stored == null || stored.isBlank()) {
            account.changeDiscordNickname(submitted);
        }
    }

    /** 별명은 요청 값을 신청서에 남긴다. 신청 폼은 계정 별명으로 미리 채우고 지원자가 고칠 수 있다. */
    private StudyApplicationAnswer normalizeAnswer(
            Study study,
            SubmitStudyApplicationRequest request,
            List<ApplicationFormQuestion> questions) {
        boolean club = studyRepository.isClub(study.getId());
        return StudyApplicationAnswer.create(
                request.discordNickname(),
                // 클럽(POL-0012)이거나 캡틴이 문항을 끈 폼이면 실려 온 값(예전 화면)은 검사 없이 버린다
                !club && formQuestionReader.asksAvailableDays(study)
                        ? request.availableDays()
                        : null,
                // 클럽은 받지 않는다 — 문항을 보여 주던 예전 화면이 보낸 값은 버린다
                club ? null : request.scheduleAgreed(),
                request.answers(),
                study.requiresScheduleAgreement(club),
                questions);
    }

    private String writeAnswer(StudyApplicationAnswer answer, Long studyId) {
        Map<String, Object> value = new LinkedHashMap<>();
        value.put("discordNickname", answer.discordNickname());
        value.put(
                "availableDays", answer.availableDays().stream().map(ApplicationDay::key).toList());
        if (answer.scheduleAgreed() != null) {
            value.put("scheduleAgreed", answer.scheduleAgreed());
        }
        value.put("answers", answer.answers());
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JacksonException e) {
            log.error("신청 답변 직렬화 실패 — studyId={}", studyId);
            throw new BusinessException(ErrorCode.INTERNAL_ERROR);
        }
    }
}
