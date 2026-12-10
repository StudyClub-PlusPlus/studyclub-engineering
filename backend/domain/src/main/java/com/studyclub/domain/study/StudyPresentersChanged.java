package com.studyclub.domain.study;

import com.studyclub.common.event.DomainEvent;
import com.studyclub.common.event.EventMeta;
import java.util.List;

/**
 * 운영자가 회차의 발표자를 바꿨다 (회차 수정 · 사이트 · 백오피스). 전후 발표자 집합의 차이로 추가된 사람과 빠진 사람을 싣는다. 크루 본인의 신청·취소와 탈퇴·중단·반
 * 이동으로 풀리는 발표자는 이 이벤트가 아니다.
 */
public record StudyPresentersChanged(
        EventMeta meta,
        Long studyId,
        Long studyGroupId,
        MeetingSnapshot meeting,
        List<Long> assignedAccountIds,
        List<Long> unassignedAccountIds)
        implements DomainEvent {

    public static final String NAME = "study_meeting.presenters_changed";

    public StudyPresentersChanged {
        assignedAccountIds = List.copyOf(assignedAccountIds);
        unassignedAccountIds = List.copyOf(unassignedAccountIds);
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
        return String.valueOf(meeting.meetingId());
    }
}
