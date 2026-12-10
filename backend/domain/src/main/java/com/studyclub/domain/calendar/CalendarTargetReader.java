package com.studyclub.domain.calendar;

import java.time.Instant;
import java.util.List;

/** 연동 대상 스터디·회차 (specs/calendar 「연동 대상 스터디」). */
public interface CalendarTargetReader {

    record StudyTarget(long studyId, String title) {}

    record MeetingTarget(
            long meetingId,
            long studyId,
            String studyTitle,
            int meetingNumber,
            String meetingTitle,
            Instant scheduledAt,
            String discordChannelUrl) {}

    record Targets(List<StudyTarget> studies, List<MeetingTarget> meetings) {}

    Targets targetsForAccount(long accountId, Instant now);
}
