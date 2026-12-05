package com.studyclub.domain.participant;

import com.studyclub.common.event.DomainEvent;
import com.studyclub.common.event.EventMeta;

/**
 * 명부 행이 완료(COMPLETED)로 바뀌었다. 완료 전환 트랜잭션 안에서 바뀐 행마다 하나 발행된다 (specs/domain-events/spec.md). 이미 완료한 행은
 * 다시 발행하지 않는다.
 */
public record StudyParticipantCompleted(
        EventMeta meta, Long studyId, Long participantId, Long accountId) implements DomainEvent {

    public static final String NAME = "study_participant.completed";

    /** 스터디가 끝나서 시스템이 바꾼다 — 행위자가 없다. */
    public static StudyParticipantCompleted of(StudyParticipant participant) {
        return new StudyParticipantCompleted(
                EventMeta.now(null),
                participant.getStudyId(),
                participant.getId(),
                participant.getAccountId());
    }

    @Override
    public String name() {
        return NAME;
    }

    @Override
    public String aggregateType() {
        return "study_participant";
    }

    @Override
    public String aggregateId() {
        return String.valueOf(participantId);
    }
}
