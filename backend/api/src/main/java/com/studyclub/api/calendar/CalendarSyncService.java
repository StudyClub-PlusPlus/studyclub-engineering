package com.studyclub.api.calendar;

import com.studyclub.common.event.EventMeta;
import com.studyclub.domain.calendar.CalendarConnectedEvent;
import com.studyclub.domain.calendar.CalendarConnection;
import com.studyclub.domain.calendar.CalendarConnectionRepository;
import com.studyclub.domain.calendar.CalendarConnectionStoredStatus;
import com.studyclub.domain.calendar.CalendarEventLink;
import com.studyclub.domain.calendar.CalendarEventLinkRepository;
import com.studyclub.domain.calendar.CalendarGateway;
import com.studyclub.domain.calendar.CalendarGateway.CalendarPresence;
import com.studyclub.domain.calendar.CalendarGatewayException;
import com.studyclub.domain.calendar.CalendarGatewayException.Kind;
import com.studyclub.domain.calendar.CalendarTargetReader;
import jakarta.persistence.PersistenceException;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.hibernate.exception.ConstraintViolationException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

/**
 * 목표 상태 대조 (specs/calendar §동기화 규칙). 트랜잭션을 걸지 않는다 — Google 호출은 트랜잭션 밖에서 하고, 저장은 {@link
 * CalendarConnectionMutator} 의 짧은 조건부 갱신으로만 한다.
 */
@Service
public class CalendarSyncService {

    private static final Logger log = LoggerFactory.getLogger(CalendarSyncService.class);
    private static final String CALENDAR_NAME = "StudyClub";
    private static final Duration MEETING_LENGTH = Duration.ofHours(1);
    private static final int CALENDAR_ID_SAVE_TRIES = 3;

    private final CalendarConnectionRepository connectionRepository;
    private final CalendarEventLinkRepository linkRepository;
    private final CalendarTargetReader targetReader;
    private final CalendarGateway calendarGateway;
    private final GoogleCalendarOAuthClient oauthClient;
    private final TokenCipher tokenCipher;
    private final CalendarConnectionMutator mutator;
    private final ApplicationEventPublisher eventPublisher;

    public CalendarSyncService(
            CalendarConnectionRepository connectionRepository,
            CalendarEventLinkRepository linkRepository,
            CalendarTargetReader targetReader,
            CalendarGateway calendarGateway,
            GoogleCalendarOAuthClient oauthClient,
            TokenCipher tokenCipher,
            CalendarConnectionMutator mutator,
            ApplicationEventPublisher eventPublisher) {
        this.connectionRepository = connectionRepository;
        this.linkRepository = linkRepository;
        this.targetReader = targetReader;
        this.calendarGateway = calendarGateway;
        this.oauthClient = oauthClient;
        this.tokenCipher = tokenCipher;
        this.mutator = mutator;
        this.eventPublisher = eventPublisher;
    }

    /** 연동 접수가 커밋된 뒤 부른다. 실행기 대기열이 넘쳐 버려져도 주기 대조가 이어받는다. */
    @Async
    public void reconcileInBackground(long connectionId) {
        reconcileQuietly(connectionId);
    }

    public void reconcileQuietly(long connectionId) {
        try {
            reconcile(connectionId);
        } catch (RuntimeException e) {
            log.warn("calendar reconcile failed connectionId={}", connectionId, e);
        }
    }

    public void reconcile(long connectionId) {
        Instant now = Instant.now();
        CalendarConnection connection = connectionRepository.findById(connectionId).orElse(null);
        if (connection == null
                || connection.getConnectStartedAt() == null
                || (connection.getStatus() != CalendarConnectionStoredStatus.PENDING
                        && connection.getStatus() != CalendarConnectionStoredStatus.CONNECTED)) {
            return;
        }
        CalendarAttempt attempt = CalendarAttempt.of(connection);
        if (attempt.pending()
                && attempt.startedAt().plus(CalendarConnection.PENDING_TIMEOUT).isBefore(now)) {
            mutator.markFailed(attempt, "TIMEOUT");
            return;
        }
        String refreshToken;
        try {
            refreshToken = tokenCipher.decrypt(connection.getRefreshTokenEnc());
        } catch (IllegalArgumentException e) {
            log.warn("calendar token unreadable connectionId={}", connectionId);
            return;
        }
        if (!StringUtils.hasText(refreshToken)) {
            return;
        }
        try {
            sync(attempt, refreshToken, connection.getCalendarId(), now);
        } catch (CalendarGatewayException e) {
            onFailure(attempt, e);
        } catch (DataAccessException | PersistenceException e) {
            // 대응 기록을 저장하지 못했다 — 완료로 올리지 않고 상태를 그대로 둬 다음 대조가 다시 한다
            log.warn("calendar reconcile db failure connectionId={}", connectionId, e);
        }
    }

    private void sync(
            CalendarAttempt attempt, String refreshToken, String storedCalendarId, Instant now) {
        String accessToken = oauthClient.refreshAccessToken(refreshToken);
        CalendarTargetReader.Targets targets =
                targetReader.targetsForAccount(attempt.accountId(), now);
        String calendarId = ensureCalendar(attempt, accessToken, storedCalendarId, now);
        if (calendarId == null) {
            return;
        }
        SyncOutcome outcome = syncEvents(attempt, accessToken, calendarId, targets, now, true);
        if (outcome == SyncOutcome.STOPPED) {
            return;
        }
        if (outcome == SyncOutcome.SOME_FAILED) {
            mutator.recordError(attempt, "GOOGLE_ERROR");
            return;
        }
        if (!attempt.pending()) {
            mutator.markSynced(attempt, now);
            return;
        }
        if (mutator.markConnected(attempt, now) == 1) {
            eventPublisher.publishEvent(
                    new CalendarConnectedEvent(
                            EventMeta.now(attempt.accountId()),
                            attempt.accountId(),
                            attempt.connectionId(),
                            attempt.reconnect(),
                            targets.studies().size(),
                            targets.meetings().size()));
        }
    }

    private void onFailure(CalendarAttempt attempt, CalendarGatewayException e) {
        log.info(
                "calendar reconcile stopped connectionId={} kind={} ({})",
                attempt.connectionId(),
                e.kind(),
                e.getMessage());
        if (e.kind() == Kind.RETRYABLE) {
            mutator.recordError(attempt, "GOOGLE_RETRYABLE");
            return;
        }
        if (e.kind() == Kind.INVALID_GRANT) {
            if (attempt.pending()) {
                mutator.markFailed(attempt, "INVALID_GRANT");
            } else {
                mutator.markRevoked(attempt);
            }
            return;
        }
        if (attempt.pending()) {
            mutator.markFailed(attempt, "GOOGLE_ERROR");
        } else {
            mutator.recordError(attempt, "GOOGLE_ERROR");
        }
    }

    /**
     * 존재 확인(`calendars.get`)은 연동 시작(`PENDING`) 때만 한다. 연동 중에는 일정 호출이 404 를 받을 때 확인한다 (결정 21).
     *
     * @return 쓸 캘린더 ID. 다른 작업이 만드는 중이거나 이 시도가 무효가 됐으면 null — 이번 주기를 건너뛴다
     */
    private String ensureCalendar(
            CalendarAttempt attempt, String accessToken, String storedCalendarId, Instant now) {
        if (!StringUtils.hasText(storedCalendarId)) {
            return createCalendar(attempt, accessToken, now);
        }
        if (!attempt.pending()
                || calendarGateway.getCalendar(accessToken, storedCalendarId)
                        == CalendarPresence.EXISTS) {
            return storedCalendarId;
        }
        return recreateCalendar(attempt, accessToken, storedCalendarId, now);
    }

    private String createCalendar(CalendarAttempt attempt, String accessToken, Instant now) {
        if (mutator.acquireCalendarCreate(attempt, now) == 0) {
            return currentCalendarId(attempt);
        }
        return storeCalendarId(attempt, calendarGateway.insertCalendar(accessToken, CALENDAR_NAME));
    }

    private String recreateCalendar(
            CalendarAttempt attempt, String accessToken, String missingCalendarId, Instant now) {
        if (!mutator.resetMissingCalendar(attempt, missingCalendarId, now)) {
            String current = currentCalendarId(attempt);
            return missingCalendarId.equals(current) ? null : current;
        }
        return storeCalendarId(attempt, calendarGateway.insertCalendar(accessToken, CALENDAR_NAME));
    }

    /** 응답을 받은 캘린더 ID 는 저장이 실패해도 메모리의 값으로 다시 저장해 본다 (결정 22). */
    private String storeCalendarId(CalendarAttempt attempt, String calendarId) {
        for (int i = 1; i <= CALENDAR_ID_SAVE_TRIES; i++) {
            try {
                return mutator.saveCalendarId(attempt, calendarId) == 1 ? calendarId : null;
            } catch (DataAccessException | PersistenceException e) {
                log.warn(
                        "calendar id save failed connectionId={} try={}",
                        attempt.connectionId(),
                        i,
                        e);
            }
        }
        return null;
    }

    private String currentCalendarId(CalendarAttempt attempt) {
        return connectionRepository
                .findById(attempt.connectionId())
                .filter(c -> c.getStatus() == attempt.status())
                .filter(c -> attempt.startedAt().equals(c.getConnectStartedAt()))
                .map(CalendarConnection::getCalendarId)
                .filter(StringUtils::hasText)
                .orElse(null);
    }

    private enum SyncOutcome {
        /** 모두 반영했다 */
        DONE,
        /** {@code CONNECTED} 에서 몇 회차가 복구 불가 오류로 빠졌다 — 나머지는 반영했다 */
        SOME_FAILED,
        /** 이 시도가 무효가 됐거나 캘린더를 다시 만들지 못했다 */
        STOPPED
    }

    /**
     * 목표 집합 D 와 대응 기록 L 을 대조한다. 복구 가능한 오류 · 권한 오류는 예외로 빠져나가 삭제 단계까지 가지 않는다. 복구 불가 오류는 {@code
     * PENDING} 이면 예외로 끝내고(→ {@code FAILED}), {@code CONNECTED} 면 그 회차만 건너뛰고 나머지를 계속한다 (§동기화 규칙
     * 「실패」).
     */
    private SyncOutcome syncEvents(
            CalendarAttempt attempt,
            String accessToken,
            String calendarId,
            CalendarTargetReader.Targets targets,
            Instant now,
            boolean mayRecreateCalendar) {
        Map<Long, CalendarEventLink> linkByMeeting =
                linkRepository.findByCalendarConnectionId(attempt.connectionId()).stream()
                        .collect(
                                Collectors.toMap(
                                        CalendarEventLink::getStudyMeetingId, Function.identity()));
        Set<Long> desired =
                targets.meetings().stream()
                        .map(CalendarTargetReader.MeetingTarget::meetingId)
                        .collect(Collectors.toSet());
        boolean someFailed = false;

        for (CalendarTargetReader.MeetingTarget meeting : targets.meetings()) {
            String summary = CalendarEventTitle.summary(meeting);
            Instant start = meeting.scheduledAt();
            String description = meeting.discordChannelUrl();
            String hash = CalendarSyncHash.of(summary, start, description);
            CalendarEventLink existing = linkByMeeting.get(meeting.meetingId());
            if (existing != null && hash.equals(existing.getSyncHash())) {
                continue;
            }
            CalendarGateway.EventPayload payload =
                    new CalendarGateway.EventPayload(
                            existing == null
                                    ? CalendarGoogleIds.eventId(meeting.meetingId())
                                    : existing.getGoogleEventId(),
                            summary,
                            start,
                            start.plus(MEETING_LENGTH),
                            description);
            String eventId;
            try {
                eventId = upsert(accessToken, calendarId, existing, payload);
            } catch (CalendarGatewayException e) {
                if (e.kind() == Kind.NON_RETRYABLE && !attempt.pending()) {
                    logSkipped(attempt, meeting.meetingId(), e);
                    someFailed = true;
                    continue;
                }
                if (e.kind() != Kind.NOT_FOUND) {
                    throw e;
                }
                if (calendarGateway.getCalendar(accessToken, calendarId)
                        == CalendarPresence.MISSING) {
                    if (!mayRecreateCalendar) {
                        return SyncOutcome.STOPPED;
                    }
                    String recreated = recreateCalendar(attempt, accessToken, calendarId, now);
                    return recreated == null
                            ? SyncOutcome.STOPPED
                            : syncEvents(attempt, accessToken, recreated, targets, now, false);
                }
                try {
                    eventId = calendarGateway.insertEvent(accessToken, calendarId, payload);
                } catch (CalendarGatewayException retryFailure) {
                    if (retryFailure.kind() == Kind.NON_RETRYABLE && !attempt.pending()) {
                        logSkipped(attempt, meeting.meetingId(), retryFailure);
                        someFailed = true;
                        continue;
                    }
                    throw retryFailure;
                }
            }
            if (!saveLink(attempt, existing, meeting.meetingId(), eventId, hash, start, now)) {
                return SyncOutcome.STOPPED;
            }
        }

        for (CalendarEventLink link : linkByMeeting.values()) {
            if (desired.contains(link.getStudyMeetingId())
                    || !now.isBefore(link.getStartsAt().plus(MEETING_LENGTH))) {
                continue;
            }
            try {
                calendarGateway.deleteEvent(accessToken, calendarId, link.getGoogleEventId());
            } catch (CalendarGatewayException e) {
                if (e.kind() == Kind.NON_RETRYABLE && !attempt.pending()) {
                    logSkipped(attempt, link.getStudyMeetingId(), e);
                    someFailed = true;
                    continue;
                }
                throw e;
            }
            if (mutator.deleteLink(attempt, link.getId()) == 0 && !mutator.isCurrent(attempt)) {
                return SyncOutcome.STOPPED;
            }
        }
        return someFailed ? SyncOutcome.SOME_FAILED : SyncOutcome.DONE;
    }

    /**
     * @return Google 에 일정이 실제로 있는 ID
     */
    private String upsert(
            String accessToken,
            String calendarId,
            CalendarEventLink existing,
            CalendarGateway.EventPayload payload) {
        if (existing == null) {
            return calendarGateway.insertEvent(accessToken, calendarId, payload);
        }
        calendarGateway.patchEvent(accessToken, calendarId, payload);
        return payload.id();
    }

    private static void logSkipped(
            CalendarAttempt attempt, long meetingId, CalendarGatewayException e) {
        log.warn(
                "calendar event skipped connectionId={} meetingId={} ({})",
                attempt.connectionId(),
                meetingId,
                e.getMessage());
    }

    /**
     * 대응 기록이 저장된 것을 확인했을 때만 계속한다. 같은 회차를 동시에 넣은 작업과 겹친 유일 제약 위반은 그 작업이 저장한 것으로 보고, 그 밖의 DB 오류는 던져
     * 이번 대조를 완료로 올리지 않는다.
     *
     * @return 계속해도 되면 true. 해제 · 재연동 등으로 시도가 무효가 됐거나 대응이 없으면 false
     */
    private boolean saveLink(
            CalendarAttempt attempt,
            CalendarEventLink existing,
            long meetingId,
            String googleEventId,
            String hash,
            Instant start,
            Instant now) {
        int saved;
        try {
            saved =
                    existing == null
                            ? mutator.insertLink(
                                    attempt, meetingId, googleEventId, hash, start, now)
                            : mutator.updateLink(
                                    attempt, existing.getId(), googleEventId, hash, start);
        } catch (DataIntegrityViolationException | ConstraintViolationException e) {
            saved = 0;
        }
        return saved == 1
                || (mutator.isCurrent(attempt)
                        && linkRepository.existsByCalendarConnectionIdAndStudyMeetingId(
                                attempt.connectionId(), meetingId));
    }
}
