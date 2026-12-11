package com.studyclub.api.retro;

import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.study.StudyMeeting;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;

/**
 * 회고 작성 규칙 — 작성 시작 · 마감 · 쓸 사람. {@link MeetingRetroService} 와 웹 알림(N14)이 같은 계산을 쓴다. 상태가 없는 정적 계산이라
 * 어디서든 부를 수 있다. 계산식은 회고 서비스에 있던 것을 그대로 옮겼다(specs/web-notification/spec.md 「N14 회고 예약」).
 */
public final class RetroWritePolicy {

    private static final long MEETING_DEFAULT_DURATION_MIN = 120;
    private static final long LAST_MEETING_EXTRA_DAYS = 7;

    private RetroWritePolicy() {}

    /** 작성 시작 — {@code END_AT} 이 있으면 그 값, 없으면 {@code SCHEDULED_AT + 120분}. */
    public static Instant meetingEndAt(StudyMeeting meeting) {
        return meeting.getEndAt() != null
                ? meeting.getEndAt()
                : meeting.getScheduledAt().plus(MEETING_DEFAULT_DURATION_MIN, ChronoUnit.MINUTES);
    }

    /**
     * 작성 마감 — 다음 정규 회차가 있으면 그 회차의 예정 시각, 마지막 정규 회차면 작성 시작 + 7일.
     *
     * @param allMeetings 같은 분반의 모든 회차
     */
    public static Instant deadline(StudyMeeting target, List<StudyMeeting> allMeetings) {
        return allMeetings.stream()
                .filter(m -> !m.isKickoff())
                .filter(m -> m.getScheduledAt().isAfter(target.getScheduledAt()))
                .map(StudyMeeting::getScheduledAt)
                .min(Instant::compareTo)
                .orElseGet(
                        () -> meetingEndAt(target).plus(LAST_MEETING_EXTRA_DAYS, ChronoUnit.DAYS));
    }

    /**
     * 쓸 사람 — 그 회차 예정 시각 기준으로 반에 있던 참여자({@code joinedAt ≤ scheduledAt}, {@code leftAt} 없음 또는 ≥
     * scheduledAt).
     */
    public static boolean isWritableParticipant(
            StudyParticipant participant, StudyMeeting meeting) {
        Instant scheduledAt = meeting.getScheduledAt();
        return !participant.getJoinedAt().isAfter(scheduledAt)
                && (participant.getLeftAt() == null
                        || !participant.getLeftAt().isBefore(scheduledAt));
    }
}
