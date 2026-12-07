package com.studyclub.api.calendar;

public final class CalendarGoogleIds {

    private static final String PREFIX = "scmtg";
    // 회차 ID 의 base32hex 숫자는 Google 이 허용하는 글자 전부를 쓰므로, 순번을 끝에 붙이면 다른 회차의 ID 와 겹칠 수 있다.
    // 대신 접두어의 다섯째 글자를 바꾸고 순번(한 자리)을 고정 위치에 둔다.
    private static final String REPLACEMENT_PREFIX = "scmtr";
    static final int MAX_REPLACEMENTS = 9;

    private CalendarGoogleIds() {}

    public static String eventId(long studyMeetingId) {
        return PREFIX + Long.toString(studyMeetingId, 32);
    }

    /**
     * 지운 일정의 ID 를 되살리지 못할 때 쓸 n 번째 새 ID (specs/calendar 결정 6). {@code eventId} 가 이미 새 ID 여도 원래 회차
     * 기준으로 만든다.
     */
    static String replacement(String eventId, int n) {
        if (n < 1 || n > MAX_REPLACEMENTS) {
            throw new IllegalArgumentException("순번은 1~" + MAX_REPLACEMENTS);
        }
        String meeting;
        if (eventId.startsWith(PREFIX)) {
            meeting = eventId.substring(PREFIX.length());
        } else if (eventId.startsWith(REPLACEMENT_PREFIX) && eventId.length() > 6) {
            meeting = eventId.substring(REPLACEMENT_PREFIX.length() + 1);
        } else {
            throw new IllegalArgumentException("서버가 만든 일정 ID 가 아니다");
        }
        return REPLACEMENT_PREFIX + n + meeting;
    }
}
