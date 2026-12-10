package com.studyclub.domain.study;

import com.studyclub.common.event.DomainEvent;
import com.studyclub.common.event.EventMeta;
import java.util.List;

/**
 * 한 분반에 새 미래 회차가 저장됐다 — 저장 요청 1건마다 하나 (회차 추가 · 킥오프 최초 지정). 회차를 실제로 저장한 트랜잭션 안에서 발행하고, 구독자는 커밋 전에
 * 받는다 (specs/web-notification, specs/domain-events). 제목·일시는 싣지 않는다.
 */
public record StudyMeetingsAdded(
        EventMeta meta, Long studyId, Long studyGroupId, List<MeetingSnapshot> meetings)
        implements DomainEvent {

    public static final String NAME = "study_meeting.added";

    public StudyMeetingsAdded {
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
