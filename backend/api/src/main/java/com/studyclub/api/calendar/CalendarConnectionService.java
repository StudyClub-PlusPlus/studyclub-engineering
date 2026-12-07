package com.studyclub.api.calendar;

import com.studyclub.api.calendar.CalendarConnectionMutator.ConnectBase;
import com.studyclub.api.calendar.CalendarConnectionMutator.ConnectGrant;
import com.studyclub.api.calendar.CalendarConnectionResponses.CalendarActionsResponse;
import com.studyclub.api.calendar.CalendarConnectionResponses.CalendarAuthorizationResponse;
import com.studyclub.api.calendar.CalendarConnectionResponses.CalendarConnectAcceptedResponse;
import com.studyclub.api.calendar.CalendarConnectionResponses.CalendarDisconnectResponse;
import com.studyclub.api.calendar.CalendarConnectionResponses.CalendarStatusResponse;
import com.studyclub.api.calendar.CalendarConnectionResponses.CalendarStudyResponse;
import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.common.event.EventMeta;
import com.studyclub.domain.calendar.CalendarConnection;
import com.studyclub.domain.calendar.CalendarConnectionActions;
import com.studyclub.domain.calendar.CalendarConnectionRepository;
import com.studyclub.domain.calendar.CalendarConnectionStoredStatus;
import com.studyclub.domain.calendar.CalendarConnectionViewStatus;
import com.studyclub.domain.calendar.CalendarDisconnectedEvent;
import com.studyclub.domain.calendar.CalendarTargetReader;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

/**
 * 연동 · 해제의 순서를 잡는다. 트랜잭션을 걸지 않는다 — Google 호출은 트랜잭션 밖에서 하고, 상태 저장은 {@link CalendarConnectionMutator}
 * 의 짧은 트랜잭션으로 커밋한 뒤 다음 단계로 간다 (specs/calendar 결정 17 · 23).
 */
@Service
public class CalendarConnectionService {

    private static final int MAX_PARAM_LENGTH = 2000;

    private final CalendarConnectionRepository connectionRepository;
    private final CalendarTargetReader targetReader;
    private final StateSigner stateSigner;
    private final TokenCipher tokenCipher;
    private final GoogleCalendarOAuthClient oauthClient;
    private final CalendarConnectionMutator mutator;
    private final CalendarSyncService syncService;
    private final ApplicationEventPublisher eventPublisher;

    public CalendarConnectionService(
            CalendarConnectionRepository connectionRepository,
            CalendarTargetReader targetReader,
            StateSigner stateSigner,
            TokenCipher tokenCipher,
            GoogleCalendarOAuthClient oauthClient,
            CalendarConnectionMutator mutator,
            CalendarSyncService syncService,
            ApplicationEventPublisher eventPublisher) {
        this.connectionRepository = connectionRepository;
        this.targetReader = targetReader;
        this.stateSigner = stateSigner;
        this.tokenCipher = tokenCipher;
        this.oauthClient = oauthClient;
        this.mutator = mutator;
        this.syncService = syncService;
        this.eventPublisher = eventPublisher;
    }

    public CalendarStatusResponse status(long accountId) {
        Instant now = Instant.now();
        CalendarConnection connection =
                connectionRepository.findByAccountId(accountId).orElse(null);
        CalendarTargetReader.Targets targets = targetReader.targetsForAccount(accountId, now);
        if (connection == null) {
            return toResponse(
                    CalendarConnectionViewStatus.NOT_CONNECTED,
                    false,
                    false,
                    null,
                    targets,
                    new CalendarConnectionActions(true, false, false));
        }
        CalendarConnectionViewStatus view = connection.statusView(now);
        return toResponse(
                view,
                connection.previouslyConnected(),
                connection.isAttemptReconnect(),
                view == CalendarConnectionViewStatus.CONNECTED ? connection.getGoogleEmail() : null,
                targets,
                connection.actions(now));
    }

    public CalendarAuthorizationResponse authorization(long accountId) {
        requireConfigured();
        Instant now = Instant.now();
        connectionRepository
                .findByAccountId(accountId)
                .ifPresent(c -> c.assertCanStartConnect(now));
        String state = stateSigner.sign(accountId, now);
        return new CalendarAuthorizationResponse(oauthClient.authorizationUrl(state));
    }

    /**
     * 처리 순서 1~4 (specs/calendar §연동하기): 상태를 읽고, Google 호출(코드 교환 · 스코프 · 계정 확인)은 DB 에 쓰지 않고 끝낸 뒤, 읽은
     * 상태 조건부로 한 번에 저장한다. 커밋된 뒤에 대조 작업을 다른 스레드로 넘기고 202 로 답한다.
     */
    public CalendarConnectAcceptedResponse connect(long accountId, String code, String state) {
        if (!StringUtils.hasText(code)
                || code.length() > MAX_PARAM_LENGTH
                || !StringUtils.hasText(state)
                || state.length() > MAX_PARAM_LENGTH) {
            throw new BusinessException(ErrorCode.INVALID_INPUT);
        }
        stateSigner.verifyAccountId(state, accountId, Instant.now());
        requireConfigured();

        CalendarConnection current = connectionRepository.findByAccountId(accountId).orElse(null);
        if (current != null) {
            current.assertCanStartConnect(Instant.now());
        }
        ConnectBase base = ConnectBase.of(accountId, current);

        GoogleCalendarOAuthClient.TokenExchange tokens = oauthClient.exchangeCode(code);
        if (!GoogleCalendarOAuthClient.hasCalendarScope(tokens.scope())) {
            throw new BusinessException(ErrorCode.CALENDAR_SCOPE_MISSING);
        }
        GoogleCalendarOAuthClient.GoogleUser user = oauthClient.userInfo(tokens.accessToken());
        ConnectGrant grant =
                new ConnectGrant(
                        user.subject(),
                        user.email(),
                        tokenCipher.encrypt(tokens.refreshToken()),
                        tokenCipher.defaultKeyId());

        // 작업은 이 값을 DB 에서 다시 읽어 조건에 쓴다 — DATETIME(6) 이 버리는 자리를 미리 버려 둔다
        Instant startedAt = Instant.now().truncatedTo(ChronoUnit.MICROS);
        long connectionId;
        try {
            connectionId = mutator.startConnect(base, grant, startedAt);
        } catch (DataIntegrityViolationException e) {
            throw new BusinessException(ErrorCode.CALENDAR_OPERATION_IN_PROGRESS);
        }
        syncService.reconcileInBackground(connectionId);
        return new CalendarConnectAcceptedResponse(
                CalendarConnectionViewStatus.PENDING.name(), base.reconnects(user.subject()));
    }

    /**
     * 처리 1~5 (specs/calendar §연동 해제). {@code DISCONNECTING} 표시 · 결과 저장을 각각 커밋하므로, 503 을 돌려준 뒤에도
     * {@code DISCONNECT_UNCONFIRMED} 가 남는다.
     */
    public CalendarDisconnectResponse disconnect(long accountId) {
        // DISCONNECTING_SINCE 가 이 해제 시도의 식별자라 DB 정밀도(마이크로초)에 맞춘다
        Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        CalendarConnection connection =
                connectionRepository.findByAccountId(accountId).orElse(null);
        if (connection == null) {
            return new CalendarDisconnectResponse(
                    CalendarConnectionViewStatus.NOT_CONNECTED.name());
        }
        CalendarConnectionViewStatus view = connection.statusView(now);
        switch (view) {
            case PENDING, DISCONNECTING ->
                    throw new BusinessException(ErrorCode.CALENDAR_OPERATION_IN_PROGRESS);
            case NOT_CONNECTED, REVOKED, FAILED -> {
                return new CalendarDisconnectResponse(view.name());
            }
            case CONNECTED, DISCONNECT_UNCONFIRMED -> {
                // 아래에서 해제한다
            }
        }

        CalendarConnectionStoredStatus expected = connection.getStatus();
        if (expected == CalendarConnectionStoredStatus.DISCONNECTING) {
            // 중단된 해제: DB 에서도 미확인으로 확정한 뒤 다시 시도 흐름을 탄다
            mutator.expireStaleDisconnecting(
                    connection.getId(), connection.getDisconnectingSince(), now);
            expected = CalendarConnectionStoredStatus.DISCONNECT_UNCONFIRMED;
        }
        String refreshToken = readToken(connection);
        if (mutator.markDisconnecting(connection.getId(), expected, now) == 0) {
            throw new BusinessException(ErrorCode.CALENDAR_OPERATION_IN_PROGRESS);
        }

        boolean revoked =
                StringUtils.hasText(refreshToken) && oauthClient.revokeWithinTimeout(refreshToken);
        if (!revoked) {
            mutator.markDisconnectUnconfirmed(connection.getId(), now);
            throw new BusinessException(ErrorCode.CALENDAR_DISCONNECT_UNCONFIRMED);
        }
        if (mutator.finishDisconnected(connection.getId(), now, Instant.now()) == 0) {
            throw new BusinessException(ErrorCode.CALENDAR_OPERATION_IN_PROGRESS);
        }
        eventPublisher.publishEvent(
                new CalendarDisconnectedEvent(
                        EventMeta.now(accountId), accountId, connection.getId()));
        return new CalendarDisconnectResponse(CalendarConnectionViewStatus.NOT_CONNECTED.name());
    }

    /** 키를 잃었거나 손상된 토큰은 폐기할 수 없어 결과 미확인으로 남는다. */
    private String readToken(CalendarConnection connection) {
        try {
            return tokenCipher.decrypt(connection.getRefreshTokenEnc());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private void requireConfigured() {
        if (!oauthClient.isConfigured()
                || !stateSigner.isConfigured()
                || !tokenCipher.isConfigured()) {
            throw new BusinessException(ErrorCode.EXTERNAL_SERVICE_ERROR);
        }
    }

    private static CalendarStatusResponse toResponse(
            CalendarConnectionViewStatus view,
            boolean previouslyConnected,
            boolean reconnected,
            String googleEmail,
            CalendarTargetReader.Targets targets,
            CalendarConnectionActions actions) {
        List<CalendarStudyResponse> studies =
                targets.studies().stream()
                        .map(s -> new CalendarStudyResponse(s.studyId(), s.title()))
                        .toList();
        return new CalendarStatusResponse(
                view.name(),
                previouslyConnected,
                reconnected,
                googleEmail,
                targets.studies().size(),
                targets.meetings().size(),
                studies,
                new CalendarActionsResponse(
                        actions.connect(), actions.retry(), actions.disconnect()));
    }
}
