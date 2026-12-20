package com.studyclub.common.validation;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class JsTrimTest {

    @Test
    @DisplayName("null 은 null, 안쪽 공백은 그대로 둔다")
    void nullAndInner() {
        assertThat(JsTrim.trim(null)).isNull();
        assertThat(JsTrim.trim("  홍 길동 ")).isEqualTo("홍 길동");
    }

    @Test
    @DisplayName("JS trim() 이 지우는 NBSP · U+202F · BOM · 전각 공백 · 줄 구분자를 지운다")
    void removesWhatJsTrimRemoves() {
        assertThat(JsTrim.trim("\u00A0\u202F\uFEFF\u3000\u2028a\u2029\t")).isEqualTo("a");
        assertThat(JsTrim.trim("\u00A0\u202F\uFEFF")).isEmpty();
    }

    @Test
    @DisplayName("JS trim() 이 지우지 않는 문자(U+200B 폭 없는 공백)는 남긴다")
    void keepsWhatJsTrimKeeps() {
        assertThat(JsTrim.trim("\u200Ba")).isEqualTo("\u200Ba");
    }
}
