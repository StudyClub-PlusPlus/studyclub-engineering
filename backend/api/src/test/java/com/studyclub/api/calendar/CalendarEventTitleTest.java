package com.studyclub.api.calendar;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.domain.calendar.CalendarTargetReader.MeetingTarget;
import java.time.Instant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class CalendarEventTitleTest {

    private static MeetingTarget meeting(String study, int number, String title) {
        return new MeetingTarget(1L, 1L, study, number, title, Instant.EPOCH, null);
    }

    @Test
    @DisplayName("킥오프 기본 제목 「킥오프」는 회차 표시와 같아 한 번만 쓴다 — 「킥오프 킥오프」가 되지 않게")
    void kickoffDefaultTitleIsNotRepeated() {
        assertThat(CalendarEventTitle.summary(meeting("DDIA", 0, "킥오프"))).isEqualTo("DDIA 킥오프");
    }

    @Test
    @DisplayName("회차 제목이 회차 표시(「1회차」)와 같으면 한 번만 쓴다")
    void meetingTitleSameAsSegment() {
        assertThat(CalendarEventTitle.summary(meeting("DDIA", 1, "1회차"))).isEqualTo("DDIA 1회차");
    }

    @Test
    @DisplayName("회차 제목이 스터디명과 같으면 한 번만 쓴다")
    void meetingTitleSameAsStudy() {
        assertThat(CalendarEventTitle.summary(meeting("DDIA", 2, "DDIA"))).isEqualTo("DDIA 2회차");
    }

    @Test
    @DisplayName("회차 제목이 비었으면 스터디명과 회차 표시만")
    void blankMeetingTitle() {
        assertThat(CalendarEventTitle.summary(meeting("DDIA", 3, null))).isEqualTo("DDIA 3회차");
        assertThat(CalendarEventTitle.summary(meeting("DDIA", 3, "  "))).isEqualTo("DDIA 3회차");
    }

    @Test
    @DisplayName("셋이 모두 다르면 스터디명 · 회차 표시 · 회차 제목 순으로 잇는다")
    void allDistinct() {
        assertThat(CalendarEventTitle.summary(meeting("DDIA", 4, "복제"))).isEqualTo("DDIA 4회차 복제");
    }
}
