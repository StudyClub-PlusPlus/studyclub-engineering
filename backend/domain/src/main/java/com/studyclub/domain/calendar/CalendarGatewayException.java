package com.studyclub.domain.calendar;

/**
 * Google 캘린더 · 토큰 호출의 실패. 동기화 작업은 {@link Kind} 만 보고 다음 상태를 정한다 (specs/calendar 결정 19 · 21). 메시지에 토큰
 * · 응답 원문을 싣지 않는다.
 */
public class CalendarGatewayException extends RuntimeException {

    public enum Kind {
        /** 리프레시 토큰이 철회 · 만료됨 — `CONNECTED` 는 `REVOKED`, `PENDING` 은 `FAILED` */
        INVALID_GRANT,
        /** 429 · 5xx · 비율 제한 403 · 시간 초과 · 연결 끊김 — 다음 대조가 다시 한다 */
        RETRYABLE,
        /** 캘린더나 일정이 없음 (404 · 410) */
        NOT_FOUND,
        /** 그 밖의 거절 — 다시 해도 같다 */
        NON_RETRYABLE
    }

    private final Kind kind;

    public CalendarGatewayException(Kind kind, String message) {
        super(message);
        this.kind = kind;
    }

    public CalendarGatewayException(Kind kind, String message, Throwable cause) {
        super(message, cause);
        this.kind = kind;
    }

    public Kind kind() {
        return kind;
    }
}
