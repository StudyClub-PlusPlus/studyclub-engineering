package com.studyclub.domain.webnotification;

public enum DispatchStatus {
    /** 전달 대기. 폴러가 {@code NEXT_ATTEMPT_AT} 가 된 건을 집는다. */
    PENDING,
    DONE,
    /** 전달하지 않기로 함(회차 삭제 · 마감 지남 등). */
    CANCELLED,
    /** 5회 실패. 자동으로 다시 돌지 않고 운영자가 DB 에서 {@code PENDING} 으로 되돌린다. */
    FAILED
}
