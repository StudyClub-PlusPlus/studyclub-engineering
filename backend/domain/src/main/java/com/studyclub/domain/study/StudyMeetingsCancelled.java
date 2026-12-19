package com.studyclub.domain.study;

import com.studyclub.common.event.DomainEvent;
import com.studyclub.common.event.EventMeta;
import java.util.List;

/** 한 분반의 미래 회차가 삭제됐다 — 삭제 요청 1건마다 하나. 삭제 <b>전</b>의 번호와, 삭제 직전 명부의 수신자를 함께 싣는다(삭제 뒤에는 읽을 수 없다). */
public record StudyMeetingsCancelled(
        EventMeta meta,
        Long studyId,
        Long studyGroupId,
        List<MeetingSnapshot> meetings,
        List<Long> recipientAccountIds)
        implements DomainEvent {

    public static final String NAME = "study_meeting.cancelled";

    public StudyMeetingsCancelled {
        meetings = List.copyOf(meetings);
        recipientAccountIds = List.copyOf(recipientAccountIds);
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
        return String.valueOf(studyGroupId);
    }
}
