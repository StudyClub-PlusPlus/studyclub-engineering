package com.studyclub.api.calendar;

import com.studyclub.domain.calendar.CalendarTargetReader;
import org.springframework.util.StringUtils;

public final class CalendarEventTitle {

    private CalendarEventTitle() {}

    public static String summary(CalendarTargetReader.MeetingTarget meeting) {
        String study = meeting.studyTitle();
        int n = meeting.meetingNumber();
        String segment = n == 0 ? "킥오프" : n + "회차";
        String title = meeting.meetingTitle();
        if (!StringUtils.hasText(title) || study.equals(title)) {
            return study + " " + segment;
        }
        return study + " " + segment + " " + title;
    }
}
