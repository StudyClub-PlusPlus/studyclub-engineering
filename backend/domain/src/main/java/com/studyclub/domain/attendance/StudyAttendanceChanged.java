package com.studyclub.domain.attendance;

import com.studyclub.common.event.DomainEvent;
import com.studyclub.common.event.EventMeta;
import com.studyclub.domain.study.MeetingSnapshot;
import java.util.List;

/**
 * 담당자의 수동 저장으로 출석 값이 실제로 바뀌었다 — 저장 1건에 하나, 바뀐 칸이 하나도 없으면 발행하지 않는다 (specs/domain-events,
 * specs/web-notification N13). 디스코드 자동 출석 · 기본 결석 생성 · 기록 해제 · 같은 값 재저장은 낳지 않는다.
 *
 * @param changes 바뀐 칸. 같은 회차의 여러 사람과 한 사람의 여러 회차를 모두 담는다
 */
public record StudyAttendanceChanged(
        EventMeta meta, Long studyId, Long studyGroupId, List<Change> changes)
        implements DomainEvent {

    public static final String NAME = "study_attendance.changed";

    public StudyAttendanceChanged {
        changes = List.copyOf(changes);
    }

    /**
     * @param previousStatus 저장 직전 서버 값, 기록이 없었으면 null
     */
    public record Change(
            MeetingSnapshot meeting,
            Long accountId,
            AttendanceStatus previousStatus,
            AttendanceStatus status) {}

    @Override
    public String name() {
        return NAME;
    }

    @Override
    public String aggregateType() {
        return "study_attendance";
    }

    @Override
    public String aggregateId() {
        return String.valueOf(studyGroupId);
    }
}
