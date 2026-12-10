package com.studyclub.api.webnotification.subscriber;

import com.studyclub.api.webnotification.WebNotificationRecorder;
import com.studyclub.domain.application.StudyApplicationSubmitted;
import com.studyclub.domain.notice.StudyNotice;
import com.studyclub.domain.notice.StudyNoticeRecipient;
import com.studyclub.domain.notice.StudyNoticeRepository;
import com.studyclub.domain.notice.StudyNoticeSent;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantGroupChanged;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.participant.StudyParticipantRoleChanged;
import com.studyclub.domain.study.MeetingSnapshot;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyMeetingsAdded;
import com.studyclub.domain.study.StudyMeetingsCancelled;
import com.studyclub.domain.study.StudyMeetingsRescheduled;
import com.studyclub.domain.study.StudyPresentersChanged;
import com.studyclub.domain.study.StudyRepository;
import com.studyclub.domain.webnotification.MeetingRef;
import com.studyclub.domain.webnotification.NotificationSubject;
import com.studyclub.domain.webnotification.WebNotificationDispatch;
import com.studyclub.domain.webnotification.WebNotificationPayload;
import com.studyclub.domain.webnotification.WebNotificationType;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * 스터디 업무 이벤트 → 웹 알림 발생 건 (N01 · N02 · N05 · N24). <b>{@code BEFORE_COMMIT}</b> — 업무와 같은 트랜잭션에 발생 건을
 * 저장하고, 저장이 실패하면 예외를 삼키지 않아 업무도 롤백된다 (specs/web-notification/spec.md 「결합 전략」). 알림 행은 커밋 뒤 전달기가 만든다.
 */
@Component
class StudyWebNotificationSubscriber {

    private final WebNotificationRecorder recorder;
    private final WebNotificationSubjects subjects;
    private final StudyNoticeRepository notices;
    private final StudyParticipantRepository participants;
    private final StudyRepository studies;

    StudyWebNotificationSubscriber(
            WebNotificationRecorder recorder,
            WebNotificationSubjects subjects,
            StudyNoticeRepository notices,
            StudyParticipantRepository participants,
            StudyRepository studies) {
        this.recorder = recorder;
        this.subjects = subjects;
        this.notices = notices;
        this.participants = participants;
        this.studies = studies;
    }

    /** N01 — 채널 선택과 무관하게 공지 받는 사람 전원. */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onNoticeSent(StudyNoticeSent event) {
        StudyNotice notice = notices.findById(event.noticeId()).orElseThrow();
        WebNotificationDispatch dispatch =
                dispatch(
                        "notice:" + event.noticeId(),
                        subjects.study(event.studyId(), event.studyGroupId()),
                        new WebNotificationPayload.StudyNotice(event.noticeId()),
                        event.occurredAt());
        for (StudyNoticeRecipient recipient : notice.getRecipients()) {
            dispatch.addRecipient(recipient.getAccountId(), Map.of());
        }
        recorder.record(dispatch);
    }

    /** N02(신청자) · N24(발생 당시 담당 캡틴). 두 알림은 서로 다른 유형이라 독립이다. */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onApplicationSubmitted(StudyApplicationSubmitted event) {
        Long groupId =
                participants
                        .findFirstByStudyIdAndAccountId(event.studyId(), event.accountId())
                        .map(StudyParticipant::getStudyGroupId)
                        .orElse(null);
        WebNotificationDispatch joined =
                dispatch(
                        "application:" + event.applicationId(),
                        subjects.study(event.studyId(), groupId),
                        new WebNotificationPayload.StudyJoined(event.applicationId()),
                        event.occurredAt());
        joined.addRecipient(event.accountId(), Map.of());
        recorder.record(joined);

        Study study = studies.findById(event.studyId()).orElseThrow();
        if (study.getOwnerCaptainId() != null) {
            WebNotificationDispatch received =
                    dispatch(
                            "application:" + event.applicationId(),
                            subjects.study(event.studyId(), null),
                            new WebNotificationPayload.StudyApplicationReceived(
                                    event.applicationId()),
                            event.occurredAt());
            received.addRecipient(study.getOwnerCaptainId(), Map.of());
            recorder.record(received);
        }
    }

    /** N05 — {@code MEMBER → LEADER} 로 바뀐 본인만. */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onRoleChanged(StudyParticipantRoleChanged event) {
        if (event.previousRole() != ParticipantRole.MEMBER
                || event.newRole() != ParticipantRole.LEADER) {
            return;
        }
        Long groupId =
                participants
                        .findById(event.participantId())
                        .map(StudyParticipant::getStudyGroupId)
                        .orElse(null);
        NotificationSubject subject = subjects.study(event.studyId(), groupId);
        WebNotificationDispatch dispatch =
                dispatch(
                        event.eventId().toString(),
                        subject,
                        new WebNotificationPayload.NoFacts(WebNotificationType.NAVIGATOR_ASSIGNED),
                        event.occurredAt());
        dispatch.addRecipient(event.accountId(), Map.of());
        recorder.record(dispatch);
    }

    /** N04 — 반이 실제로 바뀐 본인. */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onGroupChanged(StudyParticipantGroupChanged event) {
        WebNotificationDispatch dispatch =
                dispatch(
                        event.eventId() + ":participant:" + event.participantId(),
                        subjects.study(event.studyId(), event.newGroupId()),
                        new WebNotificationPayload.StudyGroupChanged(event.previousGroupName()),
                        event.occurredAt());
        dispatch.addRecipient(event.accountId(), Map.of());
        recorder.record(dispatch);
    }

    /** N08 — 새 미래 회차. 받는 사람은 그 분반 지금의 ACTIVE 명부. */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onMeetingsAdded(StudyMeetingsAdded event) {
        recordMeetings(
                WebNotificationType.MEETINGS_ADDED,
                event.eventId(),
                event.studyId(),
                event.studyGroupId(),
                event.meetings(),
                activeRoster(event.studyGroupId()),
                event.occurredAt());
    }

    /** N09 — 일시가 실제로 바뀐 미래 회차. */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onMeetingsRescheduled(StudyMeetingsRescheduled event) {
        recordMeetings(
                WebNotificationType.MEETINGS_RESCHEDULED,
                event.eventId(),
                event.studyId(),
                event.studyGroupId(),
                event.meetings(),
                activeRoster(event.studyGroupId()),
                event.occurredAt());
    }

    /** N10 — 삭제된 미래 회차. 받는 사람은 삭제 직전 명부(이벤트가 싣는다). */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onMeetingsCancelled(StudyMeetingsCancelled event) {
        recordMeetings(
                WebNotificationType.MEETINGS_CANCELLED,
                event.eventId(),
                event.studyId(),
                event.studyGroupId(),
                event.meetings(),
                event.recipientAccountIds(),
                event.occurredAt());
    }

    /** N11(추가된 발표자) · N12(빠진 발표자). 운영자 수정에서만, 행위자 본인은 뺀다. */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onPresentersChanged(StudyPresentersChanged event) {
        MeetingRef meeting =
                new MeetingRef(
                        event.meeting().meetingId(),
                        event.meeting().kind(),
                        event.meeting().number());
        String actor = event.actorId();
        recordPresenters(
                WebNotificationType.PRESENTER_ASSIGNED,
                "ASSIGNED",
                event,
                meeting,
                actor,
                event.assignedAccountIds());
        recordPresenters(
                WebNotificationType.PRESENTER_UNASSIGNED,
                "UNASSIGNED",
                event,
                meeting,
                actor,
                event.unassignedAccountIds());
    }

    private void recordPresenters(
            WebNotificationType type,
            String direction,
            StudyPresentersChanged event,
            MeetingRef meeting,
            String actor,
            List<Long> accountIds) {
        List<Long> recipients =
                accountIds.stream().filter(id -> !id.toString().equals(actor)).toList();
        if (recipients.isEmpty()) {
            return;
        }
        WebNotificationDispatch dispatch =
                dispatch(
                        event.eventId() + ":meeting:" + meeting.meetingId() + ":" + direction,
                        subjects.study(event.studyId(), event.studyGroupId()),
                        new WebNotificationPayload.Presenter(type, meeting),
                        event.occurredAt());
        recipients.forEach(id -> dispatch.addRecipient(id, Map.of()));
        recorder.record(dispatch);
    }

    private void recordMeetings(
            WebNotificationType type,
            UUID eventId,
            Long studyId,
            Long groupId,
            List<MeetingSnapshot> meetings,
            List<Long> recipients,
            Instant occurredAt) {
        List<MeetingRef> refs =
                meetings.stream()
                        .map(m -> new MeetingRef(m.meetingId(), m.kind(), m.number()))
                        .toList();
        WebNotificationDispatch dispatch =
                dispatch(
                        eventId + ":group:" + groupId,
                        subjects.study(studyId, groupId),
                        new WebNotificationPayload.Meetings(type, refs),
                        occurredAt);
        recipients.forEach(id -> dispatch.addRecipient(id, Map.of()));
        recorder.record(dispatch);
    }

    private List<Long> activeRoster(Long groupId) {
        return participants
                .findByStudyGroupIdAndStatusIn(groupId, List.of(ParticipantStatus.ACTIVE))
                .stream()
                .map(StudyParticipant::getAccountId)
                .toList();
    }

    static WebNotificationDispatch dispatch(
            String sourceKey,
            NotificationSubject subject,
            WebNotificationPayload facts,
            Instant occurredAt) {
        return WebNotificationDispatch.fixed(sourceKey, subject, facts, occurredAt, Instant.now());
    }
}
