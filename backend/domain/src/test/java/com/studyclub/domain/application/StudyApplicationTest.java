package com.studyclub.domain.application;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class StudyApplicationTest {

    private static final ApplicationQuestionSnapshot REASON =
            new ApplicationQuestionSnapshot(
                    "reason",
                    "지원 사유",
                    ApplicationFormQuestionType.TEXT,
                    true,
                    List.of(),
                    false,
                    false);
    private static final ApplicationQuestionSnapshot GOAL =
            new ApplicationQuestionSnapshot(
                    "goal", "목표", ApplicationFormQuestionType.TEXT, false, List.of(), false, false);

    @Test
    @DisplayName("사본이 없던 신청에는 저장 전 폼의 질문을 사본으로 채운다")
    void fillsMissingSnapshot() {
        StudyApplication application = StudyApplication.builder().build();

        application.fillMissingQuestionsSnapshot(List.of(REASON));

        assertThat(application.getQuestionsSnapshot()).containsExactly(REASON);
    }

    @Test
    @DisplayName("이미 사본이 있는 신청은 다른 질문을 넘겨도 사본을 바꾸지 않는다")
    void keepsExistingSnapshot() {
        StudyApplication application =
                StudyApplication.builder().questionsSnapshot(List.of(REASON)).build();

        application.fillMissingQuestionsSnapshot(List.of(GOAL));

        assertThat(application.getQuestionsSnapshot()).containsExactly(REASON);
    }

    @Test
    @DisplayName("폼 질문을 사본으로 바꿀 때 비어 있는 선택지 · 필수 · 기타 허용을 빈 값과 거짓으로 둔다")
    void snapshotNormalizesMissingFields() {
        ApplicationFormQuestion question =
                new ApplicationFormQuestion(
                        "reason",
                        "지원 사유",
                        ApplicationFormQuestionType.TEXT,
                        null,
                        "내 답변",
                        "설명",
                        null,
                        null,
                        null);

        assertThat(ApplicationQuestionSnapshot.from(question))
                .isEqualTo(
                        new ApplicationQuestionSnapshot(
                                "reason",
                                "지원 사유",
                                ApplicationFormQuestionType.TEXT,
                                false,
                                List.of(),
                                false,
                                false));
    }
}
