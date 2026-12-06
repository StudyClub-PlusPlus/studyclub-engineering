package com.studyclub.domain.study;

import com.studyclub.common.event.DomainEvent;
import com.studyclub.common.event.EventMeta;

/** 회차 생성·수정·삭제 신호 (specs/calendar). */
public record StudyMeetingChanged(EventMeta meta, Long studyId, Long studyGroupId)
        implements DomainEvent {

    public static final String NAME = "study_meeting.changed";

    public static StudyMeetingChanged of(Long actorAccountId, Long studyId, Long studyGroupId) {
        return new StudyMeetingChanged(EventMeta.now(actorAccountId), studyId, studyGroupId);
    }

    @Override
    public String name() {
        return NAME;
    }

    @Override
    public String aggregateType() {
        return "study_meeting";
    }

    @Override
    public String aggregateId() {
        return studyGroupId == null ? String.valueOf(studyId) : studyGroupId + ":" + studyId;
    }
}
