package com.studyclub.api.webnotification.subscriber;

import com.studyclub.api.webnotification.WebNotificationRecorder;
import com.studyclub.domain.application.StudyApplicationSubmitted;
import com.studyclub.domain.attendance.StudyAttendanceChanged;
import com.studyclub.domain.notice.StudyNotice;
import com.studyclub.domain.notice.StudyNoticeRecipient;
import com.studyclub.domain.notice.StudyNoticeRepository;
import com.studyclub.domain.notice.StudyNoticeSent;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantCompleted;
import com.studyclub.domain.participant.StudyParticipantGroupChanged;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.participant.StudyParticipantRoleChanged;
import com.studyclub.domain.study.GroupType;
import com.studyclub.domain.study.MeetingSnapshot;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyKind;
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
import java.time.YearMonth;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * 스터디 업무 이벤트 → 웹 알림 발생 건 (N01 · N02 · N04 · N05 · N06 · N08~N12 · N24). <b>{@code
 * BEFORE_COMMIT}</b> — 업무와 같은 트랜잭션에 발생 건을 저장하고, 저장이 실패하면 예외를 삼키지 않아 업무도 롤백된다
 * (specs/web-notification/spec.md 「결합 전략」). 알림 행은 커밋 뒤 전달기가 만든다.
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
                WebNotificationDispatch.fixed(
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
                WebNotificationDispatch.fixed(
                        "application:" + event.applicationId(),
                        subjects.study(event.studyId(), groupId),
                        new WebNotificationPayload.StudyJoined(event.applicationId()),
                        event.occurredAt());
        joined.addRecipient(event.accountId(), Map.of());
        recorder.record(joined);

        Study study = studies.findById(event.studyId()).orElseThrow();
        if (study.getOwnerCaptainId() != null) {
            WebNotificationDispatch received =
                    WebNotificationDispatch.fixed(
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
                WebNotificationDispatch.fixed(
                        event.eventId().toString(),
                        subject,
                        new WebNotificationPayload.NoFacts(WebNotificationType.NAVIGATOR_ASSIGNED),
                        event.occurredAt());
        dispatch.addRecipient(event.accountId(), Map.of());
        recorder.record(dispatch);
    }

    /**
     * N06 — 명부 행이 {@code COMPLETED} 로 바뀐 본인. 전환 트랜잭션이 행마다 낸 이벤트라 {@code participant:{id}} 로 생애 1회다.
     * 이벤트 없이 바뀐 과거 완료(V75)는 소급하지 않는다.
     */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onParticipantCompleted(StudyParticipantCompleted event) {
        Long groupId =
                participants
                        .findById(event.participantId())
                        .map(StudyParticipant::getStudyGroupId)
                        .orElse(null);
        NotificationSubject subject = subjects.study(event.studyId(), groupId);
        YearMonth cohortMonth =
                subject.studyKind() == StudyKind.CLUB
                        ? studies.findById(event.studyId()).orElseThrow().clubCohortMonth()
                        : null;
        WebNotificationDispatch dispatch =
                WebNotificationDispatch.fixed(
                        "participant:" + event.participantId(),
                        subject,
                        new WebNotificationPayload.StudyCompleted(
                                event.participantId(), cohortMonth),
                        event.occurredAt());
        dispatch.addRecipient(event.accountId(), Map.of());
        recorder.record(dispatch);
    }

    /**
     * N13 — 담당자의 수동 저장으로 값이 실제로 바뀐 기록 본인. 발생 건은 회차마다 하나({@code {eventId}:meeting:{meetingId}})이고,
     * 받는 사람마다 새 값과 이전 값이 달라 수신자별 사실로 싣는다. 한 저장에서 한 사람의 여러 회차가 바뀌면 회차마다 1건이다.
     */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onAttendanceChanged(StudyAttendanceChanged event) {
        NotificationSubject subject = subjects.study(event.studyId(), event.studyGroupId());
        if (subject.studyKind() == StudyKind.CLUB) {
            return;
        }
        Map<Long, List<StudyAttendanceChanged.Change>> byMeeting = new LinkedHashMap<>();
        event.changes()
                .forEach(
                        c ->
                                byMeeting
                                        .computeIfAbsent(
                                                c.meeting().meetingId(),
                                                k -> new java.util.ArrayList<>())
                                        .add(c));
        byMeeting.forEach(
                (meetingId, changes) -> {
                    StudyAttendanceChanged.Change first = changes.get(0);
                    MeetingRef meeting =
                            new MeetingRef(
                                    meetingId, first.meeting().kind(), first.meeting().number());
                    WebNotificationDispatch dispatch =
                            WebNotificationDispatch.fixed(
                                    event.eventId() + ":meeting:" + meetingId,
                                    subject,
                                    new WebNotificationPayload.AttendanceChanged(
                                            meeting, first.status(), first.previousStatus()),
                                    event.occurredAt());
                    for (StudyAttendanceChanged.Change change : changes) {
                        Map<String, Object> facts = new HashMap<>();
                        facts.put("status", change.status().name());
                        facts.put(
                                "previousStatus",
                                change.previousStatus() == null
                                        ? null
                                        : change.previousStatus().name());
                        dispatch.addRecipient(change.accountId(), facts);
                    }
                    recorder.record(dispatch);
                });
    }

    /** N04 — 반이 실제로 바뀐 본인. */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onGroupChanged(StudyParticipantGroupChanged event) {
        WebNotificationDispatch dispatch =
                WebNotificationDispatch.fixed(
                        event.eventId() + ":participant:" + event.participantId(),
                        subjects.study(event.studyId(), event.newGroupId()),
                        new WebNotificationPayload.StudyGroupChanged(event.previousGroupName()),
                        event.occurredAt());
        dispatch.addRecipient(event.accountId(), Map.of());
        recorder.record(dispatch);
    }

    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onMeetingsAdded(StudyMeetingsAdded event) {
        recordMeetings(
                WebNotificationType.MEETINGS_ADDED,
                event.eventId(),
                event.studyId(),
                event.studyGroupId(),
                event.meetings(),
                List.of(),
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
                List.of(),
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
        if (studies.isClub(event.studyId())) {
            return;
        }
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
                WebNotificationDispatch.fixed(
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
            List<Long> cancellationRoster,
            Instant occurredAt) {
        Study study = studies.findById(studyId).orElseThrow();
        if (!study.isPubliclyVisible() || study.isEnded(occurredAt)) {
            return;
        }
        boolean kickoff = meetings.size() == 1 && meetings.get(0).kind() == GroupType.KICKOFF;
        NotificationSubject subject = subjects.study(studyId, kickoff ? null : groupId);
        if (subject.studyKind() == StudyKind.CLUB) {
            return;
        }
        List<MeetingRef> refs =
                meetings.stream()
                        .map(m -> new MeetingRef(m.meetingId(), m.kind(), m.number()))
                        .toList();
        WebNotificationDispatch dispatch =
                WebNotificationDispatch.fixed(
                        eventId + (kickoff ? ":study:" + studyId : ":group:" + groupId),
                        subject,
                        new WebNotificationPayload.Meetings(type, refs),
                        occurredAt);
        List<Long> recipients =
                type == WebNotificationType.MEETINGS_CANCELLED
                        ? cancellationRoster
                        : activeRoster(studyId, groupId, kickoff);
        recipients.forEach(id -> dispatch.addRecipient(id, Map.of()));
        recorder.record(dispatch);
    }

    private List<Long> activeRoster(Long studyId, Long groupId, boolean kickoff) {
        List<ParticipantStatus> active = List.of(ParticipantStatus.ACTIVE);
        List<StudyParticipant> roster =
                kickoff
                        ? participants.findByStudyIdAndStatusIn(studyId, active)
                        : participants.findByStudyGroupIdAndStatusIn(groupId, active);
        return roster.stream().map(StudyParticipant::getAccountId).toList();
    }
}
