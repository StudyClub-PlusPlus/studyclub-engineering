package com.studyclub.api.study;

import com.studyclub.api.application.ApplicationFormQuestionReader;
import com.studyclub.api.application.StudyApplicationFormService;
import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.application.ApplicationQuestionSnapshot;
import com.studyclub.domain.application.StudyApplication;
import com.studyclub.domain.application.StudyApplicationRepository;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantJoined;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.MeetingSchedule;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyMeeting;
import com.studyclub.domain.study.StudyMeetingRepository;
import com.studyclub.domain.study.StudyProgram;
import com.studyclub.domain.study.StudyProgramRepository;
import com.studyclub.domain.study.StudyRecruitment;
import com.studyclub.domain.study.StudyRecruitmentRepository;
import com.studyclub.domain.study.StudyRepository;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

@Service
public class AdminNextCohortService {

    private static final Logger log = LoggerFactory.getLogger(AdminNextCohortService.class);

    private final StudyRepository studyRepository;
    private final StudyProgramRepository studyProgramRepository;
    private final StudyRecruitmentRepository studyRecruitmentRepository;
    private final StudyGroupRepository studyGroupRepository;
    private final StudyMeetingRepository studyMeetingRepository;
    private final StudyParticipantRepository studyParticipantRepository;
    private final StudyApplicationRepository studyApplicationRepository;
    private final StudyApplicationFormService studyApplicationFormService;
    private final ApplicationFormQuestionReader formQuestionReader;
    private final StudyCaptainGuard studyCaptainGuard;
    private final ApplicationEventPublisher eventPublisher;
    private final ObjectMapper objectMapper;

    public AdminNextCohortService(
            StudyRepository studyRepository,
            StudyProgramRepository studyProgramRepository,
            StudyRecruitmentRepository studyRecruitmentRepository,
            StudyGroupRepository studyGroupRepository,
            StudyMeetingRepository studyMeetingRepository,
            StudyParticipantRepository studyParticipantRepository,
            StudyApplicationRepository studyApplicationRepository,
            StudyApplicationFormService studyApplicationFormService,
            ApplicationFormQuestionReader formQuestionReader,
            StudyCaptainGuard studyCaptainGuard,
            ApplicationEventPublisher eventPublisher,
            ObjectMapper objectMapper) {
        this.studyRepository = studyRepository;
        this.studyProgramRepository = studyProgramRepository;
        this.studyRecruitmentRepository = studyRecruitmentRepository;
        this.studyGroupRepository = studyGroupRepository;
        this.studyMeetingRepository = studyMeetingRepository;
        this.studyParticipantRepository = studyParticipantRepository;
        this.studyApplicationRepository = studyApplicationRepository;
        this.studyApplicationFormService = studyApplicationFormService;
        this.formQuestionReader = formQuestionReader;
        this.studyCaptainGuard = studyCaptainGuard;
        this.eventPublisher = eventPublisher;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public NextCohortPreviewResponse preview(Long accountId, Long studyId) {
        studyCaptainGuard.assertCaptain(accountId, "다음 달 기수를 만들 권한이 없습니다.");
        Study current =
                studyRepository
                        .findById(studyId)
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                ErrorCode.NOT_FOUND, "스터디를 찾을 수 없습니다."));
        StudyProgram program =
                studyProgramRepository
                        .findById(current.getProgramId())
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                ErrorCode.NOT_FOUND, "스터디 프로그램을 찾을 수 없습니다."));
        Study next = current.nextClubCohort(program.getStudyKind(), program.getTitle(), accountId);
        ZoneId zone = MeetingSchedule.DEFAULT_ZONE;
        return new NextCohortPreviewResponse(
                LocalDate.ofInstant(next.getStartAt(), zone),
                LocalDate.ofInstant(next.getEndAt().minusMillis(1), zone),
                LocalDate.ofInstant(current.nextCohortRecruitDeadline(), zone));
    }

    // REPEATABLE READ 면 두 번째 요청의 중복 조회가 앞 요청의 커밋을 못 봐 409 대신 UNIQUE 위반 500 이 난다
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public NextCohortResponse create(Long accountId, Long studyId, NextCohortRequest request) {
        studyCaptainGuard.assertCaptain(accountId, "다음 달 기수를 만들 권한이 없습니다.");
        Study current =
                studyRepository
                        .findByIdForUpdate(studyId)
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                ErrorCode.NOT_FOUND, "스터디를 찾을 수 없습니다."));
        StudyProgram program =
                studyProgramRepository
                        .findById(current.getProgramId())
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                ErrorCode.NOT_FOUND, "스터디 프로그램을 찾을 수 없습니다."));

        Study next = current.nextClubCohort(program.getStudyKind(), program.getTitle(), accountId);
        if (studyRepository.existsByProgramIdAndCohortMonth(
                program.getId(), next.getCohortMonth())) {
            throw new BusinessException(
                    ErrorCode.CONFLICT, YearMonth.from(next.getCohortMonth()) + " 기수가 이미 있습니다.");
        }
        List<StudyParticipant> carrying =
                studyParticipantRepository.findByStudyIdAndStatusInForUpdate(
                        current.getId(), StudyParticipant.CARRYABLE_STATUSES);

        studyRepository.save(next);
        StudyRecruitment recruitment =
                studyRecruitmentRepository.save(
                        StudyRecruitment.forNextClubCohort(
                                next.getId(),
                                current.nextCohortRecruitDeadline(),
                                request.capacity(),
                                carrying.size()));
        studyApplicationFormService.copyQuestions(current, next);
        StudyGroup group = studyGroupRepository.save(StudyGroup.defaultOf(next.getId()));
        studyMeetingRepository.saveAll(
                StudyMeeting.clubDaily(group.getId(), next.getStartAt(), next.getEndAt()));

        carryOver(accountId, current, carrying, next, group, recruitment);
        return new NextCohortResponse(next.getId(), carrying.size());
    }

    private void carryOver(
            Long accountId,
            Study current,
            List<StudyParticipant> carrying,
            Study next,
            StudyGroup group,
            StudyRecruitment recruitment) {
        if (carrying.isEmpty()) {
            return;
        }
        Instant now = Instant.now();
        studyParticipantRepository
                .saveAll(
                        carrying.stream()
                                .map(
                                        p ->
                                                StudyParticipant.carryOver(
                                                        p, next.getId(), group.getId(), now))
                                .toList())
                .forEach(
                        joined ->
                                eventPublisher.publishEvent(
                                        StudyParticipantJoined.of(accountId, joined)));

        Map<Long, StudyApplication> latestByAccount = new LinkedHashMap<>();
        studyApplicationRepository
                .findByStudyIdAndAccountIdInOrderByIdDesc(
                        current.getId(),
                        carrying.stream().map(StudyParticipant::getAccountId).toList())
                .forEach(a -> latestByAccount.putIfAbsent(a.getAccountId(), a));
        if (latestByAccount.isEmpty()) {
            return;
        }
        List<ApplicationQuestionSnapshot> currentQuestions =
                ApplicationQuestionSnapshot.snapshotOf(formQuestionReader.questionsOf(current));
        List<StudyApplication> carried =
                latestByAccount.values().stream()
                        .map(
                                a ->
                                        StudyApplication.carryOver(
                                                a,
                                                recruitment.getId(),
                                                clubAnswerOf(a, current.getId())))
                        .toList();
        carried.forEach(a -> a.fillMissingQuestionsSnapshot(currentQuestions));
        studyApplicationRepository.saveAll(carried);
    }

    /** 클럽은 참여 가능 요일 · 일정 확인을 저장하지 않는다 (POL-0012) — 예전 화면으로 낸 답에 남은 두 값은 이월하지 않는다. */
    private String clubAnswerOf(StudyApplication previous, Long studyId) {
        try {
            ObjectNode answer = (ObjectNode) objectMapper.readTree(previous.getFormAnswer());
            answer.putArray("availableDays");
            answer.remove("scheduleAgreed");
            return objectMapper.writeValueAsString(answer);
        } catch (JacksonException e) {
            log.error("이월할 신청 답변을 읽지 못했다 — studyId={}", studyId);
            throw new BusinessException(ErrorCode.INTERNAL_ERROR);
        }
    }
}
