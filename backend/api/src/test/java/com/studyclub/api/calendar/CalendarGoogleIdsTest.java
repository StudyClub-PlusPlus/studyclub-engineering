package com.studyclub.api.calendar;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.HashSet;
import java.util.Set;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class CalendarGoogleIdsTest {

    @Test
    @DisplayName("새 ID 는 Google 허용 글자(a-v · 0-9)만 쓰고, 이미 새 ID 여도 원래 회차 기준으로 순번을 바꾼다")
    void replacementKeepsMeeting() {
        String original = CalendarGoogleIds.eventId(1_000_000L);

        String first = CalendarGoogleIds.replacement(original, 1);

        assertThat(first).matches("[a-v0-9]{5,1024}");
        assertThat(CalendarGoogleIds.replacement(first, 2))
                .isEqualTo(CalendarGoogleIds.replacement(original, 2));
    }

    @Test
    @DisplayName(
            "어떤 회차의 새 ID 도 다른 회차의 ID · 새 ID 와 겹치지 않는다 — 순번을 끝에 붙이면 회차 「ab」+「r1」 이 회차 「abr1」 과 겹친다")
    void replacementsNeverCollide() {
        Set<String> seen = new HashSet<>();
        for (long meeting = 1; meeting <= 40_000; meeting++) {
            String id = CalendarGoogleIds.eventId(meeting);
            assertThat(seen.add(id)).isTrue();
            for (int n = 1; n <= CalendarGoogleIds.MAX_REPLACEMENTS; n++) {
                assertThat(seen.add(CalendarGoogleIds.replacement(id, n)))
                        .as(id + "#" + n)
                        .isTrue();
            }
        }
    }

    @Test
    @DisplayName("실패 - 서버가 만들지 않은 ID 나 범위 밖 순번은 거절한다")
    void rejectsForeignIds() {
        assertThatThrownBy(() -> CalendarGoogleIds.replacement("abcde", 1))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> CalendarGoogleIds.replacement("scmtg1", 10))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
