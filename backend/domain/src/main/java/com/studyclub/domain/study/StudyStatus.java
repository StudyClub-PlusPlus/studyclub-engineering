package com.studyclub.domain.study;

import java.util.List;

public enum StudyStatus {
    DRAFT,
    OPEN,
    ONGOING,
    ENDED,
    CLOSED;

    /**
     * 끝난 상태값 — {@code ENDED} 는 종료일이 지나면 스케줄러가 1분 안에 저장한다({@link Study#endIfDue}). 그 1분까지 보는 판정은
     * {@link Study#isEnded(java.time.Instant)}.
     */
    public static final List<StudyStatus> ENDED_STATUSES = List.of(ENDED, CLOSED);
}
