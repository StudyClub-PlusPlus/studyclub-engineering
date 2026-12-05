package com.studyclub.api.calendar;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.common.event.EventMeta;
import com.studyclub.domain.calendar.CalendarConnection;
import com.studyclub.domain.calendar.CalendarConnectionActions;
import com.studyclub.domain.calendar.CalendarConnectionRepository;
import com.studyclub.domain.calendar.CalendarConnectionStoredStatus;
import com.studyclub.domain.calendar.CalendarConnectionViewStatus;
import com.studyclub.domain.calendar.CalendarDisconnectedEvent;
import com.studyclub.domain.calendar.CalendarEventLinkRepository;
import com.studyclub.domain.calendar.CalendarTargetReader;
import java.time.Instant;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

@Service
public class CalendarConnectionService {

    private final CalendarConnectionRepository connectionRepository;
    private final CalendarEventLinkRepository linkRepository;
    private final CalendarTargetReader targetReader;
    private final StateSigner stateSigner;
    private final TokenCipher tokenCipher;
    private final GoogleCalendarOAuthClient oauthClient;
    private final CalendarConnectionMutator mutator;
    private final CalendarSyncService syncService;
    private final ApplicationEventPublisher eventPublisher;

    public CalendarConnectionService(
            CalendarConnectionRepository connectionRepository,
            CalendarEventLinkRepository linkRepository,
            CalendarTargetReader targetReader,
            StateSigner stateSigner,
            TokenCipher tokenCipher,
            GoogleCalendarOAuthClient oauthClient,
            CalendarConnectionMutator mutator,
            CalendarSyncService syncService,
            ApplicationEventPublisher eventPublisher) {
        this.connectionRepository = connectionRepository;
        this.linkRepository = linkRepository;
        this.targetReader = targetReader;
        this.stateSigner = stateSigner;
        this.tokenCipher = tokenCipher;
        this.oauthClient = oauthClient;
        this.mutator = mutator;
        this.syncService = syncService;
        this.eventPublisher = eventPublisher;
    }

    @Transactional(readOnly = true)
    public CalendarStatusResponse status(long accountId) {
        Instant now = Instant.now();
        CalendarConnection connection =
                connectionRepository.findByAccountId(accountId).orElse(null);
        CalendarTargetReader.Targets targets = targetReader.targetsForAccount(accountId, now);
        if (connection == null) {
            return emptyStatus(targets);
        }
        return toResponse(connection, targets, now);
    }

    public CalendarAuthorizationResponse authorization(long accountId) {
        if (!oauthClient.isConfigured()) {
            throw new BusinessException(ErrorCode.EXTERNAL_SERVICE_ERROR);
        }
        if (!stateSigner.isConfigured()) {
            throw new BusinessException(ErrorCode.EXTERNAL_SERVICE_ERROR);
        }
        Instant now = Instant.now();
        CalendarConnection connection = loadOrEmpty(accountId);
        connection.assertCanStartAuthorization(now);
        String state = stateSigner.sign(accountId, now);
        return new CalendarAuthorizationResponse(oauthClient.authorizationUrl(state));
    }

    @Transactional
    public CalendarConnectAcceptedResponse connect(long accountId, String code, String state) {
        if (!StringUtils.hasText(code)
                || code.length() > 2000
                || !StringUtils.hasText(state)
                || state.length() > 2000) {
            throw new BusinessException(ErrorCode.INVALID_INPUT);
        }
        stateSigner.verifyAccountId(state, accountId, Instant.now());
        Instant now = Instant.now();
        CalendarConnection connection = lockRow(accountId, now);

        GoogleCalendarOAuthClient.TokenExchange tokens;
        try {
            tokens = oauthClient.exchangeCode(code);
        } catch (BusinessException e) {
            if (e.errorCode() == ErrorCode.CALENDAR_AUTHORIZATION_INVALID) {
                throw e;
            }
            throw new BusinessException(ErrorCode.EXTERNAL_SERVICE_ERROR);
        }
        if (!GoogleCalendarOAuthClient.hasCalendarScope(tokens.scope())) {
            throw new BusinessException(ErrorCode.CALENDAR_SCOPE_MISSING);
        }
        GoogleCalendarOAuthClient.GoogleUser user = oauthClient.userInfo(tokens.accessToken());
        if (!tokenCipher.isConfigured()) {
            throw new BusinessException(
                    ErrorCode.EXTERNAL_SERVICE_ERROR, "캘린더 토큰 암호화 키가 설정되지 않았습니다.");
        }
        boolean switched =
                connection.getGoogleSubject() != null
                        && !connection.getGoogleSubject().equals(user.subject());
        boolean attemptReconnect = connection.reconnectedWith(user.subject());
        if (switched) {
            linkRepository.deleteByCalendarConnectionId(connection.getId());
            connection.clearCalendarId();
        }
        byte[] enc = tokenCipher.encrypt(tokens.refreshToken());
        Instant startedAt = now;
        connection.applyPendingConnect(
                user.subject(),
                user.email(),
                enc,
                tokenCipher.defaultKeyId(),
                startedAt,
                attemptReconnect,
                switched);
        connectionRepository.save(connection);
        long connectionId = connection.getId();
        runReconcileAfterCommit(connectionId);
        return new CalendarConnectAcceptedResponse("PENDING", attemptReconnect);
    }

    @Transactional
    public CalendarDisconnectResponse disconnect(long accountId) {
        Instant now = Instant.now();
        CalendarConnection connection =
                connectionRepository.findByAccountId(accountId).orElse(null);
        if (connection == null) {
            return new CalendarDisconnectResponse(
                    CalendarConnectionViewStatus.NOT_CONNECTED.name());
        }
        CalendarConnectionViewStatus view = connection.statusView(now);
        if (view == CalendarConnectionViewStatus.PENDING
                || view == CalendarConnectionViewStatus.DISCONNECTING) {
            throw new BusinessException(ErrorCode.CALENDAR_OPERATION_IN_PROGRESS);
        }
        if (view == CalendarConnectionViewStatus.NOT_CONNECTED
                || view == CalendarConnectionViewStatus.REVOKED
                || view == CalendarConnectionViewStatus.FAILED) {
            return new CalendarDisconnectResponse(view.name());
        }
        CalendarConnectionStoredStatus expected = connection.getStatus();
        if (view == CalendarConnectionViewStatus.CONNECTED) {
            expected = CalendarConnectionStoredStatus.CONNECTED;
        } else if (view == CalendarConnectionViewStatus.DISCONNECT_UNCONFIRMED) {
            expected = CalendarConnectionStoredStatus.DISCONNECT_UNCONFIRMED;
        }
        String refreshPlain = tokenCipher.decrypt(connection.getRefreshTokenEnc());
        int marked = mutator.markDisconnecting(connection.getId(), expected);
        if (marked == 0) {
            throw new BusinessException(ErrorCode.CALENDAR_OPERATION_IN_PROGRESS);
        }
        boolean revoked =
                StringUtils.hasText(refreshPlain) && oauthClient.revokeWithinTimeout(refreshPlain);
        if (revoked && mutator.finishDisconnected(connection.getId()) == 1) {
            eventPublisher.publishEvent(
                    new CalendarDisconnectedEvent(
                            EventMeta.now(accountId), accountId, connection.getId()));
            return new CalendarDisconnectResponse(
                    CalendarConnectionViewStatus.NOT_CONNECTED.name());
        }
        mutator.markDisconnectUnconfirmed(connection.getId());
        throw new BusinessException(ErrorCode.CALENDAR_DISCONNECT_UNCONFIRMED);
    }

    @Async
    public void runReconcileAfterCommit(long connectionId) {
        syncService.reconcileAsync(connectionId);
    }

    private CalendarConnection lockRow(long accountId, Instant now) {
        CalendarConnection connection =
                connectionRepository
                        .findByAccountIdForUpdate(accountId)
                        .orElseGet(
                                () -> {
                                    try {
                                        return connectionRepository.save(
                                                CalendarConnection.builder()
                                                        .accountId(accountId)
                                                        .status(
                                                                CalendarConnectionStoredStatus
                                                                        .DISCONNECTED)
                                                        .connectCount(0)
                                                        .attemptReconnect(false)
                                                        .build());
                                    } catch (DataIntegrityViolationException e) {
                                        return connectionRepository
                                                .findByAccountIdForUpdate(accountId)
                                                .orElseThrow();
                                    }
                                });
        if (!connection.canAcceptConnect(now)) {
            throw new BusinessException(ErrorCode.CALENDAR_OPERATION_IN_PROGRESS);
        }
        return connection;
    }

    private CalendarConnection loadOrEmpty(long accountId) {
        return connectionRepository
                .findByAccountId(accountId)
                .orElseGet(
                        () ->
                                CalendarConnection.builder()
                                        .accountId(accountId)
                                        .status(CalendarConnectionStoredStatus.DISCONNECTED)
                                        .connectCount(0)
                                        .attemptReconnect(false)
                                        .build());
    }

    private CalendarStatusResponse emptyStatus(CalendarTargetReader.Targets targets) {
        return new CalendarStatusResponse(
                CalendarConnectionViewStatus.NOT_CONNECTED.name(),
                false,
                false,
                null,
                targets.studies().size(),
                targets.meetings().size(),
                targets.studies().stream()
                        .map(s -> new CalendarStudyResponse(s.studyId(), s.title()))
                        .toList(),
                new CalendarActionsResponse(true, false, false));
    }

    private CalendarStatusResponse toResponse(
            CalendarConnection connection, CalendarTargetReader.Targets targets, Instant now) {
        CalendarConnectionViewStatus view = connection.statusView(now);
        CalendarConnectionActions actions = connection.actions(now);
        String email =
                view == CalendarConnectionViewStatus.CONNECTED ? connection.getGoogleEmail() : null;
        return new CalendarStatusResponse(
                view.name(),
                connection.previouslyConnected(),
                connection.isAttemptReconnect(),
                email,
                targets.studies().size(),
                targets.meetings().size(),
                targets.studies().stream()
                        .map(s -> new CalendarStudyResponse(s.studyId(), s.title()))
                        .toList(),
                new CalendarActionsResponse(
                        actions.connect(), actions.retry(), actions.disconnect()));
    }

    public record CalendarStatusResponse(
            String status,
            boolean previouslyConnected,
            boolean reconnected,
            String googleEmail,
            int studyCount,
            int meetingCount,
            java.util.List<CalendarStudyResponse> studies,
            CalendarActionsResponse actions) {}

    public record CalendarStudyResponse(long studyId, String title) {}

    public record CalendarActionsResponse(boolean connect, boolean retry, boolean disconnect) {}

    public record CalendarAuthorizationResponse(String authorizationUrl) {}

    public record CalendarConnectAcceptedResponse(String status, boolean reconnected) {}

    public record CalendarDisconnectResponse(String status) {}
}
