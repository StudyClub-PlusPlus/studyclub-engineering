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

    /** 「출석부에 표시」를 켤 수 있는가. 긴 글은 출석부 열에 담지 않는다 */
    public boolean supportsRoster() {
        return this != TEXTAREA;
    }

    public boolean supportsOther() {
        return this == RADIO || this == CHECKBOX;
    }
}
