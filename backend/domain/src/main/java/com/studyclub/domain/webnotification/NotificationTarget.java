package com.studyclub.domain.webnotification;

/** 경로 조립용 ID. 해당 없는 칸은 null. */
public record NotificationTarget(
        Long studyId, Long studyGroupId, Long meetingId, Long eventId, Long feedbackId) {}
