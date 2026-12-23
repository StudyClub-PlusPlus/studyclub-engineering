package com.studyclub.domain.study;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.TemporalAdjusters;

/**
 * 클럽 기수의 기본 진행 기간 (POL-0012 「기수 기간」). 날짜는 KST 다. 기간 규칙이 다른 클럽이 생기면 여기에 규칙을 더한다.
 *
 * @param firstDay 첫 진행일
 * @param lastDay 마지막 진행일(포함)
 */
public record ClubPeriod(LocalDate firstDay, LocalDate lastDay) {

    /** 그 달의 첫 월요일부터 다음 달 첫 월요일 전날까지 — 이어지는 기수 사이에 빈 날이 없다. */
    public static ClubPeriod of(YearMonth month) {
        return new ClubPeriod(firstMonday(month), firstMonday(month.plusMonths(1)).minusDays(1));
    }

    /** 이어 만드는 기수 — 주어진 날에 시작해 기수 달 기간의 마지막 날에 끝난다 (POL-0012 「다음 달 기수」). */
    public static ClubPeriod startingOn(LocalDate firstDay, YearMonth cohortMonth) {
        return new ClubPeriod(firstDay, of(cohortMonth).lastDay());
    }

    /** 작성 시각의 KST 달 다음 달 기간. */
    public static ClubPeriod following(Instant writtenAt) {
        return of(YearMonth.from(writtenAt.atZone(MeetingSchedule.DEFAULT_ZONE)).plusMonths(1));
    }

    public Instant startAt() {
        return firstDay.atStartOfDay(MeetingSchedule.DEFAULT_ZONE).toInstant();
    }

    /** 마지막 진행일 다음 날 0시. */
    public Instant endAt() {
        return lastDay.plusDays(1).atStartOfDay(MeetingSchedule.DEFAULT_ZONE).toInstant();
    }

    private static LocalDate firstMonday(YearMonth month) {
        return month.atDay(1).with(TemporalAdjusters.nextOrSame(DayOfWeek.MONDAY));
    }
}
