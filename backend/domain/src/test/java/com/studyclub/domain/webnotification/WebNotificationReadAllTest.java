package com.studyclub.domain.webnotification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class WebNotificationReadAllTest {

    private static final String V4 = "0f8fad5b-d9cb-469f-a165-70867728950e";

    @Test
    @DisplayName("모두 읽음 키는 UUID v4 만 받고 앞뒤 공백을 떼며 소문자로 통일한다 (리뷰 #608 R14)")
    void keyFollowsIdempotencyKeyRule() {
        assertThat(WebNotificationReadAll.normalizeOrNull(V4)).isEqualTo(V4);
        assertThat(WebNotificationReadAll.normalizeOrNull("  " + V4.toUpperCase() + "\n"))
                .isEqualTo(V4);
    }

    @Test
    @DisplayName("v4 가 아닌 UUID 와 UUID 가 아닌 값은 거른다")
    void rejectsOtherVersionsAndGarbage() {
        // v1
        assertThat(WebNotificationReadAll.normalizeOrNull("c232ab00-9414-11ec-b3c8-9f6bdeced846"))
                .isNull();
        assertThat(WebNotificationReadAll.normalizeOrNull("not-a-uuid")).isNull();
        assertThat(WebNotificationReadAll.normalizeOrNull(null)).isNull();
        assertThatThrownBy(
                        () ->
                                WebNotificationReadAll.fix(
                                        1L,
                                        "c232ab00-9414-11ec-b3c8-9f6bdeced846",
                                        Instant.now(),
                                        0,
                                        false))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
