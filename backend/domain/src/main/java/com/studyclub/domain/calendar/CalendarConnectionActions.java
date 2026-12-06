package com.studyclub.domain.calendar;

public record CalendarConnectionActions(boolean connect, boolean retry, boolean disconnect) {

    public static CalendarConnectionActions none() {
        return new CalendarConnectionActions(false, false, false);
    }
}
