package com.studyclub.domain.application;

import java.util.List;

public record ApplicationFormQuestion(
        String id,
        String label,
        ApplicationFormQuestionType type,
        Boolean required,
        String placeholder,
        String description,
        List<String> options,
        Boolean allowOther,
        /** 클럽 출석부 명단에 답을 보여줄지 — 클럽 기수 전용. null 은 false 로 취급한다. */
        Boolean showInRoster) {

    public ApplicationFormQuestion {
        options = options != null ? List.copyOf(options) : List.of();
    }
}
