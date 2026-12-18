package com.studyclub.domain.webnotification;

import com.studyclub.domain.study.StudyKind;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;

/**
 * 알림의 대상 줄. 생성 당시의 이름을 그대로 저장한다 — 이후 스터디명·분반명이 바뀌어도 과거 알림은 그대로다. 해당 없는 칸은 null.
 *
 * <p>이메일·전화·닉네임을 둘 자리가 없다.
 */
public record NotificationSubject(
        Kind kind,
        Long studyId,
        StudyKind studyKind,
        String studyTitle,
        Long studyGroupId,
        String groupName,
        Long eventId,
        String eventTitle,
        Long feedbackId,
        String feedbackTitle) {

    public enum Kind {
        STUDY,
        EVENT,
        FEEDBACK,
        /** N23 — 대상 줄이 「스터디클럽 / StudyClub」 */
        SERVICE
    }

    public NotificationSubject {
        Objects.requireNonNull(kind, "kind");
    }

    /** 반이 있는 스터디·클럽 알림. 클럽이거나 반이 없으면 {@code groupName} 은 null. */
    public static NotificationSubject study(
            Long studyId,
            StudyKind studyKind,
            String studyTitle,
            Long studyGroupId,
            String groupName) {
        Objects.requireNonNull(studyId, "studyId");
        Objects.requireNonNull(studyKind, "studyKind");
        Objects.requireNonNull(studyTitle, "studyTitle");
        return new NotificationSubject(
                Kind.STUDY,
                studyId,
                studyKind,
                studyTitle,
                studyGroupId,
                groupName,
                null,
                null,
                null,
                null);
    }

    public static NotificationSubject event(Long eventId, String eventTitle) {
        Objects.requireNonNull(eventId, "eventId");
        Objects.requireNonNull(eventTitle, "eventTitle");
        return new NotificationSubject(
                Kind.EVENT, null, null, null, null, null, eventId, eventTitle, null, null);
    }

    public static NotificationSubject feedback(Long feedbackId, String feedbackTitle) {
        Objects.requireNonNull(feedbackId, "feedbackId");
        Objects.requireNonNull(feedbackTitle, "feedbackTitle");
        return new NotificationSubject(
                Kind.FEEDBACK, null, null, null, null, null, null, null, feedbackId, feedbackTitle);
    }

    public static NotificationSubject service() {
        return new NotificationSubject(
                Kind.SERVICE, null, null, null, null, null, null, null, null, null);
    }

    /** 저장·응답용 키 순서가 고정된 맵. null 칸도 키를 남긴다. */
    public Map<String, Object> toMap() {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("kind", kind.name());
        map.put("studyId", studyId);
        map.put("studyKind", studyKind == null ? null : studyKind.name());
        map.put("studyTitle", studyTitle);
        map.put("studyGroupId", studyGroupId);
        map.put("groupName", groupName);
        map.put("eventId", eventId);
        map.put("eventTitle", eventTitle);
        map.put("feedbackId", feedbackId);
        map.put("feedbackTitle", feedbackTitle);
        return map;
    }
}
