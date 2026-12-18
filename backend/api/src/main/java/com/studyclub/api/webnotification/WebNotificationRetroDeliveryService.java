package com.studyclub.api.webnotification;

import com.studyclub.api.retro.RetroWritePolicy;
import com.studyclub.api.study.StudyCaptainGuard;
import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.retro.StudyMeetingRetroRepository;
import com.studyclub.domain.study.MeetingSnapshot;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyMeeting;
import com.studyclub.domain.study.StudyMeetingRepository;
import com.studyclub.domain.webnotification.MeetingRef;
import com.studyclub.domain.webnotification.WebNotification;
import com.studyclub.domain.webnotification.WebNotificationDispatch;
import com.studyclub.domain.webnotification.WebNotificationDispatchRepository;
import com.studyclub.domain.webnotification.WebNotificationRepository;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.springframework.stereotype.Component;

/**
 * N14 회고 안내 전달 — 예약 시각이 된 건의 수신자를 <b>지금</b> 계산한다 (specs/web-notification/spec.md 「N14 회고 예약」 5).
 * 호출자의 트랜잭션 안에서 최신 회차 · 명부 · 회고를 다시 읽고, 보내거나 미루거나 취소한다. 대상이 0명이어도 끝낸다(생애 1회).
 */
@Component
class WebNotificationRetroDeliveryService {

    private final WebNotificationDispatchRepository dispatches;
    private final WebNotificationRepository notifications;
    private final StudyMeetingRepository meetings;
    private final StudyGroupRepository groups;
    private final StudyParticipantRepository participants;
    private final StudyMeetingRetroRepository retros;
    private final AccountRepository accounts;
    private final WebNotificationRecipientPolicy policy;

    WebNotificationRetroDeliveryService(
            WebNotificationDispatchRepository dispatches,
            WebNotificationRepository notifications,
            StudyMeetingRepository meetings,
            StudyGroupRepository groups,
            StudyParticipantRepository participants,
            StudyMeetingRetroRepository retros,
            AccountRepository accounts,
            WebNotificationRecipientPolicy policy) {
        this.dispatches = dispatches;
        this.notifications = notifications;
        this.meetings = meetings;
        this.groups = groups;
        this.participants = participants;
        this.retros = retros;
        this.accounts = accounts;
        this.policy = policy;
    }

    void deliver(Long dispatchId, Instant now) {
        WebNotificationDispatch dispatch = dispatches.findById(dispatchId).orElseThrow();
        Long meetingId = WebNotificationRetroReservations.meetingIdOf(dispatch.getSourceKey());
        StudyMeeting meeting = meetingId == null ? null : meetings.findById(meetingId).orElse(null);
        if (meeting == null
                || groups.findStudyIdForRetroNotification(meeting.getStudyGroupId()).isEmpty()) {
            finish(dispatch, true, now);
            return;
        }
        List<StudyMeeting> all =
                meetings.findByStudyGroupIdOrderByScheduledAt(meeting.getStudyGroupId());
        Instant opensAt = RetroWritePolicy.meetingEndAt(meeting);
        Instant deadline = RetroWritePolicy.deadline(meeting, all);
        if (!now.isBefore(deadline)) {
            finish(dispatch, true, now); // 마감 뒤 소급 발송 없음
            return;
        }
        if (now.isBefore(opensAt)) {
            // 작성 시작이 늦춰졌다 — 새 예정 시각으로 미룬다(PENDING 유지)
            dispatch.reschedule(WebNotificationRetroReservations.deliverAtOf(meeting, all));
            dispatches.save(dispatch);
            return;
        }
        Map<String, Object> facts = freshFacts(meeting, all, deadline);
        for (Long accountId : recipientsOf(meeting)) {
            Optional<Account> account = accounts.findByIdForShare(accountId);
            if (account.isEmpty() || !policy.accepts(dispatch, account.get())) {
                continue;
            }
            String dedupKey =
                    WebNotification.dedupKeyOf(dispatch.getType(), dispatch.getSourceKey());
            if (notifications.existsByAccountIdAndDedupKey(accountId, dedupKey)) {
                continue;
            }
            notifications.save(WebNotification.fromDispatch(dispatch, accountId, facts, null));
        }
        finish(dispatch, false, now);
    }

    /** 쓸 사람 ∩ 지금 화면에 들어올 수 있는 사람(ACTIVE · COMPLETED) ∩ 아직 안 쓴 사람, 계정 ID 오름차순(잠금 순서). */
    private List<Long> recipientsOf(StudyMeeting meeting) {
        Set<Long> written = retros.findParticipantIdsByMeetingId(meeting.getId());
        return participants
                .findByStudyGroupIdAndStatusIn(
                        meeting.getStudyGroupId(), StudyCaptainGuard.VIEWER_STATUSES)
                .stream()
                .filter(p -> RetroWritePolicy.isWritableParticipant(p, meeting))
                .filter(p -> !written.contains(p.getId()))
                .map(StudyParticipant::getAccountId)
                .distinct()
                .sorted()
                .toList();
    }

    /** 전달 시점의 회차 번호와 작성 마감 — 예약을 만든 뒤 앞 회차가 지워져 번호가 바뀌었을 수 있다. */
    private Map<String, Object> freshFacts(
            StudyMeeting meeting, List<StudyMeeting> all, Instant deadline) {
        MeetingSnapshot snapshot =
                MeetingSnapshot.of(all, Set.of(meeting.getId())).stream().findFirst().orElseThrow();
        Map<String, Object> facts = new HashMap<>();
        facts.put(
                "meeting",
                new MeetingRef(snapshot.meetingId(), snapshot.kind(), snapshot.number()).toMap());
        facts.put("deadline", deadline.toString());
        return facts;
    }

    private void finish(WebNotificationDispatch dispatch, boolean cancel, Instant now) {
        if (cancel) {
            dispatch.cancel(now);
        } else {
            dispatch.complete(now);
        }
        dispatches.save(dispatch);
    }
}
