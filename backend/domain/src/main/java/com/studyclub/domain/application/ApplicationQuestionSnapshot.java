package com.studyclub.domain.application;

import java.util.List;

/**
 * 신청 당시 질문 한 개의 사본 — {@code STUDY_APPLICATION.QUESTIONS_SNAPSHOT} JSON 배열의 원소. 캡틴이 폼을 고쳐도 기존 신청은 이
 * 사본으로 읽는다 (specs/study-application 「신청 질문의 보존」).
 *
 * @param id 폼 안의 안정 키. {@code FORM_ANSWER.answers} 의 키와 같다
 */
public record ApplicationQuestionSnapshot(
        String id,
        String label,
        ApplicationFormQuestionType type,
        boolean required,
        List<String> options,
        boolean allowOther,
        /** 클럽 출석부 명단에 답을 보여줄지 — 클럽 기수 전용. */
        boolean showInRoster) {

    public ApplicationQuestionSnapshot {
        options = options != null ? List.copyOf(options) : List.of();
    }

    public static ApplicationQuestionSnapshot from(ApplicationFormQuestion question) {
        return new ApplicationQuestionSnapshot(
                question.id(),
                question.label(),
                question.type(),
                Boolean.TRUE.equals(question.required()),
                question.options(),
                Boolean.TRUE.equals(question.allowOther()),
                Boolean.TRUE.equals(question.showInRoster()));
    }

    /** 폼의 질문 전체를 화면 순서대로 사본으로. 질문이 없으면 빈 목록. */
    public static List<ApplicationQuestionSnapshot> snapshotOf(
            List<ApplicationFormQuestion> questions) {
        return questions.stream().map(ApplicationQuestionSnapshot::from).toList();
    }
}
