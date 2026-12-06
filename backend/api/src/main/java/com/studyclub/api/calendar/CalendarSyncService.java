package com.studyclub.api.calendar;

import com.studyclub.common.event.EventMeta;
import com.studyclub.domain.calendar.CalendarConnectedEvent;
import com.studyclub.domain.calendar.CalendarConnection;
import com.studyclub.domain.calendar.CalendarConnectionRepository;
import com.studyclub.domain.calendar.CalendarConnectionStoredStatus;
import com.studyclub.domain.calendar.CalendarEventLink;
import com.studyclub.domain.calendar.CalendarEventLinkRepository;
import com.studyclub.domain.calendar.CalendarGateway;
import com.studyclub.domain.calendar.CalendarTargetReader;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

@Service
public class CalendarSyncService {

    private static final Logger log = LoggerFactory.getLogger(CalendarSyncService.class);
    private static final String CALENDAR_NAME = "StudyClub";
    private static final Duration MEETING_LENGTH = Duration.ofHours(1);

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

    public void reconcileAsync(long connectionId) {
        try {
            reconcile(connectionId);
        } catch (RuntimeException e) {
            log.warn("calendar reconcile failed connectionId={}", connectionId, e);
        }
    }

    @Transactional
    public void reconcile(long connectionId) {
        Instant now = Instant.now();
        CalendarConnection connection = connectionRepository.findById(connectionId).orElse(null);
        if (connection == null) {
            return;
        }
        CalendarConnectionStoredStatus status = connection.getStatus();
        if (status != CalendarConnectionStoredStatus.PENDING
                && status != CalendarConnectionStoredStatus.CONNECTED) {
            return;
        }
        Instant startedAt = connection.getConnectStartedAt();
        if (status == CalendarConnectionStoredStatus.PENDING
                && startedAt != null
                && startedAt.plus(CalendarConnection.PENDING_TIMEOUT).isBefore(now)) {
            mutator.markFailed(connectionId, startedAt, "TIMEOUT");
            return;
        }
        String refresh = tokenCipher.decrypt(connection.getRefreshTokenEnc());
        if (!StringUtils.hasText(refresh)) {
            return;
        }
        String accessToken;
        try {
            accessToken = oauthClient.refreshAccessToken(refresh);
        } catch (RuntimeException e) {
            if (calendarGateway.isInvalidGrant(e)) {
                if (status == CalendarConnectionStoredStatus.CONNECTED) {
                    mutator.markRevoked(connectionId);
                } else if (startedAt != null) {
                    mutator.markFailed(connectionId, startedAt, "INVALID_GRANT");
                }
            }
            return;
        }

        CalendarTargetReader.Targets targets =
                targetReader.targetsForAccount(connection.getAccountId(), now);
        String calendarId = ensureCalendar(connection, accessToken, startedAt, now);
        if (!StringUtils.hasText(calendarId)) {
            return;
        }
        connection = connectionRepository.findById(connectionId).orElseThrow();
        if (!isSameAttempt(connection, startedAt, status)) {
            return;
        }

        List<CalendarEventLink> links = linkRepository.findByCalendarConnectionId(connectionId);
        Map<Long, CalendarEventLink> linkByMeeting = new HashMap<>();
        for (CalendarEventLink link : links) {
            linkByMeeting.put(link.getStudyMeetingId(), link);
        }
        Set<Long> desiredIds = new HashSet<>();
        boolean retryableFailure = false;
        for (CalendarTargetReader.MeetingTarget meeting : targets.meetings()) {
            desiredIds.add(meeting.meetingId());
            String summary = CalendarEventTitle.summary(meeting);
            Instant start = meeting.scheduledAt();
            Instant end = start.plus(MEETING_LENGTH);
            String description = meeting.discordChannelUrl();
            String hash = CalendarSyncHash.of(summary, start, description);
            String eventId = CalendarGoogleIds.eventId(meeting.meetingId());
            CalendarEventLink existing = linkByMeeting.get(meeting.meetingId());
            if (existing != null && hash.equals(existing.getSyncHash())) {
                continue;
            }
            CalendarGateway.EventPayload payload =
                    new CalendarGateway.EventPayload(eventId, summary, start, end, description);
            try {
                if (existing == null) {
                    calendarGateway.insertEvent(accessToken, calendarId, payload);
                    saveLink(
                            connection,
                            meeting.meetingId(),
                            eventId,
                            hash,
                            start,
                            startedAt,
                            status);
                } else {
                    calendarGateway.patchEvent(accessToken, calendarId, eventId, payload);
                    existing.refreshSync(hash, start);
                    linkRepository.save(existing);
                }
            } catch (RuntimeException e) {
                if (calendarGateway.isRetryable(e)) {
                    retryableFailure = true;
                    break;
                }
                if (calendarGateway.isInvalidGrant(e)) {
                    if (status == CalendarConnectionStoredStatus.CONNECTED) {
                        mutator.markRevoked(connectionId);
                    } else if (startedAt != null) {
                        mutator.markFailed(connectionId, startedAt, "INVALID_GRANT");
                    }
                    return;
                }
                if (startedAt != null && status == CalendarConnectionStoredStatus.PENDING) {
                    mutator.markFailed(connectionId, startedAt, "GOOGLE_ERROR");
                }
                return;
            }
        }

        for (CalendarEventLink link : links) {
            if (desiredIds.contains(link.getStudyMeetingId())) {
                continue;
            }
            Instant end = link.getStartsAt().plus(MEETING_LENGTH);
            if (!now.isBefore(end)) {
                continue;
            }
            try {
                calendarGateway.deleteEvent(accessToken, calendarId, link.getGoogleEventId());
                linkRepository.delete(link);
            } catch (RuntimeException e) {
                if (calendarGateway.isRetryable(e)) {
                    retryableFailure = true;
                    break;
                }
            }
        }

        if (retryableFailure) {
            return;
        }
        if (status == CalendarConnectionStoredStatus.PENDING && startedAt != null) {
            int updated = mutator.markConnected(connectionId, startedAt, now);
            if (updated == 1) {
                eventPublisher.publishEvent(
                        new CalendarConnectedEvent(
                                EventMeta.now(connection.getAccountId()),
                                connection.getAccountId(),
                                connectionId,
                                connection.isAttemptReconnect(),
                                targets.studies().size(),
                                targets.meetings().size()));
            }
        }
    }

    private String ensureCalendar(
            CalendarConnection connection, String accessToken, Instant startedAt, Instant now) {
        long id = connection.getId();
        String calendarId = connection.getCalendarId();
        if (StringUtils.hasText(calendarId)) {
            if (calendarGateway.getCalendar(accessToken, calendarId)
                    == CalendarGateway.CalendarPresence.EXISTS) {
                return calendarId;
            }
            connection.clearCalendarId();
            connectionRepository.save(connection);
            linkRepository.deleteByCalendarConnectionId(id);
            calendarId = null;
        }
        if (!StringUtils.hasText(calendarId)) {
            if (connection.getStatus() == CalendarConnectionStoredStatus.PENDING
                    && startedAt != null) {
                if (mutator.tryAcquireCalendarCreate(id, startedAt, now) == 0) {
                    return connectionRepository
                            .findById(id)
                            .map(CalendarConnection::getCalendarId)
                            .orElse(null);
                }
            }
            try {
                calendarId = calendarGateway.insertCalendar(accessToken, CALENDAR_NAME);
                if (connection.getStatus() == CalendarConnectionStoredStatus.PENDING
                        && startedAt != null) {
                    mutator.saveCalendarIdIfPending(id, startedAt, calendarId, now);
                } else {
                    CalendarConnection row = connectionRepository.findById(id).orElseThrow();
                    row.assignCalendarId(calendarId);
                    connectionRepository.save(row);
                }
            } catch (RuntimeException e) {
                return null;
            }
        }
        return calendarId;
    }

    private boolean isSameAttempt(
            CalendarConnection connection,
            Instant startedAt,
            CalendarConnectionStoredStatus expected) {
        if (expected == CalendarConnectionStoredStatus.CONNECTED) {
            return connection.getStatus() == CalendarConnectionStoredStatus.CONNECTED;
        }
        return connection.getStatus() == CalendarConnectionStoredStatus.PENDING
                && startedAt != null
                && startedAt.equals(connection.getConnectStartedAt());
    }

    private void saveLink(
            CalendarConnection connection,
            long meetingId,
            String eventId,
            String hash,
            Instant start,
            Instant startedAt,
            CalendarConnectionStoredStatus status) {
        if (status == CalendarConnectionStoredStatus.PENDING
                && startedAt != null
                && !startedAt.equals(connection.getConnectStartedAt())) {
            return;
        }
        linkRepository.save(
                CalendarEventLink.builder()
                        .calendarConnection(connection)
                        .studyMeetingId(meetingId)
                        .googleEventId(eventId)
                        .syncHash(hash)
                        .startsAt(start)
                        .build());
    }
}
