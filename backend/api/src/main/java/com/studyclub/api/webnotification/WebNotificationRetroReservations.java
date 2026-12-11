package com.studyclub.api.webnotification;

import com.studyclub.api.retro.RetroWritePolicy;
import com.studyclub.api.webnotification.subscriber.WebNotificationSubjects;
import com.studyclub.domain.study.MeetingSnapshot;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyKind;
import com.studyclub.domain.study.StudyMeeting;
import com.studyclub.domain.study.StudyMeetingRepository;
import com.studyclub.domain.webnotification.MeetingRef;
import com.studyclub.domain.webnotification.NotificationSubject;
import com.studyclub.domain.webnotification.WebNotificationDispatch;
import com.studyclub.domain.webnotification.WebNotificationDispatchRepository;
import com.studyclub.domain.webnotification.WebNotificationPayload;
import com.studyclub.domain.webnotification.WebNotificationType;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;

/**
 * N14 회고 안내 예약을 만들고 · 다시 계산하고 · 취소한다 (specs/web-notification/spec.md 「N14 회고 예약」). 회차 하나당 발생 건 하나이고
 * {@code SOURCE_KEY = meeting:{meetingId}}, 수신자는 전달 시점에 계산한다. 업무 트랜잭션 안(구독자)과 보정 작업이 함께 부른다.
 */
@Component
public class WebNotificationRetroReservations {

    /** 모임이 조금 늦게 끝나도 회고 화면이 이미 열려 있도록 두는 여유 (잠정값, plan 잠정값). */
    static final Duration GRACE = Duration.ofMinutes(60);

    private static final String SOURCE_PREFIX = "meeting:";

    private final StudyMeetingRepository meetings;
    private final StudyGroupRepository groups;
    private final WebNotificationDispatchRepository dispatches;
    private final WebNotificationRecorder recorder;
    private final WebNotificationSubjects subjects;
    private final WebNotificationSettings settings;

    WebNotificationRetroReservations(
            StudyMeetingRepository meetings,
            StudyGroupRepository groups,
            WebNotificationDispatchRepository dispatches,
            WebNotificationRecorder recorder,
            WebNotificationSubjects subjects,
            WebNotificationSettings settings) {
        this.meetings = meetings;
        this.groups = groups;
        this.dispatches = dispatches;
        this.recorder = recorder;
        this.subjects = subjects;
        this.settings = settings;
    }

    static String sourceKeyOf(Long meetingId) {
        return SOURCE_PREFIX + meetingId;
    }

    static Long meetingIdOf(String sourceKey) {
        if (sourceKey == null || !sourceKey.startsWith(SOURCE_PREFIX)) {
            return null;
        }
        try {
            return Long.parseLong(sourceKey.substring(SOURCE_PREFIX.length()));
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /**
     * 알림 예정 시각 = 작성 시작 + 60분. 그 값이 작성 마감 이후면(다음 회차가 바로 붙은 분반) 작성 시작으로 당긴다.
     *
     * @param all 같은 분반의 모든 회차
     */
    public static Instant deliverAtOf(StudyMeeting meeting, List<StudyMeeting> all) {
        Instant opensAt = RetroWritePolicy.meetingEndAt(meeting);
        Instant deadline = RetroWritePolicy.deadline(meeting, all);
        Instant at = opensAt.plus(GRACE);
        return at.isBefore(deadline) ? at : opensAt;
    }

    /** 새로 생긴 회차의 예약을 만들고, 이 분반의 대기 중 예약을 다시 계산한다(다음 회차가 바뀌면 앞 회차의 마감도 바뀐다). */
    public void onAdded(Long studyId, Long groupId, Collection<Long> addedMeetingIds, Instant now) {
        if (!settings.isLaunched()) {
            return;
        }
        List<StudyMeeting> all = meetings.findByStudyGroupIdOrderByScheduledAt(groupId);
        for (StudyMeeting meeting : all) {
            if (addedMeetingIds.contains(meeting.getId())) {
                reserveIfMissing(studyId, meeting, all, now);
            }
        }
        recalculate(all);
    }

    /** 회차 일시가 바뀌었다 — 이 분반의 대기 중 예약을 모두 다시 계산한다. */
    public void onRescheduled(Long groupId) {
        if (!settings.isLaunched()) {
            return;
        }
        recalculate(meetings.findByStudyGroupIdOrderByScheduledAt(groupId));
    }

    /** 회차가 삭제됐다 — 그 회차 예약을 취소하고 남은 회차의 대기 중 예약을 다시 계산한다. */
    public void onCancelled(Long groupId, Collection<Long> cancelledMeetingIds, Instant now) {
        if (!settings.isLaunched()) {
            return;
        }
        List<String> keys =
                cancelledMeetingIds.stream()
                        .map(WebNotificationRetroReservations::sourceKeyOf)
                        .toList();
        for (WebNotificationDispatch dispatch :
                dispatches.findByTypeAndSourceKeyIn(WebNotificationType.RETRO_OPENED, keys)) {
            if (dispatch.getStatus()
                    == com.studyclub.domain.webnotification.DispatchStatus.PENDING) {
                dispatch.cancel(now);
                dispatches.save(dispatch);
            }
        }
        recalculate(meetings.findByStudyGroupIdOrderByScheduledAt(groupId));
    }

    /**
     * 예약이 없는 정규 회차(클럽 제외)에 예약을 만든다. 예정 시각이 이미 지났거나 출시 기준 이전이면 만들지 않는다(소급 없음).
     *
     * @return 새로 만들었으면 true
     */
    public boolean reserveIfMissing(
            Long studyId, StudyMeeting meeting, List<StudyMeeting> all, Instant now) {
        if (meeting.isKickoff()
                || dispatches.existsByTypeAndSourceKey(
                        WebNotificationType.RETRO_OPENED, sourceKeyOf(meeting.getId()))) {
            return false;
        }
        Instant deliverAt = deliverAtOf(meeting, all);
        if (!deliverAt.isAfter(now)) {
            return false;
        }
        NotificationSubject subject = subjects.study(studyId, meeting.getStudyGroupId());
        if (subject.studyKind() == StudyKind.CLUB) {
            return false;
        }
        MeetingSnapshot snapshot =
                MeetingSnapshot.of(all, Set.of(meeting.getId())).stream().findFirst().orElseThrow();
        WebNotificationDispatch dispatch =
                WebNotificationDispatch.reserved(
                        sourceKeyOf(meeting.getId()),
                        subject,
                        new WebNotificationPayload.RetroOpened(
                                new MeetingRef(
                                        snapshot.meetingId(), snapshot.kind(), snapshot.number()),
                                RetroWritePolicy.deadline(meeting, all)),
                        deliverAt,
                        now);
        return recorder.record(dispatch);
    }

    /**
     * 보정 작업용 — 회차 하나를 읽어 예약이 없으면 만든다.
     *
     * @return 새로 만들었으면 true
     */
    public boolean reserveIfMissing(StudyMeeting meeting, Instant now) {
        Long studyId =
                groups.findById(meeting.getStudyGroupId()).map(g -> g.getStudyId()).orElse(null);
        if (studyId == null) {
            return false;
        }
        return reserveIfMissing(
                studyId,
                meeting,
                meetings.findByStudyGroupIdOrderByScheduledAt(meeting.getStudyGroupId()),
                now);
    }

    /** 이 분반 회차의 대기 중 예약을 최신 회차 · 마감으로 다시 계산해 예정 시각이 달라진 것만 옮긴다. 이미 보낸(DONE) 예약은 그대로다. */
    private void recalculate(List<StudyMeeting> all) {
        Map<String, StudyMeeting> byKey =
                all.stream()
                        .filter(m -> !m.isKickoff())
                        .collect(
                                Collectors.toMap(m -> sourceKeyOf(m.getId()), Function.identity()));
        if (byKey.isEmpty()) {
            return;
        }
        for (WebNotificationDispatch dispatch :
                dispatches.findByTypeAndSourceKeyIn(
                        WebNotificationType.RETRO_OPENED, new HashSet<>(byKey.keySet()))) {
            if (dispatch.getStatus()
                    != com.studyclub.domain.webnotification.DispatchStatus.PENDING) {
                continue;
            }
            Instant next = deliverAtOf(byKey.get(dispatch.getSourceKey()), all);
            if (!next.truncatedTo(ChronoUnit.MICROS).equals(dispatch.getDeliverAt())) {
                dispatch.reschedule(next.truncatedTo(ChronoUnit.MICROS));
                dispatches.save(dispatch);
            }
        }
    }
}
