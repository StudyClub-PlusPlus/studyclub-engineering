package com.studyclub.api.study;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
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
    @DisplayName("종료일: ISO 순간은 시간대와 관계없이 그대로 쓴다")
    void toEnd_instantPassesThrough() {
        Instant clubEnd = Instant.parse("2027-01-31T15:00:00Z");
        assertThat(StudyDateInput.parse(clubEnd.toString()).toEnd("America/Toronto"))
                .isEqualTo(clubEnd);
    }
}
