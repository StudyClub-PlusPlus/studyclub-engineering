package com.studyclub.api.study;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.LocalDate;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class StudyDateInputTest {

    @Test
    @DisplayName("종료일: 날짜는 그다음 날 0시(표시 시간대)에 끝난다 — 월말이면 클럽 기수의 「다음 달 1일 0시」와 같다")
    void toEnd_dateEndsNextMidnight() {
        assertThat(StudyDateInput.parse("2026-12-31").toEnd("Asia/Seoul"))
                .isEqualTo(Instant.parse("2026-12-31T15:00:00Z"));
        assertThat(StudyDateInput.parse("2027-01-31").toEnd("Asia/Seoul"))
                .isEqualTo(Instant.parse("2027-01-31T15:00:00Z"));
    }

    @Test
    @DisplayName("종료일: 서머타임이 시작되는 날 0시는 바뀌기 전 오프셋으로 계산한다")
    void toEnd_dstStartDay() {
        // 토론토는 2026-03-08 02:00 에 EST(-5) → EDT(-4). 그날 0시는 아직 EST
        assertThat(StudyDateInput.parse("2026-03-07").toEnd("America/Toronto"))
                .isEqualTo(Instant.parse("2026-03-08T05:00:00Z"));
        assertThat(StudyDateInput.parse("2026-03-08").toEnd("America/Toronto"))
                .isEqualTo(Instant.parse("2026-03-09T04:00:00Z"));
    }

    @Test
    @DisplayName("마지막 진행일: 종료 순간의 1ms 앞 날짜 — 날짜로 넣은 종료일이 그대로 돌아온다")
    void lastDayOf_roundTripsDate() {
        assertThat(StudyDateInput.lastDayOf(Instant.parse("2026-12-15T15:00:00Z"), "Asia/Seoul"))
                .isEqualTo(LocalDate.parse("2026-12-15"));
        Instant torontoEnd = StudyDateInput.parse("2026-03-08").toEnd("America/Toronto");
        assertThat(StudyDateInput.lastDayOf(torontoEnd, "America/Toronto"))
                .isEqualTo(LocalDate.parse("2026-03-08"));
        // 클럽 기수의 다음 달 1일 0시(KST)는 그달 말일
        assertThat(StudyDateInput.lastDayOf(Instant.parse("2027-01-31T15:00:00Z"), "Asia/Seoul"))
                .isEqualTo(LocalDate.parse("2027-01-31"));
    }

    @Test
    @DisplayName("마감일이 끝나는 순간: 마감 순간이 속한 날의 다음 날 0시 — 마감일과 같은 날짜의 종료일은 이 순간과 같아 거절된다")
    void dayEndOf_nextMidnight() {
        Instant deadline = StudyDateInput.parse("2026-12-10").toDeadline("Asia/Seoul");
        Instant dayEnd = StudyDateInput.dayEndOf(deadline, "Asia/Seoul");
        assertThat(dayEnd).isEqualTo(Instant.parse("2026-12-10T15:00:00Z"));
        assertThat(StudyDateInput.parse("2026-12-10").toEnd("Asia/Seoul")).isEqualTo(dayEnd);
        assertThat(StudyDateInput.parse("2026-12-11").toEnd("Asia/Seoul")).isAfter(dayEnd);
    }

    @Test
    @DisplayName("종료일: ISO 순간은 시간대와 관계없이 그대로 쓴다")
    void toEnd_instantPassesThrough() {
        Instant clubEnd = Instant.parse("2027-01-31T15:00:00Z");
        assertThat(StudyDateInput.parse(clubEnd.toString()).toEnd("America/Toronto"))
                .isEqualTo(clubEnd);
    }
}
