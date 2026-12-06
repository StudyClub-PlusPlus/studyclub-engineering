package com.studyclub.domain.participant;

import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;

/** 신청자의 지난 참여 — 이 기수를 뺀 명부 중 완료 · 참여 중단으로 끝난 참여 수와 그중 완주 수 (specs/study-application/spec.md). */
public record StudyParticipantHistory(
        Long accountId, long previousParticipationCount, long finishedParticipationCount) {

    private static final Set<ParticipantStatus> PAST_STATUSES =
            Set.of(ParticipantStatus.COMPLETED, ParticipantStatus.WITHDRAWN);

    /** 계정별로 센다. 지난 참여가 없는 계정은 결과에 없다. */
    public static Map<Long, StudyParticipantHistory> of(
            Collection<StudyParticipantFinish> finishes, Long currentStudyId) {
        Map<Long, StudyParticipantHistory> histories = new HashMap<>();
        for (StudyParticipantFinish finish : finishes) {
            if (finish.studyId().equals(currentStudyId)
                    || !PAST_STATUSES.contains(finish.status())) {
                continue;
            }
            histories.merge(
                    finish.accountId(),
                    new StudyParticipantHistory(finish.accountId(), 1, finish.finished() ? 1 : 0),
                    StudyParticipantHistory::plus);
        }
        return histories;
    }

    public Integer completionRate() {
        if (previousParticipationCount == 0) {
            return null;
        }
        return Math.toIntExact(
                Math.round(finishedParticipationCount * 100.0 / previousParticipationCount));
    }

    private StudyParticipantHistory plus(StudyParticipantHistory other) {
        return new StudyParticipantHistory(
                accountId,
                previousParticipationCount + other.previousParticipationCount,
                finishedParticipationCount + other.finishedParticipationCount);
    }
}
