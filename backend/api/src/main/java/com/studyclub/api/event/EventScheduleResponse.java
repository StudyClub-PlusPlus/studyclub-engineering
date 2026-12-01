package com.studyclub.api.event;

import com.studyclub.common.time.FormattedInstant;
import com.studyclub.common.time.TimeZoneFormatService;
import com.studyclub.domain.event.ClubEvent;
import java.time.Instant;

public record EventScheduleResponse(
        FormattedInstant startsAt, FormattedInstant endsAt, FormattedInstant deadlineAt) {

    static EventScheduleResponse of(ClubEvent event, String timeZone, Instant now) {
        return new EventScheduleResponse(
                TimeZoneFormatService.format(event.getStartsAt(), timeZone),
                TimeZoneFormatService.format(event.getEndsAt(), timeZone),
                TimeZoneFormatService.formatDeadline(event.getDeadlineAt(), timeZone, now));
    }
}
