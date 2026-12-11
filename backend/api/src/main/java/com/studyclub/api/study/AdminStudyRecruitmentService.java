package com.studyclub.api.study;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.RecruitStatus;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyRecruitment;
import com.studyclub.domain.study.StudyRecruitmentRepository;
import com.studyclub.domain.study.StudyRepository;
import com.studyclub.domain.study.StudyStatus;
import java.time.Instant;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 백오피스 「즉시 마감」 · 「추가 모집」 — 캡틴이 마감일 · 정원 자동 판정 위에서 모집을 닫거나 다시 연다
 * (specs/study-recruit-status/spec.md, 결정 #D20). 진행 여부와 관계없이 끝나지 않은 공개 스터디면 된다.
 *
 * <p>잠금 순서는 스터디 → 모집 회차 — 신청 제출(계정 → 스터디 → 회차)과 같은 방향이라 서로 기다리기만 한다.
 */
@Service
public class AdminStudyRecruitmentService {

    private final StudyRepository studyRepository;
    private final StudyRecruitmentRepository studyRecruitmentRepository;
    private final StudyParticipantRepository studyParticipantRepository;
    private final StudyCaptainGuard studyCaptainGuard;

    public AdminStudyRecruitmentService(
            StudyRepository studyRepository,
            StudyRecruitmentRepository studyRecruitmentRepository,
            StudyParticipantRepository studyParticipantRepository,
            StudyCaptainGuard studyCaptainGuard) {
        this.studyRepository = studyRepository;
        this.studyRecruitmentRepository = studyRecruitmentRepository;
        this.studyParticipantRepository = studyParticipantRepository;
        this.studyCaptainGuard = studyCaptainGuard;
    }

    /** 최신 모집 회차의 마감을 지금으로 당긴다. 이미 마감됐으면(마감일 경과 · 정원 도달) 409 — 두 번 누름. */
    @Transactional
    public void closeNow(Long accountId, Long studyId) {
        studyCaptainGuard.assertCaptain(accountId, "모집 마감 권한이 없습니다.");
        Instant now = Instant.now();
        Study study = lockOpenStudy(studyId, now);
        StudyRecruitment recruitment = lockLatestRecruitment(studyId);
        if (recruitStatus(study, recruitment, now) != RecruitStatus.RECRUITING) {
            throw new BusinessException(ErrorCode.RECRUITMENT_ALREADY_CLOSED);
        }
        recruitment.updateDeadline(now);
    }

    /**
     * 새 모집 회차를 연다. 모집이 열려 있으면 409 — 그때는 정보 탭에서 마감일 · 정원을 고친다. 제목은 「N차 모집」, 설명 · 모집 시간대는 직전 회차에서
     * 물려받는다. 마감일은 미래여야 하고 마지막 진행일보다 앞이어야 한다. 정원은 지금 인원보다 커야 한다 — 같거나 작으면 여는 순간 마감이다.
     *
     * @param displayTimeZone 날짜만 보낸 마감을 해석할 시간대
     */
    @Transactional
    public void reopen(
            Long accountId,
            Long studyId,
            RecruitmentReopenRequest request,
            String displayTimeZone) {
        studyCaptainGuard.assertCaptain(accountId, "추가 모집 권한이 없습니다.");
        Instant now = Instant.now();
        Study study = lockOpenStudy(studyId, now);
        StudyRecruitment latest = lockLatestRecruitment(studyId);
        if (recruitStatus(study, latest, now) == RecruitStatus.RECRUITING) {
            throw new BusinessException(ErrorCode.RECRUITMENT_STILL_OPEN);
        }

        Instant deadline = request.recruitDeadline().toDeadline(displayTimeZone);
        if (!now.isBefore(deadline)) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT, "recruitDeadline: 모집 마감일은 미래여야 합니다.");
        }
        long crewCount = crewCount(studyId);
        if (request.capacity() != null && request.capacity() <= crewCount) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT, "capacity: 지금 참여 인원(" + crewCount + "명)보다 커야 합니다.");
        }
        List<String> violations =
                Study.recruitDeadlineViolations(
                        study.getEndAt(), StudyDateInput.dayEndOf(deadline, displayTimeZone));
        if (!violations.isEmpty()) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, String.join(", ", violations));
        }

        int round = studyRecruitmentRepository.findByStudyId(studyId).size() + 1;
        StudyRecruitment next =
                StudyRecruitment.builder()
                        .studyId(studyId)
                        .title(round + "차 모집")
                        .description(latest.getDescription())
                        .startAt(now)
                        .recruitDeadlineAt(deadline)
                        .recruitmentCapacity(request.capacity())
                        .build();
        next.changeTimeZones(latest.timeZones());
        studyRecruitmentRepository.save(next);
    }

    /** 공개했고 끝나지 않은 스터디를 잠가 읽는다. */
    private Study lockOpenStudy(Long studyId, Instant now) {
        Study study =
                studyRepository
                        .findByIdForUpdate(studyId)
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                ErrorCode.NOT_FOUND, "스터디를 찾을 수 없습니다."));
        if (study.getStatus() == StudyStatus.DRAFT) {
            throw new BusinessException(ErrorCode.STUDY_NOT_PUBLISHED);
        }
        if (study.isEnded(now)) {
            throw new BusinessException(ErrorCode.STUDY_ENDED);
        }
        return study;
    }

    private StudyRecruitment lockLatestRecruitment(Long studyId) {
        return studyRecruitmentRepository
                .findLatestIdByStudyId(studyId)
                .flatMap(studyRecruitmentRepository::findByIdWithZonesForUpdate)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "모집 회차를 찾을 수 없습니다."));
    }

    private RecruitStatus recruitStatus(Study study, StudyRecruitment recruitment, Instant now) {
        return study.recruitStatus(
                crewCount(study.getId()),
                recruitment.getRecruitDeadlineAt(),
                recruitment.getRecruitmentCapacity(),
                now);
    }

    /** 정원을 차지하는 인원 — 목록 · 신청과 같은 기준 (결정 D4-A). */
    private long crewCount(Long studyId) {
        return studyParticipantRepository
                .countCapacityHoldersByStudyIds(List.of(studyId), ParticipantRole.CAPACITY_ROLES)
                .stream()
                .findFirst()
                .map(row -> (Long) row[1])
                .orElse(0L);
    }
}
