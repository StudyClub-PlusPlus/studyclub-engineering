package com.studyclub.domain.calendar;

import com.studyclub.common.event.DomainEvent;
import com.studyclub.common.event.EventMeta;

public record CalendarConnectedEvent(
        EventMeta meta,
        Long accountId,
        Long connectionId,
        boolean reconnected,
        int studyCount,
        int meetingCount)
        implements DomainEvent {

    public static final String NAME = "calendar.connected";

    @Override
    public String name() {
        return NAME;
    }

    @Override
    public String aggregateType() {
        return "calendar_connection";
    }

    @Override
    public String aggregateId() {
        return String.valueOf(connectionId);
    }
}
