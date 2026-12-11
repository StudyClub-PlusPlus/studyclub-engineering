package com.studyclub.api.webnotification.subscriber;

import com.studyclub.api.webnotification.WebNotificationRetroReservations;
import com.studyclub.domain.study.MeetingSnapshot;
import com.studyclub.domain.study.StudyMeetingsAdded;
import com.studyclub.domain.study.StudyMeetingsCancelled;
import com.studyclub.domain.study.StudyMeetingsRescheduled;
import java.time.Instant;
import java.util.List;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * 회차 이벤트 → N14 회고 안내 예약 관리 (specs/web-notification/spec.md 「N14 회고 예약」 3 · 4). 회차를 저장한 업무 트랜잭션
 * 안(BEFORE_COMMIT)에서 예약을 만들고 · 다시 계산하고 · 취소한다. 예약이 아니라 알림 행은 예정 시각에 전달기가 만든다.
 */
@Component
class RetroWebNotificationSubscriber {

    private final WebNotificationRetroReservations reservations;

    RetroWebNotificationSubscriber(WebNotificationRetroReservations reservations) {
        this.reservations = reservations;
    }

    /** 새 정규 회차마다 예약 1건, 그리고 이 분반의 대기 중 예약 재계산. */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onMeetingsAdded(StudyMeetingsAdded event) {
        reservations.onAdded(
                event.studyId(), event.studyGroupId(), idsOf(event.meetings()), Instant.now());
    }

    /** 일시가 바뀌면 이 분반의 대기 중 예약 전부를 다시 계산한다(다음 회차가 바뀌면 앞 회차의 마감도 바뀐다). */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onMeetingsRescheduled(StudyMeetingsRescheduled event) {
        reservations.onRescheduled(event.studyGroupId());
    }

    /** 삭제된 회차의 예약은 취소하고 남은 회차를 다시 계산한다. */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onMeetingsCancelled(StudyMeetingsCancelled event) {
        reservations.onCancelled(event.studyGroupId(), idsOf(event.meetings()), Instant.now());
    }

    private static List<Long> idsOf(List<MeetingSnapshot> meetings) {
        return meetings.stream().map(MeetingSnapshot::meetingId).toList();
    }
}
