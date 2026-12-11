package com.studyclub.domain.study;

import com.studyclub.common.error.ErrorCode;

/** 운영 종료(CLOSED)로 바꿀 수 없는 이유 — 상세의 {@code closeBlockedReason} (specs/study/spec.md 「운영 종료」). */
public enum StudyCloseBlockedReason {
    /** 이미 운영 종료했다. */
    ALREADY_CLOSED(ErrorCode.STUDY_ALREADY_CLOSED),
    /** 그 프로그램에 더 최신 기수가 있다. 지나간 기수는 채널을 다음 기수에 넘겨 종료(ENDED)가 종착점이다. 종료돼도 풀리지 않는다. */
    NOT_LATEST_COHORT(ErrorCode.STUDY_NOT_LATEST_COHORT),
    /** 아직 종료(ENDED)로 저장되지 않았다. 공개된 기수는 종료일이 지나면 풀리고, 작성 중이거나 종료일이 없으면 풀리지 않는다. */
    NOT_ENDED(ErrorCode.STUDY_NOT_ENDED);

    private final ErrorCode errorCode;

    StudyCloseBlockedReason(ErrorCode errorCode) {
        this.errorCode = errorCode;
    }

    public ErrorCode errorCode() {
        return errorCode;
    }
}
