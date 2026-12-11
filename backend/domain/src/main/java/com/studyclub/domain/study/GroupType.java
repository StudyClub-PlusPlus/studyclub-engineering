package com.studyclub.domain.study;

/**
 * 반 종류 — 킥오프 반(KICKOFF)은 스터디당 하나, 나머지는 일반 반(REGULAR).
 *
 * <p>킥오프 반은 사용자에게 직접 노출되지 않는다. 반 편성 API 를 통해 만들거나 수정하지 않는다. 스터디 등록 시 자동으로 만들어지고, 킥오프 일정은 스터디 수정 API
 * 로만 바꾼다.
 */
public enum GroupType {
    REGULAR,
    KICKOFF
}
