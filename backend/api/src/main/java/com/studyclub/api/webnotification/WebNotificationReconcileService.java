package com.studyclub.api.webnotification;

import com.studyclub.domain.event.mail.ClubEventMailRepository;
import com.studyclub.domain.study.StudyMeeting;
import com.studyclub.domain.study.StudyMeetingRepository;
import com.studyclub.domain.webnotification.NotificationVisibility;
import com.studyclub.domain.webnotification.StoredPayload;
import com.studyclub.domain.webnotification.WebNotification;
import com.studyclub.domain.webnotification.WebNotificationRepository;
import java.time.Instant;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 보정 작업 — N21 미연결 보정 (specs/web-notification/spec.md 「보정 작업」). 행사 행 잠금이 막지 못한 경로(잠금 추가 전 배포 경계 · 수동
 * DB 복구)가 남아도 결국 연결되도록, 최근 90일 안의 연결 전 행사 취소 알림에 「본인이 받은 가장 이른 취소메일」을 잇는다. 조건부 UPDATE 라 몇 번을 돌려도 같은
 * 결과다.
 */
@Service
public class WebNotificationReconcileService {

    static final int BATCH_SIZE = 100;

    private static final Logger log =
            LoggerFactory.getLogger(WebNotificationReconcileService.class);

    private final WebNotificationRepository notifications;
    private final ClubEventMailRepository eventMails;
    private final StudyMeetingRepository meetings;
    private final WebNotificationRetroReservations retroReservations;
    private final TransactionTemplate transaction;

    WebNotificationReconcileService(
            WebNotificationRepository notifications,
            ClubEventMailRepository eventMails,
            StudyMeetingRepository meetings,
            WebNotificationRetroReservations retroReservations,
            PlatformTransactionManager manager) {
        this.notifications = notifications;
        this.eventMails = eventMails;
        this.meetings = meetings;
        this.retroReservations = retroReservations;
        this.transaction = new TransactionTemplate(manager);
    }

    /**
     * @return 이번에 원문을 이은 알림 수
     */
    public int linkCancellationMails(Instant now) {
        Instant windowStart = now.minus(NotificationVisibility.EXPOSURE);
        int linked = 0;
        long afterId = 0;
        while (true) {
            List<WebNotification> candidates =
                    notifications.findUnlinkedCancellations(
                            windowStart, now, afterId, PageRequest.of(0, BATCH_SIZE));
            if (candidates.isEmpty()) {
                return linked;
            }
            for (WebNotification candidate : candidates) {
                try {
                    Integer updated =
                            transaction.execute(status -> link(candidate, now, windowStart));
                    linked += updated == null ? 0 : updated;
                } catch (RuntimeException e) {
                    log.warn(
                            "웹 알림 취소메일 연결 보정 실패 notificationId={} error={}",
                            candidate.getId(),
                            e.getClass().getSimpleName());
                }
            }
            afterId = candidates.getLast().getId();
            if (candidates.size() < BATCH_SIZE) {
                return linked;
            }
        }
    }

    /**
     * N14 누락 예약 탐지 — 정규 회차이고 클럽이 아닌 스터디의 회차 중 {@code SCHEDULED_AT} 이 {@code now − 1일} 이후인 것을 {@code
     * (SCHEDULED_AT, ID)} 키셋 100건씩 읽어 예약이 없으면 만든다. 기능을 켜기 전에 미리 등록된 회차가 대상이다. 예정 시각이 이미 지났거나 출시 기준
     * 이전이면 만들지 않는다.
     *
     * @return 이번에 새로 만든 예약 수
     */
    public int reserveMissingRetros(Instant now) {
        Instant from = now.minus(java.time.Duration.ofDays(1));
        int created = 0;
        Instant afterAt = Instant.EPOCH;
        long afterId = 0;
        while (true) {
            List<StudyMeeting> candidates =
                    meetings.findRetroReservationCandidates(
                            from, afterAt, afterId, PageRequest.of(0, BATCH_SIZE));
            if (candidates.isEmpty()) {
                return created;
            }
            for (StudyMeeting candidate : candidates) {
                try {
                    Boolean made =
                            transaction.execute(
                                    status -> retroReservations.reserveIfMissing(candidate, now));
                    created += Boolean.TRUE.equals(made) ? 1 : 0;
                } catch (RuntimeException e) {
                    log.warn(
                            "웹 알림 회고 예약 보정 실패 meetingId={} error={}",
                            candidate.getId(),
                            e.getClass().getSimpleName());
                }
            }
            StudyMeeting last = candidates.getLast();
            afterAt = last.getScheduledAt();
            afterId = last.getId();
            if (candidates.size() < BATCH_SIZE) {
                return created;
            }
        }
    }

    private int link(WebNotification notification, Instant now, Instant windowStart) {
        Long eventId = StoredPayload.eventIdOf(notification.subject());
        if (eventId == null) {
            return 0;
        }
        return eventMails
                .findEarliestCancellationMailId(eventId, notification.getAccountId())
                .map(
                        mailId ->
                                notifications.linkContent(
                                        notification.getAccountId(),
                                        notification.getDedupKey(),
                                        mailId,
                                        now,
                                        windowStart))
                .orElse(0);
    }
}
