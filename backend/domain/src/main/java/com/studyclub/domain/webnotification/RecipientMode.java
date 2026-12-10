package com.studyclub.domain.webnotification;

public enum RecipientMode {
    /** 발생 시점에 수신자를 고정해 저장한다. */
    FIXED,
    /** 전달 시점에 수신자를 계산한다(N14 회고 안내). */
    RESOLVE_AT_DELIVERY
}
