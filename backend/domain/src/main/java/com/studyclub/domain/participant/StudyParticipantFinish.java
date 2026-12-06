package com.studyclub.domain.participant;

import com.studyclub.domain.study.StudyKind;

/**
 * 명부 행 하나의 완주 판정 재료. 쓰는 곳마다 같은 회차를 세도록 {@link StudyParticipantRepository#findFinishesByAccountIds}
 * 로만 만든다.
 *
 * @param studyKind 스터디 행이 없으면 null
 */
public record StudyParticipantFinish(
        Long participantId,
        Long accountId,
        Long studyId,
        ParticipantStatus status,
        StudyKind studyKind,
        long absences) {

    public boolean finished() {
        return status == ParticipantStatus.COMPLETED
                && (studyKind == StudyKind.CLUB || absences == 0);
    }
}
