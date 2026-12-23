package com.studyclub.domain.study;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class ClubPeriodTest {

    @ParameterizedTest
    @CsvSource({
        "2027-01, 2027-01-04, 2027-01-31",
        "2027-02, 2027-02-01, 2027-02-28",
        "2027-03, 2027-03-01, 2027-04-04",
        "2027-04, 2027-04-05, 2027-05-02",
        "2027-12, 2027-12-06, 2028-01-02",
    })
    @DisplayName("첫 월요일부터 다음 달 첫 월요일 전날까지")
    void firstMondayToDayBeforeNextFirstMonday(String month, String first, String last) {
        ClubPeriod period = ClubPeriod.of(YearMonth.parse(month));

        assertThat(period.firstDay()).isEqualTo(LocalDate.parse(first));
        assertThat(period.lastDay()).isEqualTo(LocalDate.parse(last));
    }

    @Test
    @DisplayName("이어지는 기수 사이에 빈 날이 없다")
    void consecutivePeriodsHaveNoGap() {
        for (YearMonth month = YearMonth.of(2026, 1);
                month.getYear() < 2031;
                month = month.plusMonths(1)) {
            assertThat(ClubPeriod.of(month).lastDay().plusDays(1))
                    .isEqualTo(ClubPeriod.of(month.plusMonths(1)).firstDay());
        }
    }

    @ParameterizedTest
    @CsvSource({
        "2026-12-22T08:00:00Z, 2027-01-04",
        "2026-12-31T14:59:59Z, 2027-01-04",
        "2026-12-31T15:00:00Z, 2027-02-01",
    })
    @DisplayName("작성 시각은 KST 로 본다 — 연말을 넘긴다")
    void followingUsesSeoulCalendar(String writtenAt, String firstDay) {
        assertThat(ClubPeriod.following(Instant.parse(writtenAt)).firstDay())
                .isEqualTo(LocalDate.parse(firstDay));
    }
}
