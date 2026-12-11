package com.studyclub.api.webnotification.subscriber;

import com.studyclub.api.webnotification.WebNotificationRecorder;
import com.studyclub.api.webnotification.WebNotificationSettings;
import com.studyclub.domain.event.ClubEventCancelledEvent;
import com.studyclub.domain.event.ClubEventDetailsChanged;
import com.studyclub.domain.event.ClubEventRegistrationSubmittedEvent;
import com.studyclub.domain.event.ClubEventRegistrationsCancelledEvent;
import com.studyclub.domain.event.ClubEventRegistrationsConfirmedEvent;
import com.studyclub.domain.event.ClubEventRegistrationsDeclinedEvent;
import com.studyclub.domain.event.ClubEventRepository;
import com.studyclub.domain.event.EventChannel;
import com.studyclub.domain.event.mail.ClubEventMail;
import com.studyclub.domain.event.mail.ClubEventMailRecipient;
import com.studyclub.domain.event.mail.ClubEventMailRepository;
import com.studyclub.domain.event.mail.ClubEventMailSentEvent;
import com.studyclub.domain.event.mail.ClubEventMailType;
import com.studyclub.domain.event.registration.ClubEventRegistration;
import com.studyclub.domain.event.registration.ClubEventRegistrationRepository;
import com.studyclub.domain.event.registration.ClubEventRegistrationStatus;
import com.studyclub.domain.webnotification.NotificationSubject;
import com.studyclub.domain.webnotification.WebNotification;
import com.studyclub.domain.webnotification.WebNotificationDispatch;
import com.studyclub.domain.webnotification.WebNotificationPayload;
import com.studyclub.domain.webnotification.WebNotificationRepository;
import com.studyclub.domain.webnotification.WebNotificationType;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * 행사 업무 이벤트 → 웹 알림 발생 건 (N15 ~ N19 · N21). {@code BEFORE_COMMIT} 이라 업무와 한 트랜잭션이다. 행사 전체 취소는 N18 을
 * 만들지 않는다(이벤트가 다르다) — N21 하나만, 그리고 취소 안내 메일이 접수되면 이미 만들어진 N21 에 원문을 잇는다.
 */
@Component
class EventWebNotificationSubscriber {

    private final WebNotificationRecorder recorder;
    private final WebNotificationSubjects subjects;
    private final ClubEventRegistrationRepository registrations;
    private final ClubEventMailRepository mails;
    private final ClubEventRepository events;
    private final WebNotificationRepository notifications;
    private final WebNotificationSettings settings;

    EventWebNotificationSubscriber(
            WebNotificationRecorder recorder,
            WebNotificationSubjects subjects,
            ClubEventRegistrationRepository registrations,
            ClubEventMailRepository mails,
            ClubEventRepository events,
            WebNotificationRepository notifications,
            WebNotificationSettings settings) {
        this.recorder = recorder;
        this.subjects = subjects;
        this.registrations = registrations;
        this.mails = mails;
        this.events = events;
        this.notifications = notifications;
        this.settings = settings;
    }

    /** N15(접수 대기) · N16(자동 확정). */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onSubmitted(ClubEventRegistrationSubmittedEvent event) {
        ClubEventRegistration registration =
                registrations.findById(event.registrationId()).orElseThrow();
        WebNotificationPayload facts =
                event.status() == ClubEventRegistrationStatus.CONFIRMED
                        ? new WebNotificationPayload.EventRegistrationConfirmed(
                                event.registrationId(), registration.getChannel())
                        : new WebNotificationPayload.EventRegistrationPending(
                                event.registrationId());
        recordPerRegistration(event.clubEventId(), registration, facts, event.occurredAt());
    }

    /** N16 — 운영진 확정 · 확정 방식 전환의 일괄 확정. */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onConfirmed(ClubEventRegistrationsConfirmedEvent event) {
        for (ClubEventRegistration registration :
                registrations.findAllById(event.registrationIds())) {
            recordPerRegistration(
                    event.clubEventId(),
                    registration,
                    new WebNotificationPayload.EventRegistrationConfirmed(
                            registration.getId(), registration.getChannel()),
                    event.occurredAt());
        }
    }

    /** N17 */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onDeclined(ClubEventRegistrationsDeclinedEvent event) {
        WebNotificationPayload.DeclineCause cause =
                event.cause() == ClubEventRegistrationsDeclinedEvent.Cause.EVENT_ENDED
                        ? WebNotificationPayload.DeclineCause.EVENT_ENDED
                        : WebNotificationPayload.DeclineCause.ADMIN;
        for (ClubEventRegistration registration :
                registrations.findAllById(event.registrationIds())) {
            recordPerRegistration(
                    event.clubEventId(),
                    registration,
                    new WebNotificationPayload.EventRegistrationDeclined(
                            registration.getId(), cause),
                    event.occurredAt());
        }
    }

    /** N18 — 본인 취소 · 운영진 개별 취소. 행사 전체 취소는 이 이벤트가 아니다. */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onCancelled(ClubEventRegistrationsCancelledEvent event) {
        WebNotificationPayload.CancelCause cause =
                event.cause() == ClubEventRegistrationsCancelledEvent.Cause.SELF
                        ? WebNotificationPayload.CancelCause.SELF
                        : WebNotificationPayload.CancelCause.ADMIN;
        for (ClubEventRegistration registration :
                registrations.findAllById(event.registrationIds())) {
            recordPerRegistration(
                    event.clubEventId(),
                    registration,
                    new WebNotificationPayload.EventRegistrationCancelled(
                            registration.getId(), cause),
                    event.occurredAt());
        }
    }

    /** N19(행사 안내) · N21 원문 연결(취소 안내). 메일이 접수된 같은 트랜잭션이다. */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onMailSent(ClubEventMailSentEvent event) {
        ClubEventMail mail = mails.findById(event.mailId()).orElseThrow();
        if (event.type() == ClubEventMailType.ANNOUNCEMENT) {
            WebNotificationDispatch dispatch =
                    WebNotificationDispatch.fixed(
                            "event-mail:" + event.mailId(),
                            subjects.event(event.clubEventId()),
                            new WebNotificationPayload.EventAnnouncement(event.mailId()),
                            event.occurredAt());
            for (ClubEventMailRecipient recipient : mail.getRecipients()) {
                dispatch.addRecipient(recipient.getAccountId(), Map.of());
            }
            recorder.record(dispatch);
            return;
        }
        linkCancellationMail(event, mail);
    }

    /**
     * 이미 만들어진 N21 에 취소메일 원문을 잇는다. 행사 행을 첫 문장으로 잠가 N21 전달기와 한 줄로 선다 — 뒤에 선 쪽이 앞선 쪽의 커밋 결과를 본다. 연결이
     * 없는 알림에만, 최초 메일 하나로 수렴한다.
     */
    private void linkCancellationMail(ClubEventMailSentEvent event, ClubEventMail mail) {
        // 꺼져 있으면 아무것도 건드리지 않는다 — 행사 행 잠금도 잡지 않는다 (리뷰 #608 R17)
        if (!settings.isLaunched()) {
            return;
        }
        events.findByIdForUpdate(event.clubEventId());
        Instant now = Instant.now();
        String dedupKey =
                WebNotification.dedupKeyOf(
                        WebNotificationType.EVENT_CANCELLED, "event:" + event.clubEventId());
        Instant windowStart = now.minus(Duration.ofDays(90));
        for (ClubEventMailRecipient recipient : mail.getRecipients()) {
            notifications.linkContent(
                    recipient.getAccountId(), dedupKey, event.mailId(), now, windowStart);
        }
    }

    /** N20 은 {@code club_event.details_changed} 를 받는 곳에서 다룬다. N21 — 취소 직전 대기·확정 신청자. */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onEventCancelled(ClubEventCancelledEvent event) {
        WebNotificationDispatch dispatch =
                WebNotificationDispatch.fixed(
                        "event:" + event.clubEventId(),
                        subjects.event(event.clubEventId()),
                        new WebNotificationPayload.NoFacts(WebNotificationType.EVENT_CANCELLED),
                        event.occurredAt());
        List<ClubEventRegistration> cancelled =
                registrations.findAllById(event.cancelledRegistrationIds());
        cancelled.forEach(r -> dispatch.addRecipient(r.getAccountId(), Map.of()));
        recorder.record(dispatch);
    }

    /**
     * N20 — 바뀐 항목마다 받는 사람이 다르다. 일시는 확정·대기 신청자, 장소는 오프라인 확정자, 온라인 링크는 온라인 확정자. 한 사람이 여러 항목에 걸리면 합집합
     * 1건이고, 같은 저장에서 이번에 확정된 신청은 확정 알림(N16)만 받는다.
     */
    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onDetailsChanged(ClubEventDetailsChanged event) {
        Map<Long, java.util.Set<ClubEventDetailsChanged.Field>> byAccount =
                new java.util.LinkedHashMap<>();
        List<ClubEventRegistration> active =
                registrations.findAllById(
                        registrations.findIdsByClubEventIdAndStatusIn(
                                event.clubEventId(),
                                List.of(
                                        ClubEventRegistrationStatus.CONFIRMED,
                                        ClubEventRegistrationStatus.PENDING)));
        for (ClubEventRegistration registration : active) {
            if (event.newlyConfirmedRegistrationIds().contains(registration.getId())) {
                continue;
            }
            boolean confirmed = registration.getStatus() == ClubEventRegistrationStatus.CONFIRMED;
            for (ClubEventDetailsChanged.Field field : event.changedFields()) {
                boolean receives =
                        switch (field) {
                            case TIME -> true;
                            case VENUE ->
                                    confirmed && registration.getChannel() == EventChannel.OFFLINE;
                            case ONLINE_URL ->
                                    confirmed && registration.getChannel() == EventChannel.ONLINE;
                        };
                if (receives) {
                    byAccount
                            .computeIfAbsent(
                                    registration.getAccountId(),
                                    k ->
                                            java.util.EnumSet.noneOf(
                                                    ClubEventDetailsChanged.Field.class))
                            .add(field);
                }
            }
        }
        if (byAccount.isEmpty()) {
            return;
        }
        List<WebNotificationPayload.ChangedField> all =
                event.changedFields().stream()
                        .map(f -> WebNotificationPayload.ChangedField.valueOf(f.name()))
                        .toList();
        WebNotificationDispatch dispatch =
                WebNotificationDispatch.fixed(
                        event.eventId().toString(),
                        subjects.event(event.clubEventId()),
                        new WebNotificationPayload.EventDetailsChanged(all),
                        event.occurredAt());
        byAccount.forEach(
                (accountId, fields) ->
                        dispatch.addRecipient(
                                accountId,
                                Map.of("changedFields", fields.stream().map(Enum::name).toList())));
        recorder.record(dispatch);
    }

    private void recordPerRegistration(
            Long eventId,
            ClubEventRegistration registration,
            WebNotificationPayload facts,
            Instant occurredAt) {
        NotificationSubject subject = subjects.event(eventId);
        WebNotificationDispatch dispatch =
                WebNotificationDispatch.fixed(
                        "registration:" + registration.getId(), subject, facts, occurredAt);
        dispatch.addRecipient(registration.getAccountId(), Map.of());
        recorder.record(dispatch);
    }
}
