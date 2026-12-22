package com.studyclub.domain.application;

public enum ApplicationFormQuestionType {
    TEXT,
    TEXTAREA,
    RADIO,
    CHECKBOX,
    SELECT,
    /** 24시간 {@code HH:mm} 문자열. 시간대를 옮기지 않는다 */
    TIME;

    public boolean usesOptions() {
        return this == RADIO || this == CHECKBOX || this == SELECT;
    }

    public boolean supportsPlaceholder() {
        return this == TEXT || this == TEXTAREA;
    }

    public boolean supportsOther() {
        return this == RADIO || this == CHECKBOX;
    }
}
