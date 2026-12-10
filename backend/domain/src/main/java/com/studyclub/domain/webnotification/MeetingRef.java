package com.studyclub.domain.webnotification;

import com.studyclub.domain.study.MeetingType;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;

/**
 * 알림 안의 회차 한 건. {@code meetingNumber} 는 만든 시점의 표시 번호(킥오프 0, 정규 1..n)를 고정한 값이다. 번호는 DB 에 저장되지 않고
 * 계산되므로 앞 회차가 지워져도 과거 알림의 회차를 지키려고 따로 굳힌다.
 */
public record MeetingRef(Long meetingId, MeetingType meetingKind, int meetingNumber) {

    public MeetingRef {
        Objects.requireNonNull(meetingId, "meetingId");
        Objects.requireNonNull(meetingKind, "meetingKind");
        if (meetingKind == MeetingType.KICKOFF ? meetingNumber != 0 : meetingNumber < 1) {
            throw new IllegalArgumentException("회차 번호가 종류와 맞지 않습니다: " + meetingNumber);
        }
    }

    public Map<String, Object> toMap() {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("meetingId", meetingId);
        map.put("meetingKind", meetingKind.name());
        map.put("meetingNumber", meetingNumber);
        return map;
    }
}
