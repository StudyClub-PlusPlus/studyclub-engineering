package com.studyclub.domain.webnotification;

import com.studyclub.domain.study.GroupType;
import java.util.List;
import java.util.Map;

/**
 * 저장된 JSON {@code payload} 를 읽는 한 곳 (리뷰 #608 R24). JSON 에서 읽은 숫자는 {@code Integer} 일 수 있어 항상 {@code
 * Long} 으로 맞춰 꺼낸다. 저장 모양({@code subject} 아래 ID 들)은 그대로고, 읽는 쪽이 키 이름과 형변환을 따로 쓰지 않게 한다.
 */
public final class StoredPayload {

    private static final String SUBJECT = "subject";

    private StoredPayload() {}

    /** 숫자면 {@code Long}, 아니면 null. */
    public static Long longOf(Object value) {
        return value instanceof Number number ? number.longValue() : null;
    }

    /** {@code payload} 의 {@code subject}. 없으면 빈 맵. */
    @SuppressWarnings("unchecked")
    public static Map<String, Object> subjectOf(Map<String, Object> payload) {
        Object subject = payload == null ? null : payload.get(SUBJECT);
        return subject instanceof Map<?, ?> map ? (Map<String, Object>) map : Map.of();
    }

    public static Long studyIdOf(Map<String, Object> subject) {
        return longOf(subject.get("studyId"));
    }

    public static Long studyGroupIdOf(Map<String, Object> subject) {
        return longOf(subject.get("studyGroupId"));
    }

    public static Long eventIdOf(Map<String, Object> subject) {
        return longOf(subject.get("eventId"));
    }

    public static Long feedbackIdOf(Map<String, Object> subject) {
        return longOf(subject.get("feedbackId"));
    }

    public static boolean isCommonKickoff(Map<String, Object> payload) {
        return payload.get("meetings") instanceof List<?> meetings
                && meetings.size() == 1
                && meetings.getFirst() instanceof Map<?, ?> meeting
                && GroupType.KICKOFF.name().equals(meeting.get("meetingKind"));
    }

    /** {@code payload.meeting.meetingId}. */
    public static Long meetingIdOf(Map<String, Object> payload) {
        return payload.get("meeting") instanceof Map<?, ?> meeting
                ? longOf(meeting.get("meetingId"))
                : null;
    }
}
