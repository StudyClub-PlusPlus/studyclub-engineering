package com.studyclub.domain.participant;

import com.studyclub.common.event.DomainEvent;
import com.studyclub.common.event.EventMeta;

/**
 * 명부 행의 반이 실제로 바뀌었다. 반 이동 저장 트랜잭션 안에서 반이 달라진 행마다 하나 발행한다 (specs/domain-events,
 * specs/web-notification N04).
 *
 * @param previousGroupId 이동 전 반 (없었으면 null)
 * @param previousGroupName 이동 전 반 이름 — 사실 기록용
 */
public record StudyParticipantGroupChanged(
        EventMeta meta,
        Long studyId,
        Long participantId,
        Long accountId,
        Long previousGroupId,
        String previousGroupName,
        Long newGroupId)
        implements DomainEvent {

    public static final String NAME = "study_participant.group_changed";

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
