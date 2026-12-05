package com.studyclub.domain.application;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class ApplicationQuestionVersionTest {

    private static ApplicationFormQuestion question(
            String label, String description, List<String> options, Boolean allowOther) {
        return new ApplicationFormQuestion(
                "level",
                label,
                ApplicationFormQuestionType.RADIO,
                true,
                null,
                description,
                options,
                allowOther,
                null);
    }

    private static String versionOf(ApplicationFormQuestion... questions) {
        return ApplicationQuestionVersion.of(
                ApplicationQuestionSnapshot.snapshotOf(List.of(questions)));
    }

    @Test
    @DisplayName("같은 질문이면 지문이 같고, 질문 설명 · 자리 표시만 바꾸면 그대로다")
    void sameQuestionsSameVersion() {
        String before = versionOf(question("경험 수준", "설명", List.of("처음", "1년 이상"), true));

        assertThat(before).matches("[0-9a-f]{64}");
        assertThat(versionOf(question("경험 수준", "다른 설명", List.of("처음", "1년 이상"), true)))
                .isEqualTo(before);
    }

    @Test
    @DisplayName("제목 · 선택지 · 기타 허용 중 하나라도 바뀌면 지문이 바뀐다")
    void changedQuestionChangesVersion() {
        String before = versionOf(question("경험 수준", null, List.of("처음", "1년 이상"), true));

        assertThat(versionOf(question("경력", null, List.of("처음", "1년 이상"), true)))
                .isNotEqualTo(before);
        assertThat(versionOf(question("경험 수준", null, List.of("처음"), true))).isNotEqualTo(before);
        assertThat(versionOf(question("경험 수준", null, List.of("처음", "1년 이상"), false)))
                .isNotEqualTo(before);
    }

    @Test
    @DisplayName("기타 허용이 비어 있으면 꺼진 것과 같은 지문이다")
    void missingAllowOtherIsFalse() {
        assertThat(versionOf(question("경험 수준", null, List.of("처음"), null)))
                .isEqualTo(versionOf(question("경험 수준", null, List.of("처음"), false)));
    }

    @Test
    @DisplayName("질문이 없는 폼도 지문이 있다 (빈 배열의 지문)")
    void emptyQuestionsVersion() {
        assertThat(ApplicationQuestionVersion.of(List.of()))
                .isEqualTo("4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945");
    }
}
