package com.studyclub.api.calendar;

public final class CalendarGoogleIds {

    private static final String PREFIX = "scmtg";

    private CalendarGoogleIds() {}

    public static String eventId(long studyMeetingId) {
        return PREFIX + Long.toString(studyMeetingId, 32);
    }
}
