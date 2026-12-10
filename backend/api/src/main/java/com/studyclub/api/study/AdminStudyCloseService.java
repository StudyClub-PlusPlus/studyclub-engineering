package com.studyclub.api.study;

import com.studyclub.api.participant.StudyParticipantCompletionService;
import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyRepository;
import java.time.Instant;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 백오피스 「운영 종료」 — 종료(ENDED)된 최신 기수를 운영 종료(CLOSED)로 바꾼다. 캡틴이 디스코드 채널을 지운 뒤 누르는 수동 전환이라 채널 삭제는 보지 않는다
 * (specs/study/spec.md 「운영 종료」).
 */
@Service
public class AdminStudyCloseService {

    private final StudyRepository studyRepository;
    private final StudyCaptainGuard studyCaptainGuard;
    private final StudyParticipantCompletionService completionService;

    public AdminStudyCloseService(
            StudyRepository studyRepository,
            StudyCaptainGuard studyCaptainGuard,
            StudyParticipantCompletionService completionService) {
        this.studyRepository = studyRepository;
        this.studyCaptainGuard = studyCaptainGuard;
        this.completionService = completionService;
    }

    /**
     * 스터디 행을 잠그고 바꾼다 — 두 번 누름과 완료 전환 스케줄러가 줄을 선다. 같은 프로그램의 새 기수 등록과는 겹쳐도 잠그지 않는다: 운영 종료 뒤 새 기수를 여는
     * 것은 막지 않는 재개라 결과가 같다.
     */
    @Transactional
    public void close(Long accountId, Long studyId) {
        studyCaptainGuard.assertCaptain(accountId, "스터디 운영 종료 권한이 없습니다.");
        Study study =
                studyRepository
                        .findByIdForUpdate(studyId)
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                ErrorCode.NOT_FOUND, "스터디를 찾을 수 없습니다."));
        // 완료 전환은 CLOSED 를 건너뛰어, 닫은 뒤에 남은 참여 중 행은 영영 완료로 넘어가지 못한다. 그래서 닫기 전에 같은 트랜잭션에서 한 번 돌린다 —
        // 종료일이 지나고 스케줄러가 돌기 전 1분이거나 종료 뒤 명부에 더한 행이 있을 때만 바뀌고, 보통은 아무것도 바꾸지 않는다
        completionService.complete(studyId, Instant.now());
        study.close(studyRepository.findLatestIdByProgramId(study.getProgramId()));
    }
}
