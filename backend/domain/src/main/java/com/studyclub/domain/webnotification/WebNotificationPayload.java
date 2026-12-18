package com.studyclub.domain.webnotification;

import com.studyclub.domain.attendance.AttendanceStatus;
import com.studyclub.domain.event.EventChannel;
import com.studyclub.domain.feedback.FeedbackType;
import java.time.Instant;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * 유형별 사실 스냅샷(specs/web-notification/spec.md 「유형별 payload」). {@code subject} 를 뺀 나머지다.
 *
 * <p>유형마다 키를 record 로 고정한다. 이메일·링크·닉네임·전화번호를 담을 자리를 컴파일 시점에 없앤다. 저장은 {@link #facts()} 의 맵으로 한다.
 */
public sealed interface WebNotificationPayload {

    WebNotificationType type();

    /** 저장·응답용 키 순서가 고정된 맵. */
    Map<String, Object> facts();

    /** 키가 없는 유형(N03 · N05 · N21 · N23)의 빈 payload. */
    record NoFacts(WebNotificationType type) implements WebNotificationPayload {
        public NoFacts {
            requireType(
                    type,
                    WebNotificationType.STUDY_GROUP_ASSIGNED,
                    WebNotificationType.NAVIGATOR_ASSIGNED,
                    WebNotificationType.EVENT_CANCELLED,
                    WebNotificationType.WELCOME);
        }

        @Override
        public Map<String, Object> facts() {
            return new LinkedHashMap<>();
        }
    }

    record StudyNotice(Long noticeId) implements WebNotificationPayload {
        public StudyNotice {
            Objects.requireNonNull(noticeId, "noticeId");
        }

        @Override
        public WebNotificationType type() {
            return WebNotificationType.STUDY_NOTICE;
        }

        @Override
        public Map<String, Object> facts() {
            return mapOf("noticeId", noticeId);
        }
    }

    record StudyJoined(Long applicationId) implements WebNotificationPayload {
        public StudyJoined {
            Objects.requireNonNull(applicationId, "applicationId");
        }

        @Override
        public WebNotificationType type() {
            return WebNotificationType.STUDY_JOINED;
        }

        @Override
        public Map<String, Object> facts() {
            return mapOf("applicationId", applicationId);
        }
    }

    /** 이전 분반명은 화면에 쓰지 않지만 사실 기록으로 남긴다. 없으면 null. */
    record StudyGroupChanged(String previousGroupName) implements WebNotificationPayload {
        @Override
        public WebNotificationType type() {
            return WebNotificationType.STUDY_GROUP_CHANGED;
        }

        @Override
        public Map<String, Object> facts() {
            return mapOf("previousGroupName", previousGroupName);
        }
    }

    record StudyCompleted(Long participantId, YearMonth cohortMonth)
            implements WebNotificationPayload {
        public StudyCompleted {
            Objects.requireNonNull(participantId, "participantId");
        }

        @Override
        public WebNotificationType type() {
            return WebNotificationType.STUDY_COMPLETED;
        }

        @Override
        public Map<String, Object> facts() {
            return mapOf(
                    "participantId",
                    participantId,
                    "cohortMonth",
                    cohortMonth == null ? null : cohortMonth.toString());
        }
    }

    /** N08 · N09 · N10. 한 저장 요청의 회차를 회차 순으로 묶는다. */
    record Meetings(WebNotificationType type, List<MeetingRef> meetings)
            implements WebNotificationPayload {
        public Meetings {
            requireType(
                    type,
                    WebNotificationType.MEETINGS_ADDED,
                    WebNotificationType.MEETINGS_RESCHEDULED,
                    WebNotificationType.MEETINGS_CANCELLED);
            Objects.requireNonNull(meetings, "meetings");
            if (meetings.isEmpty()) {
                throw new IllegalArgumentException("회차는 1개 이상이어야 합니다.");
            }
            meetings =
                    meetings.stream()
                            .sorted(Comparator.comparingInt(MeetingRef::meetingNumber))
                            .toList();
        }

        @Override
        public Map<String, Object> facts() {
            List<Map<String, Object>> refs = new ArrayList<>();
            meetings.forEach(m -> refs.add(m.toMap()));
            return mapOf("count", meetings.size(), "meetings", refs);
        }
    }

    /** N11 · N12 */
    record Presenter(WebNotificationType type, MeetingRef meeting)
            implements WebNotificationPayload {
        public Presenter {
            requireType(
                    type,
                    WebNotificationType.PRESENTER_ASSIGNED,
                    WebNotificationType.PRESENTER_UNASSIGNED);
            Objects.requireNonNull(meeting, "meeting");
        }

        @Override
        public Map<String, Object> facts() {
            return mapOf("meeting", meeting.toMap());
        }
    }

    /** {@code previousStatus} 는 저장 직전 서버 값(기록이 없었으면 null). 사실 기록용이며 문구에 쓰지 않는다. */
    record AttendanceChanged(
            MeetingRef meeting, AttendanceStatus status, AttendanceStatus previousStatus)
            implements WebNotificationPayload {
        public AttendanceChanged {
            Objects.requireNonNull(meeting, "meeting");
            Objects.requireNonNull(status, "status");
        }

        @Override
        public WebNotificationType type() {
            return WebNotificationType.ATTENDANCE_CHANGED;
        }

        @Override
        public Map<String, Object> facts() {
            return mapOf(
                    "meeting",
                    meeting.toMap(),
                    "status",
                    status.name(),
                    "previousStatus",
                    previousStatus == null ? null : previousStatus.name());
        }
    }

    /** 회고는 정규 회차에만 있다. {@code deadline} 은 전달 시점에 계산한 작성 마감(표시하지 않는 사실 기록). */
    record RetroOpened(MeetingRef meeting, Instant deadline) implements WebNotificationPayload {
        public RetroOpened {
            Objects.requireNonNull(meeting, "meeting");
            Objects.requireNonNull(deadline, "deadline");
            if (meeting.meetingKind() != com.studyclub.domain.study.GroupType.REGULAR) {
                throw new IllegalArgumentException("회고 안내는 정규 회차에만 있습니다.");
            }
        }

        @Override
        public WebNotificationType type() {
            return WebNotificationType.RETRO_OPENED;
        }

        @Override
        public Map<String, Object> facts() {
            return mapOf("meeting", meeting.toMap(), "deadline", deadline.toString());
        }
    }

    record EventRegistrationPending(Long registrationId) implements WebNotificationPayload {
        public EventRegistrationPending {
            Objects.requireNonNull(registrationId, "registrationId");
        }

        @Override
        public WebNotificationType type() {
            return WebNotificationType.EVENT_REGISTRATION_PENDING;
        }

        @Override
        public Map<String, Object> facts() {
            return mapOf("registrationId", registrationId);
        }
    }

    record EventRegistrationConfirmed(Long registrationId, EventChannel channel)
            implements WebNotificationPayload {
        public EventRegistrationConfirmed {
            Objects.requireNonNull(registrationId, "registrationId");
            Objects.requireNonNull(channel, "channel");
        }

        @Override
        public WebNotificationType type() {
            return WebNotificationType.EVENT_REGISTRATION_CONFIRMED;
        }

        @Override
        public Map<String, Object> facts() {
            return mapOf("registrationId", registrationId, "channel", channel.name());
        }
    }

    /** 참가 불가가 된 이유. */
    enum DeclineCause {
        ADMIN,
        EVENT_ENDED
    }

    record EventRegistrationDeclined(Long registrationId, DeclineCause cause)
            implements WebNotificationPayload {
        public EventRegistrationDeclined {
            Objects.requireNonNull(registrationId, "registrationId");
            Objects.requireNonNull(cause, "cause");
        }

        @Override
        public WebNotificationType type() {
            return WebNotificationType.EVENT_REGISTRATION_DECLINED;
        }

        @Override
        public Map<String, Object> facts() {
            return mapOf("registrationId", registrationId, "cause", cause.name());
        }
    }

    /** 신청이 취소된 이유. */
    enum CancelCause {
        SELF,
        ADMIN
    }

    record EventRegistrationCancelled(Long registrationId, CancelCause cause)
            implements WebNotificationPayload {
        public EventRegistrationCancelled {
            Objects.requireNonNull(registrationId, "registrationId");
            Objects.requireNonNull(cause, "cause");
        }

        @Override
        public WebNotificationType type() {
            return WebNotificationType.EVENT_REGISTRATION_CANCELLED;
        }

        @Override
        public Map<String, Object> facts() {
            return mapOf("registrationId", registrationId, "cause", cause.name());
        }
    }

    record EventAnnouncement(Long eventMailId) implements WebNotificationPayload {
        public EventAnnouncement {
            Objects.requireNonNull(eventMailId, "eventMailId");
        }

        @Override
        public WebNotificationType type() {
            return WebNotificationType.EVENT_ANNOUNCEMENT;
        }

        @Override
        public Map<String, Object> facts() {
            return mapOf("eventMailId", eventMailId);
        }
    }

    /** 바뀐 항목. 선언 순서가 저장 순서다. */
    enum ChangedField {
        TIME,
        VENUE,
        ONLINE_URL
    }

    /** 그 수신자가 받을 항목만 담는다. 1개 이상. */
    record EventDetailsChanged(List<ChangedField> changedFields) implements WebNotificationPayload {
        public EventDetailsChanged {
            Objects.requireNonNull(changedFields, "changedFields");
            if (changedFields.isEmpty()) {
                throw new IllegalArgumentException("바뀐 항목은 1개 이상이어야 합니다.");
            }
            changedFields = changedFields.stream().distinct().sorted().toList();
        }

        @Override
        public WebNotificationType type() {
            return WebNotificationType.EVENT_DETAILS_CHANGED;
        }

        @Override
        public Map<String, Object> facts() {
            return mapOf("changedFields", changedFields.stream().map(Enum::name).toList());
        }
    }

    record FeedbackReplied(FeedbackType feedbackType) implements WebNotificationPayload {
        public FeedbackReplied {
            Objects.requireNonNull(feedbackType, "feedbackType");
        }

        @Override
        public WebNotificationType type() {
            return WebNotificationType.FEEDBACK_REPLIED;
        }

        @Override
        public Map<String, Object> facts() {
            return mapOf("feedbackType", feedbackType.name());
        }
    }

    record StudyApplicationReceived(Long applicationId) implements WebNotificationPayload {
        public StudyApplicationReceived {
            Objects.requireNonNull(applicationId, "applicationId");
        }

        @Override
        public WebNotificationType type() {
            return WebNotificationType.STUDY_APPLICATION_RECEIVED;
        }

        @Override
        public Map<String, Object> facts() {
            return mapOf("applicationId", applicationId);
        }
    }

    private static Map<String, Object> mapOf(Object... keyValues) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int i = 0; i < keyValues.length; i += 2) {
            map.put((String) keyValues[i], keyValues[i + 1]);
        }
        return map;
    }

    private static void requireType(WebNotificationType actual, WebNotificationType... allowed) {
        Objects.requireNonNull(actual, "type");
        for (WebNotificationType candidate : allowed) {
            if (candidate == actual) {
                return;
            }
        }
        throw new IllegalArgumentException("이 payload 에 쓸 수 없는 유형입니다: " + actual);
    }
}
