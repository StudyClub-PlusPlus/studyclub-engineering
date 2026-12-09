package com.studyclub.api.calendar;

import com.studyclub.domain.calendar.CalendarTargetReader;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.stream.Stream;
import org.springframework.util.StringUtils;

public final class CalendarEventTitle {

    private CalendarEventTitle() {}

    /** core-front ScheduleTab 의 「다음 회차 구글 캘린더에 추가」 제목과 같은 규칙이다. */
    public static String summary(CalendarTargetReader.MeetingTarget meeting) {
        int n = meeting.meetingNumber();
        String segment = n == 0 ? "킥오프" : n + "회차";
        Set<String> parts = new LinkedHashSet<>();
        Stream.of(meeting.studyTitle(), segment, meeting.meetingTitle())
                .filter(StringUtils::hasText)
                .forEach(parts::add);
        return String.join(" ", parts);
    }
}
