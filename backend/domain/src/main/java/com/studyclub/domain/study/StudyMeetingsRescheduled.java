package com.studyclub.domain.study;

import com.studyclub.common.event.DomainEvent;
import com.studyclub.common.event.EventMeta;
import java.util.List;

/**
 * 한 분반의 미래 회차 일시가 실제로 바뀌었다 — 저장 요청 1건마다 하나. 시각이 실제로 달라진 회차만 싣는다 (회차 수정 · 킥오프 이동 · 반 시간 변경으로 회차 이동).
 */
public record StudyMeetingsRescheduled(
        EventMeta meta, Long studyId, Long studyGroupId, List<MeetingSnapshot> meetings)
        implements DomainEvent {

    public static final String NAME = "study_meeting.rescheduled";

    public StudyMeetingsRescheduled {
        meetings = List.copyOf(meetings);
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
