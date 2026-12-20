package com.studyclub.api.calendar;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.studyclub.api.auth.JwtService;
import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.calendar.CalendarConnectedEvent;
import com.studyclub.domain.calendar.CalendarConnection;
import com.studyclub.domain.calendar.CalendarConnectionRepository;
import com.studyclub.domain.calendar.CalendarConnectionStoredStatus;
import com.studyclub.domain.calendar.CalendarEventLink;
import com.studyclub.domain.calendar.CalendarEventLinkRepository;
import com.studyclub.domain.calendar.CalendarGateway;
import com.studyclub.domain.calendar.CalendarGateway.CalendarPresence;
import com.studyclub.domain.calendar.CalendarGateway.EventPayload;
import com.studyclub.domain.calendar.CalendarGatewayException;
import com.studyclub.domain.calendar.CalendarGatewayException.Kind;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyCategory;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyKind;
import com.studyclub.domain.study.StudyMeeting;
import com.studyclub.domain.study.StudyMeetingRepository;
import com.studyclub.domain.study.StudyProgram;
import com.studyclub.domain.study.StudyProgramRepository;
import com.studyclub.domain.study.StudyRepository;
import com.studyclub.domain.study.StudyStatus;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.BooleanSupplier;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;

/**
 * 구글 캘린더 연동 — Google 경계(OAuth HTTP 어댑터 · {@link CalendarGateway})만 대역이고 대조 · 조건부 저장은 실제 빈이다. 테스트
 * 메서드에 트랜잭션을 걸지 않는다: 서비스가 짧은 트랜잭션으로 나눠 커밋하는 것을 그대로 본다.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
@TestPropertySource(
        properties = {
            "google.calendar.state-secret=local-test-state-secret-min-32-chars",
            "google.calendar.token-keys=v1:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
            "calendar.reconcile.enabled=false"
        })
@RecordApplicationEvents
class CalendarConnectionIntegrationTest {

    private static final String PATH = "/api/me/calendar-connection";
    private static final String FULL_SCOPE =
            "openid email " + GoogleCalendarOAuthClient.CALENDAR_SCOPE;

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwt;
    @Autowired JdbcTemplate jdbc;
    @Autowired AccountRepository accountRepository;
    @Autowired CalendarConnectionRepository connectionRepository;
    @Autowired CalendarEventLinkRepository linkRepository;
    @Autowired StudyProgramRepository programRepository;
    @Autowired StudyRepository studyRepository;
    @Autowired StudyGroupRepository groupRepository;
    @Autowired StudyMeetingRepository meetingRepository;
    @Autowired StudyParticipantRepository participantRepository;
    @Autowired StateSigner stateSigner;
    @Autowired TokenCipher tokenCipher;
    @Autowired CalendarSyncService syncService;
    @MockitoBean GoogleCalendarOAuthClient oauthClient;
    @MockitoBean CalendarGateway gateway;
    // 실제 저장을 하되, DB 일시 오류를 흉내 낼 때만 끼어든다
    @MockitoSpyBean CalendarConnectionMutator mutator;
    @Autowired ApplicationEvents events;

    private Account account;
    private StudyMeeting meetingA;
    private StudyMeeting meetingB;

    @BeforeEach
    void setUp() {
        rest.getRestTemplate().setRequestFactory(new JdkClientHttpRequestFactory());
        when(oauthClient.isConfigured()).thenReturn(true);
        when(oauthClient.refreshAccessToken(anyString())).thenReturn("access");
        when(gateway.insertCalendar(anyString(), anyString())).thenReturn("cal-new");
        when(gateway.insertEvent(anyString(), anyString(), any(EventPayload.class)))
                .thenAnswer(invocation -> invocation.getArgument(2, EventPayload.class).id());

        account = onboardedAccount();
        StudyProgram program =
                programRepository.save(
                        StudyProgram.builder().title("캘린더").studyKind(StudyKind.STUDY).build());
        Study study =
                studyRepository.save(
                        Study.builder()
                                .programId(program.getId())
                                .title("DDIA")
                                .oneLineSummary("요약")
                                .category(StudyCategory.ALGORITHM)
                                .description("설명")
                                .status(StudyStatus.OPEN)
                                .startAt(Instant.now().minus(Duration.ofDays(1)))
                                .build());
        StudyGroup group = groupRepository.save(StudyGroup.create(study.getId(), "수요반"));
        meetingA =
                meetingRepository.save(
                        StudyMeeting.schedule(
                                group.getId(), Instant.now().plus(Duration.ofDays(3)), null));
        meetingB =
                meetingRepository.save(
                        StudyMeeting.schedule(
                                group.getId(), Instant.now().plus(Duration.ofDays(10)), null));
        participantRepository.save(
                StudyParticipant.builder()
                        .accountId(account.getId())
                        .studyGroupId(group.getId())
                        .studyId(study.getId())
                        .status(ParticipantStatus.ACTIVE)
                        .participantRole(ParticipantRole.MEMBER)
                        .joinedAt(Instant.now())
                        .build());
    }

    // ── 연동하기 ─────────────────────────────────────────────────────────────

    @Test
    @DisplayName(
            "성공 - 접수는 일정 등록을 기다리지 않고 202 PENDING 으로 답하고, 커밋된 연동을 읽은 작업이 캘린더 ID 저장 · 일정 등록 뒤 CONNECTED 로 올린다")
    void connectAcceptsThenCompletesInBackground() throws Exception {
        givenGoogleAccount("sub-1");
        CountDownLatch googleSlow = new CountDownLatch(1);
        doAnswer(
                        invocation -> {
                            googleSlow.await(10, TimeUnit.SECONDS);
                            return "cal-1";
                        })
                .when(gateway)
                .insertCalendar(anyString(), anyString());

        ResponseEntity<Map> res = connect(account, "good-code");

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
        assertThat(res.getBody()).containsEntry("status", "PENDING");
        assertThat(stored().getStatus()).isEqualTo(CalendarConnectionStoredStatus.PENDING);

        googleSlow.countDown();
        await(() -> stored().getStatus() == CalendarConnectionStoredStatus.CONNECTED);

        CalendarConnection connection = stored();
        assertThat(connection.getCalendarId()).isEqualTo("cal-1");
        assertThat(connection.getConnectCount()).isEqualTo(1);
        assertThat(connection.getCalendarCreatingSince()).isNull();
        assertThat(links(connection))
                .extracting(CalendarEventLink::getStudyMeetingId)
                .containsExactlyInAnyOrder(meetingA.getId(), meetingB.getId());
        verify(gateway)
                .insertEvent(
                        eq("access"),
                        eq("cal-1"),
                        argThat(p -> p.id().equals(CalendarGoogleIds.eventId(meetingA.getId()))));
        verify(gateway, never()).getCalendar(anyString(), anyString());
    }

    @Test
    @DisplayName("실패 - 이미 CONNECTED 면 409 CALENDAR_ALREADY_CONNECTED 이고 인가 코드를 교환하지 않는다")
    void connectWhenConnected() {
        seed(CalendarConnectionStoredStatus.CONNECTED, "cal-1");

        ResponseEntity<Map> res = connect(account, "good-code");

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(res.getBody()).containsEntry("errorCode", "CALENDAR_ALREADY_CONNECTED");
        verify(oauthClient, never()).exchangeCode(anyString());
    }

    @Test
    @DisplayName("실패 - 코드 교환이 Google 장애면 503 이고 DB 는 그대로다 (결정 23: 계정 확인 전에는 아무것도 쓰지 않는다)")
    void exchangeFailureWritesNothing() {
        CalendarConnection before = seed(CalendarConnectionStoredStatus.REVOKED, "cal-old");
        when(oauthClient.exchangeCode(anyString()))
                .thenThrow(new BusinessException(ErrorCode.EXTERNAL_SERVICE_ERROR));

        ResponseEntity<Map> res = connect(account, "good-code");

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        CalendarConnection after = stored();
        assertThat(after.getStatus()).isEqualTo(CalendarConnectionStoredStatus.REVOKED);
        assertThat(after.getCalendarId()).isEqualTo("cal-old");
        assertThat(after.getConnectStartedAt()).isEqualTo(before.getConnectStartedAt());
    }

    @Test
    @DisplayName(
            "실패 - 처음 연동을 두 요청이 동시에 접수하면 행을 먼저 만든 쪽만 202, 진 쪽은 유일 제약 충돌을 409 CALENDAR_OPERATION_IN_PROGRESS 로 받는다")
    void concurrentFirstConnect() throws Exception {
        givenGoogleAccount("sub-1");
        CyclicBarrier bothExchanged = new CyclicBarrier(2);
        when(oauthClient.exchangeCode(anyString()))
                .thenAnswer(
                        invocation -> {
                            bothExchanged.await(10, TimeUnit.SECONDS);
                            return new GoogleCalendarOAuthClient.TokenExchange(
                                    "refresh", "access", FULL_SCOPE);
                        });

        CompletableFuture<ResponseEntity<Map>> first =
                CompletableFuture.supplyAsync(() -> connect(account, "code-1"));
        CompletableFuture<ResponseEntity<Map>> second =
                CompletableFuture.supplyAsync(() -> connect(account, "code-2"));

        List<HttpStatus> statuses =
                List.of(
                        HttpStatus.valueOf(first.get(20, TimeUnit.SECONDS).getStatusCode().value()),
                        HttpStatus.valueOf(
                                second.get(20, TimeUnit.SECONDS).getStatusCode().value()));
        assertThat(statuses).containsExactlyInAnyOrder(HttpStatus.ACCEPTED, HttpStatus.CONFLICT);
        assertThat(connectionRepository.findByAccountId(account.getId())).isPresent();
    }

    @Test
    @DisplayName("성공 - 다른 Google 계정으로 다시 연동하면 옛 캘린더 ID · 대응 기록을 비우고 새 캘린더를 만든다 (결정 10)")
    void switchingGoogleAccountStartsOver() {
        CalendarConnection old = seed(CalendarConnectionStoredStatus.FAILED, "cal-old");
        syncLinkFor(old, meetingA);
        givenGoogleAccount("sub-other");

        ResponseEntity<Map> res = connect(account, "good-code");

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
        assertThat(res.getBody()).containsEntry("reconnected", false);
        await(() -> stored().getStatus() == CalendarConnectionStoredStatus.CONNECTED);
        assertThat(stored().getCalendarId()).isEqualTo("cal-new");
        assertThat(stored().getGoogleSubject()).isEqualTo("sub-other");
        verify(gateway, never()).getCalendar(anyString(), eq("cal-old"));
        verify(gateway, times(2)).insertEvent(anyString(), eq("cal-new"), any());
    }

    // ── 대조 ─────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("성공 - CONNECTED 대조는 calendars.get 을 부르지 않는다 (결정 21: 주기 존재 확인 없음)")
    void connectedReconcileSkipsCalendarCheck() {
        CalendarConnection connection = seed(CalendarConnectionStoredStatus.CONNECTED, "cal-1");

        syncService.reconcile(connection.getId());

        verify(gateway, never()).getCalendar(anyString(), anyString());
        assertThat(links(connection)).hasSize(2);
        assertThat(stored().getLastSyncedAt()).isNotNull();
    }

    @Test
    @DisplayName("성공 - A 의 수정이 429 로 멈춰도 B 의 Google 일정과 대응 기록은 지우지 않는다 — 목표 집합을 호출 전에 다 계산한다")
    void retryableFailureKeepsOtherMeetings() {
        CalendarConnection connection = seed(CalendarConnectionStoredStatus.CONNECTED, "cal-1");
        syncService.reconcile(connection.getId());
        reschedule(meetingA, Duration.ofDays(4));
        doThrow(new CalendarGatewayException(Kind.RETRYABLE, "events.patch: HTTP 429"))
                .when(gateway)
                .patchEvent(anyString(), anyString(), any());

        syncService.reconcile(connection.getId());

        assertThat(links(connection))
                .extracting(CalendarEventLink::getStudyMeetingId)
                .containsExactlyInAnyOrder(meetingA.getId(), meetingB.getId());
        verify(gateway, never()).deleteEvent(anyString(), anyString(), anyString());
        assertThat(stored().getStatus()).isEqualTo(CalendarConnectionStoredStatus.CONNECTED);
        assertThat(stored().getLastErrorCode()).isEqualTo("GOOGLE_RETRYABLE");
    }

    @Test
    @DisplayName("성공 - 일정 patch 가 404 이고 캘린더는 있으면 그 일정만 다시 만든다 (결정 21)")
    void missingEventIsRecreated() {
        CalendarConnection connection = seed(CalendarConnectionStoredStatus.CONNECTED, "cal-1");
        syncService.reconcile(connection.getId());
        reschedule(meetingA, Duration.ofDays(4));
        doThrow(new CalendarGatewayException(Kind.NOT_FOUND, "events.patch: HTTP 404"))
                .when(gateway)
                .patchEvent(anyString(), anyString(), any());
        when(gateway.getCalendar("access", "cal-1")).thenReturn(CalendarPresence.EXISTS);

        syncService.reconcile(connection.getId());

        verify(gateway, times(2))
                .insertEvent(
                        eq("access"),
                        eq("cal-1"),
                        argThat(p -> p.id().equals(CalendarGoogleIds.eventId(meetingA.getId()))));
        verify(gateway, never()).insertCalendar(anyString(), anyString());
        CalendarEventLink linkA =
                links(connection).stream()
                        .filter(l -> l.getStudyMeetingId().equals(meetingA.getId()))
                        .findFirst()
                        .orElseThrow();
        assertThat(linkA.getStartsAt())
                .isEqualTo(
                        meetingRepository
                                .findById(meetingA.getId())
                                .orElseThrow()
                                .getScheduledAt());
    }

    @Test
    @DisplayName("성공 - 일정 patch 가 404 이고 캘린더도 없으면 캘린더를 다시 만들고 대응 기록을 비운 뒤 처음부터 등록한다 (결정 21)")
    void missingCalendarIsRecreated() {
        CalendarConnection connection = seed(CalendarConnectionStoredStatus.CONNECTED, "cal-1");
        syncService.reconcile(connection.getId());
        reschedule(meetingA, Duration.ofDays(4));
        doThrow(new CalendarGatewayException(Kind.NOT_FOUND, "events.patch: HTTP 404"))
                .when(gateway)
                .patchEvent(anyString(), anyString(), any());
        when(gateway.getCalendar("access", "cal-1")).thenReturn(CalendarPresence.MISSING);
        when(gateway.insertCalendar(anyString(), anyString())).thenReturn("cal-2");

        syncService.reconcile(connection.getId());

        assertThat(stored().getCalendarId()).isEqualTo("cal-2");
        verify(gateway, times(2)).insertEvent(eq("access"), eq("cal-2"), any());
        assertThat(links(connection)).hasSize(2);
        assertThat(stored().getCalendarCreatingSince()).isNull();
    }

    @Test
    @DisplayName("성공 - 토큰 갱신이 invalid_grant 면 CONNECTED 를 REVOKED 로 바꾸고 토큰을 지운다")
    void invalidGrantRevokes() {
        CalendarConnection connection = seed(CalendarConnectionStoredStatus.CONNECTED, "cal-1");
        when(oauthClient.refreshAccessToken(anyString()))
                .thenThrow(
                        new CalendarGatewayException(
                                Kind.INVALID_GRANT, "token.refresh: HTTP 400"));

        syncService.reconcile(connection.getId());

        assertThat(stored().getStatus()).isEqualTo(CalendarConnectionStoredStatus.REVOKED);
        assertThat(stored().getRefreshTokenEnc()).isNull();
    }

    @Test
    @DisplayName("성공 - 토큰 갱신의 일시 오류는 REVOKED 로 보지 않는다")
    void retryableRefreshKeepsConnected() {
        CalendarConnection connection = seed(CalendarConnectionStoredStatus.CONNECTED, "cal-1");
        when(oauthClient.refreshAccessToken(anyString()))
                .thenThrow(new CalendarGatewayException(Kind.RETRYABLE, "token.refresh: 응답 없음"));

        syncService.reconcile(connection.getId());

        assertThat(stored().getStatus()).isEqualTo(CalendarConnectionStoredStatus.CONNECTED);
        assertThat(stored().getRefreshTokenEnc()).isNotNull();
    }

    @Test
    @DisplayName("성공 - 주기 대조는 기한(2시간)을 넘긴 PENDING 을 FAILED 로 저장한다 — 바깥 트랜잭션 없이도 커밋된다")
    void schedulerFailsExpiredPending() {
        CalendarConnection connection =
                seed(
                        CalendarConnectionStoredStatus.PENDING,
                        null,
                        Instant.now().minus(Duration.ofHours(3)));

        new CalendarReconcileScheduler(connectionRepository, syncService).run();

        CalendarConnection after = connectionRepository.findById(connection.getId()).orElseThrow();
        assertThat(after.getStatus()).isEqualTo(CalendarConnectionStoredStatus.FAILED);
        assertThat(after.getLastErrorCode()).isEqualTo("TIMEOUT");
        assertThat(after.getRefreshTokenEnc()).isNull();
    }

    @Test
    @DisplayName("성공 - 일정 등록 중에 해제가 시작되면 늦은 작업은 대응 기록을 남기지 못하고 CONNECTED 로 올리지 못한다 (결정 17)")
    void staleWorkerCannotSaveLinks() {
        CalendarConnection connection =
                seed(CalendarConnectionStoredStatus.PENDING, "cal-1", Instant.now());
        when(gateway.getCalendar("access", "cal-1")).thenReturn(CalendarPresence.EXISTS);
        doAnswer(
                        invocation -> {
                            jdbc.update(
                                    "update CALENDAR_CONNECTION set STATUS = 'DISCONNECTING',"
                                            + " DISCONNECTING_SINCE = ? where ID = ?",
                                    Timestamp.from(Instant.now()),
                                    connection.getId());
                            return invocation.getArgument(2, EventPayload.class).id();
                        })
                .when(gateway)
                .insertEvent(anyString(), anyString(), any(EventPayload.class));

        syncService.reconcile(connection.getId());

        assertThat(links(connection)).isEmpty();
        assertThat(stored().getStatus()).isEqualTo(CalendarConnectionStoredStatus.DISCONNECTING);
        assertThat(stored().getConnectCount()).isZero();
    }

    // ── 리뷰 2차: 재시도 · 경합 · 복구 ──────────────────────────────────────────

    @Test
    @DisplayName(
            "성공 - 일부 회차가 429 로 실패하면 PENDING 으로 남고, 다음 대조가 남은 회차만 등록해 CONNECTED 로 올리며 calendar.connected 는 한 번만 낸다 (결정 4 · 19)")
    void partialRetryableThenCompletes() {
        CalendarConnection connection =
                seed(CalendarConnectionStoredStatus.PENDING, "cal-1", Instant.now());
        when(gateway.getCalendar("access", "cal-1")).thenReturn(CalendarPresence.EXISTS);
        String eventB = CalendarGoogleIds.eventId(meetingB.getId());
        AtomicInteger callsForB = new AtomicInteger();
        when(gateway.insertEvent(anyString(), anyString(), any(EventPayload.class)))
                .thenAnswer(
                        invocation -> {
                            EventPayload payload = invocation.getArgument(2, EventPayload.class);
                            if (payload.id().equals(eventB) && callsForB.getAndIncrement() == 0) {
                                throw new CalendarGatewayException(
                                        Kind.RETRYABLE, "events.insert: HTTP 429");
                            }
                            return payload.id();
                        });

        syncService.reconcile(connection.getId());

        assertThat(stored().getStatus()).isEqualTo(CalendarConnectionStoredStatus.PENDING);
        assertThat(stored().getLastErrorCode()).isEqualTo("GOOGLE_RETRYABLE");
        assertThat(links(connection))
                .extracting(CalendarEventLink::getStudyMeetingId)
                .containsExactly(meetingA.getId());

        syncService.reconcile(connection.getId());
        syncService.reconcile(connection.getId());

        assertThat(stored().getStatus()).isEqualTo(CalendarConnectionStoredStatus.CONNECTED);
        assertThat(stored().getConnectCount()).isEqualTo(1);
        verify(gateway, times(1))
                .insertEvent(
                        anyString(),
                        anyString(),
                        argThat(p -> p.id().equals(CalendarGoogleIds.eventId(meetingA.getId()))));
        assertThat(events.stream(CalendarConnectedEvent.class)).hasSize(1);
    }

    @Test
    @DisplayName("성공 - 같은 연동의 두 작업이 동시에 캘린더 없는 상태를 읽어도 calendars.insert 는 한 번만 부른다 (결정 24)")
    void concurrentCalendarCreateRunsOnce() throws Exception {
        CalendarConnection connection =
                seed(CalendarConnectionStoredStatus.PENDING, null, Instant.now());
        CyclicBarrier bothRead = new CyclicBarrier(2);
        when(oauthClient.refreshAccessToken(anyString()))
                .thenAnswer(
                        invocation -> {
                            bothRead.await(10, TimeUnit.SECONDS);
                            return "access";
                        });
        when(gateway.insertCalendar(anyString(), anyString()))
                .thenAnswer(
                        invocation -> {
                            Thread.sleep(300);
                            return "cal-1";
                        });

        CompletableFuture<Void> first =
                CompletableFuture.runAsync(() -> syncService.reconcile(connection.getId()));
        CompletableFuture<Void> second =
                CompletableFuture.runAsync(() -> syncService.reconcile(connection.getId()));
        CompletableFuture.allOf(first, second).get(20, TimeUnit.SECONDS);

        verify(gateway, times(1)).insertCalendar(anyString(), anyString());
        assertThat(stored().getCalendarId()).isEqualTo("cal-1");
        assertThat(stored().getStatus()).isEqualTo(CalendarConnectionStoredStatus.CONNECTED);
    }

    @Test
    @DisplayName("실패 - PENDING 에서 복구 불가 오류(비율 제한이 아닌 403 등)면 FAILED 로 끝내고 토큰 · 이메일을 지운다 (결정 19)")
    void pendingNonRetryableFails() {
        CalendarConnection connection =
                seed(CalendarConnectionStoredStatus.PENDING, "cal-1", Instant.now());
        when(gateway.getCalendar("access", "cal-1")).thenReturn(CalendarPresence.EXISTS);
        when(gateway.insertEvent(anyString(), anyString(), any(EventPayload.class)))
                .thenThrow(new CalendarGatewayException(Kind.NON_RETRYABLE, "events.insert: 403"));

        syncService.reconcile(connection.getId());

        CalendarConnection after = stored();
        assertThat(after.getStatus()).isEqualTo(CalendarConnectionStoredStatus.FAILED);
        assertThat(after.getLastErrorCode()).isEqualTo("GOOGLE_ERROR");
        assertThat(after.getRefreshTokenEnc()).isNull();
        assertThat(after.getGoogleEmail()).isNull();
        assertThat(events.stream(CalendarConnectedEvent.class)).isEmpty();
    }

    @Test
    @DisplayName("실패 - PENDING 에서 토큰 갱신이 invalid_grant 면 REVOKED 가 아니라 FAILED 로 끝내고 토큰을 지운다")
    void pendingInvalidGrantFails() {
        CalendarConnection connection =
                seed(CalendarConnectionStoredStatus.PENDING, "cal-1", Instant.now());
        when(oauthClient.refreshAccessToken(anyString()))
                .thenThrow(
                        new CalendarGatewayException(
                                Kind.INVALID_GRANT, "token.refresh: HTTP 400"));

        syncService.reconcile(connection.getId());

        assertThat(stored().getStatus()).isEqualTo(CalendarConnectionStoredStatus.FAILED);
        assertThat(stored().getLastErrorCode()).isEqualTo("INVALID_GRANT");
        assertThat(stored().getRefreshTokenEnc()).isNull();
    }

    @Test
    @DisplayName("성공 - CALENDAR_ID 저장이 한 번 실패해도 메모리의 ID 로 다시 저장해 캘린더를 더 만들지 않는다 (결정 22)")
    void calendarIdSaveRetriesFromMemory() {
        CalendarConnection connection =
                seed(CalendarConnectionStoredStatus.PENDING, null, Instant.now());
        doThrow(new DataAccessResourceFailureException("db 잠깐 끊김"))
                .doCallRealMethod()
                .when(mutator)
                .saveCalendarId(any(), anyString());

        syncService.reconcile(connection.getId());

        verify(gateway, times(1)).insertCalendar(anyString(), anyString());
        assertThat(stored().getCalendarId()).isEqualTo("cal-new");
        assertThat(stored().getStatus()).isEqualTo(CalendarConnectionStoredStatus.CONNECTED);
    }

    @Test
    @DisplayName("실패 - 대응 기록 저장이 DB 오류로 실패하면 CONNECTED 로 올리지 않고 PENDING 으로 둬 다음 대조가 다시 저장한다")
    void linkSaveFailureDoesNotComplete() {
        CalendarConnection connection =
                seed(CalendarConnectionStoredStatus.PENDING, "cal-1", Instant.now());
        when(gateway.getCalendar("access", "cal-1")).thenReturn(CalendarPresence.EXISTS);
        doThrow(new DataAccessResourceFailureException("db 잠깐 끊김"))
                .doCallRealMethod()
                .when(mutator)
                .insertLink(any(), anyLong(), anyString(), anyString(), any(), any());

        syncService.reconcile(connection.getId());

        assertThat(stored().getStatus()).isEqualTo(CalendarConnectionStoredStatus.PENDING);
        assertThat(stored().getConnectCount()).isZero();

        syncService.reconcile(connection.getId());

        assertThat(stored().getStatus()).isEqualTo(CalendarConnectionStoredStatus.CONNECTED);
        assertThat(links(connection)).hasSize(2);
    }

    @Test
    @DisplayName("성공 - 대응 저장이 유일 제약에 걸려도 같은 회차의 대응이 실제로 있으면(동시에 넣은 작업이 커밋함) 계속한다")
    void duplicateLinkFromOtherWorkerIsAccepted() {
        CalendarConnection connection =
                seed(CalendarConnectionStoredStatus.PENDING, "cal-1", Instant.now());
        when(gateway.getCalendar("access", "cal-1")).thenReturn(CalendarPresence.EXISTS);
        AtomicInteger calls = new AtomicInteger();
        doAnswer(
                        invocation -> {
                            if (calls.getAndIncrement() > 0) {
                                return invocation.callRealMethod();
                            }
                            long meetingId = invocation.getArgument(1);
                            // 다른 작업이 자기 연결로 먼저 커밋했다
                            CompletableFuture.runAsync(
                                            () ->
                                                    jdbc.update(
                                                            "insert into CALENDAR_EVENT_LINK (CALENDAR_CONNECTION_ID,"
                                                                    + " STUDY_MEETING_ID, GOOGLE_EVENT_ID, SYNC_HASH, STARTS_AT,"
                                                                    + " CREATED_AT, UPDATED_AT) values (?, ?, ?, 'h', ?, ?, ?)",
                                                            connection.getId(),
                                                            meetingId,
                                                            CalendarGoogleIds.eventId(meetingId),
                                                            Timestamp.from(Instant.now()),
                                                            Timestamp.from(Instant.now()),
                                                            Timestamp.from(Instant.now())))
                                    .get(5, TimeUnit.SECONDS);
                            throw new DataIntegrityViolationException("uk 위반");
                        })
                .when(mutator)
                .insertLink(any(), anyLong(), anyString(), anyString(), any(), any());

        syncService.reconcile(connection.getId());

        assertThat(stored().getStatus()).isEqualTo(CalendarConnectionStoredStatus.CONNECTED);
        assertThat(links(connection)).hasSize(2);
    }

    @Test
    @DisplayName("실패 - 유일 제약에 걸렸는데 같은 회차의 대응이 없으면(저장이 롤백됨) 완료로 올리지 않는다")
    void duplicateWithoutLinkDoesNotComplete() {
        CalendarConnection connection =
                seed(CalendarConnectionStoredStatus.PENDING, "cal-1", Instant.now());
        when(gateway.getCalendar("access", "cal-1")).thenReturn(CalendarPresence.EXISTS);
        doThrow(new DataIntegrityViolationException("uk 위반"))
                .doCallRealMethod()
                .when(mutator)
                .insertLink(any(), anyLong(), anyString(), anyString(), any(), any());

        syncService.reconcile(connection.getId());

        assertThat(stored().getStatus()).isEqualTo(CalendarConnectionStoredStatus.PENDING);
        assertThat(stored().getConnectCount()).isZero();
    }

    @Test
    @DisplayName(
            "성공 - CONNECTED 에서 한 회차가 복구 불가 오류를 내도 그 회차만 건너뛰고 다른 회차는 반영하며, 오류 코드만 남긴다 (§동기화 규칙 「실패」)")
    void connectedNonRetryableSkipsOnlyThatMeeting() {
        CalendarConnection connection = seed(CalendarConnectionStoredStatus.CONNECTED, "cal-1");
        String eventA = CalendarGoogleIds.eventId(meetingA.getId());
        when(gateway.insertEvent(anyString(), anyString(), any(EventPayload.class)))
                .thenAnswer(
                        invocation -> {
                            EventPayload payload = invocation.getArgument(2, EventPayload.class);
                            if (payload.id().equals(eventA)) {
                                throw new CalendarGatewayException(
                                        Kind.NON_RETRYABLE, "events.insert: HTTP 400");
                            }
                            return payload.id();
                        });

        syncService.reconcile(connection.getId());

        assertThat(links(connection))
                .extracting(CalendarEventLink::getStudyMeetingId)
                .containsExactly(meetingB.getId());
        CalendarConnection after = stored();
        assertThat(after.getStatus()).isEqualTo(CalendarConnectionStoredStatus.CONNECTED);
        assertThat(after.getLastErrorCode()).isEqualTo("GOOGLE_ERROR");
        assertThat(after.getRefreshTokenEnc()).isNotNull();
    }

    @Test
    @DisplayName("성공 - 지운 일정을 되살리지 못해 새 ID 로 만들면 그 ID 를 대응 기록에 저장하고, 회차가 빠지면 그 ID 로 지운다 (결정 6)")
    void replacementEventIdIsStoredAndUsed() {
        CalendarConnection connection = seed(CalendarConnectionStoredStatus.CONNECTED, "cal-1");
        String eventA = CalendarGoogleIds.eventId(meetingA.getId());
        String replacement = CalendarGoogleIds.replacement(eventA, 1);
        when(gateway.insertEvent(anyString(), anyString(), any(EventPayload.class)))
                .thenAnswer(
                        invocation -> {
                            String id = invocation.getArgument(2, EventPayload.class).id();
                            return id.equals(eventA) ? replacement : id;
                        });

        syncService.reconcile(connection.getId());
        jdbc.update("delete from STUDY_MEETING where ID = ?", meetingA.getId());
        syncService.reconcile(connection.getId());

        verify(gateway).deleteEvent("access", "cal-1", replacement);
        assertThat(links(connection))
                .extracting(CalendarEventLink::getStudyMeetingId)
                .containsExactly(meetingB.getId());
    }

    @Test
    @DisplayName(
            "성공 - 옛 작업의 토큰 갱신이 늦게 invalid_grant 를 받아도, 그 사이 해제 · 재연동한 새 연동은 REVOKED 가 되지 않고 새 토큰이 남는다")
    void lateInvalidGrantDoesNotRevokeNewAttempt() {
        CalendarConnection connection = seed(CalendarConnectionStoredStatus.CONNECTED, "cal-1");
        Instant reconnectedAt = Instant.now().truncatedTo(ChronoUnit.MICROS);
        when(oauthClient.refreshAccessToken(anyString()))
                .thenAnswer(
                        invocation -> {
                            // 옛 요청이 Google 에 가 있는 동안 해제 → 재연동 완료
                            jdbc.update(
                                    "update CALENDAR_CONNECTION set CONNECT_STARTED_AT = ? where ID = ?",
                                    Timestamp.from(reconnectedAt),
                                    connection.getId());
                            throw new CalendarGatewayException(
                                    Kind.INVALID_GRANT, "token.refresh: HTTP 400");
                        });

        syncService.reconcile(connection.getId());

        CalendarConnection after = stored();
        assertThat(after.getStatus()).isEqualTo(CalendarConnectionStoredStatus.CONNECTED);
        assertThat(after.getRefreshTokenEnc()).isNotNull();
        assertThat(after.getConnectStartedAt()).isEqualTo(reconnectedAt);
    }

    @Test
    @DisplayName(
            "실패 - Google 호출 사이 다른 계정이 연동했다 해제해 같은 상태로 돌아와도, 읽은 시도 식별자가 달라 409 이고 그 계정의 캘린더 · 대응 기록을 덮지 않는다")
    void staleReadAcrossAccountSwitchIsRejected() {
        CalendarConnection connection = seed(CalendarConnectionStoredStatus.DISCONNECTED, "cal-a");
        givenGoogleAccount("sub-1");
        when(oauthClient.userInfo("access"))
                .thenAnswer(
                        invocation -> {
                            jdbc.update(
                                    "update CALENDAR_CONNECTION set GOOGLE_SUBJECT = 'sub-b',"
                                            + " CALENDAR_ID = 'cal-b', CONNECT_STARTED_AT = ?"
                                            + " where ID = ?",
                                    Timestamp.from(Instant.now().truncatedTo(ChronoUnit.MICROS)),
                                    connection.getId());
                            syncLinkFor(connection, meetingA);
                            return new GoogleCalendarOAuthClient.GoogleUser(
                                    "sub-1", "me@example.com");
                        });

        ResponseEntity<Map> res = connect(account, "good-code");

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(res.getBody()).containsEntry("errorCode", "CALENDAR_OPERATION_IN_PROGRESS");
        CalendarConnection after = stored();
        assertThat(after.getGoogleSubject()).isEqualTo("sub-b");
        assertThat(after.getCalendarId()).isEqualTo("cal-b");
        assertThat(links(connection)).hasSize(1);
    }

    @Test
    @DisplayName("성공 - 캘린더 생성 선점 직후 해제하고 2분 안에 다시 연동해도 새 시도가 바로 캘린더를 만든다 (선점 시각을 비운다)")
    void reconnectClearsCalendarCreateLease() {
        CalendarConnection connection = seed(CalendarConnectionStoredStatus.CONNECTED, null);
        jdbc.update(
                "update CALENDAR_CONNECTION set CALENDAR_CREATING_SINCE = ? where ID = ?",
                Timestamp.from(Instant.now()),
                connection.getId());
        when(oauthClient.revokeWithinTimeout("refresh-token")).thenReturn(true);
        assertThat(disconnect(account).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(stored().getCalendarCreatingSince()).isNull();

        jdbc.update(
                "update CALENDAR_CONNECTION set CALENDAR_CREATING_SINCE = ? where ID = ?",
                Timestamp.from(Instant.now()),
                connection.getId());
        givenGoogleAccount("sub-1");
        assertThat(connect(account, "good-code").getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);

        await(() -> stored().getStatus() == CalendarConnectionStoredStatus.CONNECTED);
        assertThat(stored().getCalendarId()).isEqualTo("cal-new");
    }

    @Test
    @DisplayName(
            "성공 - 상태를 바꾸는 조건부 갱신마다 UPDATED_AT 도 갱신한다 (JPQL 일괄 갱신에는 @LastModifiedDate 가 돌지 않는다)")
    void bulkUpdatesTouchUpdatedAt() {
        CalendarConnection connection = seed(CalendarConnectionStoredStatus.CONNECTED, "cal-1");
        syncService.reconcile(connection.getId());
        Timestamp old = Timestamp.from(Instant.parse("2020-01-01T00:00:00Z"));
        jdbc.update(
                "update CALENDAR_CONNECTION set UPDATED_AT = ? where ID = ?",
                old,
                connection.getId());
        jdbc.update(
                "update CALENDAR_EVENT_LINK set UPDATED_AT = ? where CALENDAR_CONNECTION_ID = ?",
                old,
                connection.getId());
        reschedule(meetingA, Duration.ofDays(4));

        syncService.reconcile(connection.getId());

        assertThat(stored().getUpdatedAt()).isAfter(old.toInstant());
        CalendarEventLink linkA =
                links(connection).stream()
                        .filter(l -> l.getStudyMeetingId().equals(meetingA.getId()))
                        .findFirst()
                        .orElseThrow();
        assertThat(linkA.getUpdatedAt()).isAfter(old.toInstant());
    }

    // ── 연동 해제 ─────────────────────────────────────────────────────────────

    @Test
    @DisplayName(
            "실패 - 폐기 결과를 모르면 503 CALENDAR_DISCONNECT_UNCONFIRMED 이고, 응답 뒤 DB 에도 DISCONNECT_UNCONFIRMED 가 남는다 (CONNECTED 로 롤백되지 않음)")
    void disconnectUnconfirmedIsCommitted() {
        seed(CalendarConnectionStoredStatus.CONNECTED, "cal-1");
        when(oauthClient.revokeWithinTimeout("refresh-token")).thenReturn(false);

        ResponseEntity<Map> res = disconnect(account);

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(res.getBody()).containsEntry("errorCode", "CALENDAR_DISCONNECT_UNCONFIRMED");
        CalendarConnection after = stored();
        assertThat(after.getStatus())
                .isEqualTo(CalendarConnectionStoredStatus.DISCONNECT_UNCONFIRMED);
        assertThat(after.getRefreshTokenEnc()).isNotNull();
    }

    @Test
    @DisplayName("성공 - 2분 넘게 남은 DISCONNECTING 은 상태 조회 없이 바로 다시 시도해도 해제가 다시 시작돼 끝난다")
    void staleDisconnectingCanBeRetried() {
        CalendarConnection connection = seed(CalendarConnectionStoredStatus.CONNECTED, "cal-1");
        jdbc.update(
                "update CALENDAR_CONNECTION set STATUS = 'DISCONNECTING', DISCONNECTING_SINCE = ?"
                        + " where ID = ?",
                Timestamp.from(Instant.now().minus(Duration.ofMinutes(5))),
                connection.getId());
        when(oauthClient.revokeWithinTimeout("refresh-token")).thenReturn(true);

        ResponseEntity<Map> res = disconnect(account);

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(res.getBody()).containsEntry("status", "NOT_CONNECTED");
        CalendarConnection after = stored();
        assertThat(after.getStatus()).isEqualTo(CalendarConnectionStoredStatus.DISCONNECTED);
        assertThat(after.getRefreshTokenEnc()).isNull();
        assertThat(after.getCalendarId()).isEqualTo("cal-1");
    }

    @Test
    @DisplayName("실패 - 2분 안의 DISCONNECTING 은 진행 중이라 409 이고 폐기를 다시 부르지 않는다")
    void freshDisconnectingIsBlocked() {
        CalendarConnection connection = seed(CalendarConnectionStoredStatus.CONNECTED, "cal-1");
        jdbc.update(
                "update CALENDAR_CONNECTION set STATUS = 'DISCONNECTING', DISCONNECTING_SINCE = ?"
                        + " where ID = ?",
                Timestamp.from(Instant.now().minus(Duration.ofSeconds(30))),
                connection.getId());

        ResponseEntity<Map> res = disconnect(account);

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(res.getBody()).containsEntry("errorCode", "CALENDAR_OPERATION_IN_PROGRESS");
        verify(oauthClient, never()).revokeWithinTimeout(anyString());
    }

    @Test
    @DisplayName(
            "성공 - 2분 넘게 늦은 옛 해제가 시간 초과로 끝나도, 그 사이 다시 시작된 해제를 DISCONNECT_UNCONFIRMED 로 덮지 않는다 (DISCONNECTING_SINCE 조건)")
    void lateOldDisconnectDoesNotOverwriteNewOne() {
        CalendarConnection connection = seed(CalendarConnectionStoredStatus.CONNECTED, "cal-1");
        Instant newSince = Instant.now().plusSeconds(150).truncatedTo(ChronoUnit.MICROS);
        when(oauthClient.revokeWithinTimeout("refresh-token"))
                .thenAnswer(
                        invocation -> {
                            // 이 요청이 멈춘 사이 새 해제 요청이 DISCONNECTING 을 다시 시작했다
                            jdbc.update(
                                    "update CALENDAR_CONNECTION set DISCONNECTING_SINCE = ? where ID = ?",
                                    Timestamp.from(newSince),
                                    connection.getId());
                            return false;
                        });

        disconnect(account);

        CalendarConnection after = stored();
        assertThat(after.getStatus()).isEqualTo(CalendarConnectionStoredStatus.DISCONNECTING);
        assertThat(after.getDisconnectingSince()).isEqualTo(newSince);
        assertThat(mutator.finishDisconnected(connection.getId(), newSince, Instant.now()))
                .isEqualTo(1);
    }

    @Test
    @DisplayName("성공 - 옛 해제의 폐기가 늦게 성공해도 새 해제를 대신 마무리하지 않아 409 이고, 새 해제의 상태는 그대로다")
    void lateOldDisconnectDoesNotFinishNewOne() {
        CalendarConnection connection = seed(CalendarConnectionStoredStatus.CONNECTED, "cal-1");
        Instant newSince = Instant.now().plusSeconds(150).truncatedTo(ChronoUnit.MICROS);
        when(oauthClient.revokeWithinTimeout("refresh-token"))
                .thenAnswer(
                        invocation -> {
                            jdbc.update(
                                    "update CALENDAR_CONNECTION set DISCONNECTING_SINCE = ? where ID = ?",
                                    Timestamp.from(newSince),
                                    connection.getId());
                            return true;
                        });

        ResponseEntity<Map> res = disconnect(account);

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(stored().getStatus()).isEqualTo(CalendarConnectionStoredStatus.DISCONNECTING);
        assertThat(stored().getRefreshTokenEnc()).isNotNull();
    }

    @Test
    @DisplayName("성공 - 연동 전 GET 은 NOT_CONNECTED · 연동 대상 수를 준다")
    void statusNotConnected() {
        ResponseEntity<Map> res =
                rest.exchange(PATH, HttpMethod.GET, new HttpEntity<>(headers(account)), Map.class);

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(res.getBody())
                .containsEntry("status", "NOT_CONNECTED")
                .containsEntry("studyCount", 1)
                .containsEntry("meetingCount", 2);
    }

    @Test
    @DisplayName("실패 - 토큰 없이 부르면 401 UNAUTHORIZED")
    void unauthenticated() {
        ResponseEntity<Map> res = rest.exchange(PATH, HttpMethod.GET, HttpEntity.EMPTY, Map.class);

        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(res.getBody()).containsEntry("errorCode", "UNAUTHORIZED");
    }

    // ── 도우미 ───────────────────────────────────────────────────────────────

    private Account onboardedAccount() {
        Account created =
                accountRepository.save(
                        new Account(
                                "cal-" + UUID.randomUUID() + "@example.com",
                                "n" + UUID.randomUUID().toString().substring(0, 8),
                                null,
                                SystemRole.MEMBER));
        created.completeOnboarding(
                "홍길동",
                "n" + UUID.randomUUID().toString().replace("-", "").substring(0, 10),
                "BE",
                "KR",
                "Seoul",
                "Asia/Seoul",
                Instant.now());
        return accountRepository.save(created);
    }

    private HttpHeaders headers(Account owner) {
        HttpHeaders h = new HttpHeaders();
        h.setBearerAuth(jwt.issueAccess(String.valueOf(owner.getId()), owner.getEmail()));
        return h;
    }

    private void givenGoogleAccount(String subject) {
        when(oauthClient.exchangeCode(anyString()))
                .thenReturn(
                        new GoogleCalendarOAuthClient.TokenExchange(
                                "refresh-token", "access", FULL_SCOPE));
        when(oauthClient.userInfo("access"))
                .thenReturn(new GoogleCalendarOAuthClient.GoogleUser(subject, "me@example.com"));
    }

    private ResponseEntity<Map> connect(Account owner, String code) {
        String state = stateSigner.sign(owner.getId(), Instant.now());
        return rest.postForEntity(
                PATH,
                new HttpEntity<>(Map.of("code", code, "state", state), headers(owner)),
                Map.class);
    }

    private ResponseEntity<Map> disconnect(Account owner) {
        return rest.exchange(PATH, HttpMethod.DELETE, new HttpEntity<>(headers(owner)), Map.class);
    }

    private CalendarConnection seed(CalendarConnectionStoredStatus status, String calendarId) {
        return seed(status, calendarId, Instant.now().minus(Duration.ofMinutes(10)));
    }

    private CalendarConnection seed(
            CalendarConnectionStoredStatus status, String calendarId, Instant startedAt) {
        boolean hasToken =
                status != CalendarConnectionStoredStatus.REVOKED
                        && status != CalendarConnectionStoredStatus.FAILED;
        return connectionRepository.save(
                CalendarConnection.builder()
                        .accountId(account.getId())
                        .status(status)
                        .googleSubject("sub-1")
                        .googleEmail(hasToken ? "me@example.com" : null)
                        .refreshTokenEnc(hasToken ? tokenCipher.encrypt("refresh-token") : null)
                        .encKeyId(hasToken ? tokenCipher.defaultKeyId() : null)
                        .calendarId(calendarId)
                        .connectStartedAt(startedAt.truncatedTo(ChronoUnit.MICROS))
                        .connectedAt(
                                status == CalendarConnectionStoredStatus.PENDING
                                        ? null
                                        : Instant.now().minus(Duration.ofMinutes(5)))
                        .connectCount(0)
                        .attemptReconnect(false)
                        .build());
    }

    private void syncLinkFor(CalendarConnection connection, StudyMeeting meeting) {
        linkRepository.save(
                CalendarEventLink.builder()
                        .calendarConnection(connection)
                        .studyMeetingId(meeting.getId())
                        .googleEventId(CalendarGoogleIds.eventId(meeting.getId()))
                        .syncHash("old")
                        .startsAt(meeting.getScheduledAt())
                        .build());
    }

    private CalendarConnection stored() {
        return connectionRepository.findByAccountId(account.getId()).orElseThrow();
    }

    private List<CalendarEventLink> links(CalendarConnection connection) {
        return linkRepository.findByCalendarConnectionId(connection.getId());
    }

    private void reschedule(StudyMeeting meeting, Duration fromNow) {
        jdbc.update(
                "update STUDY_MEETING set SCHEDULED_AT = ? where ID = ?",
                Timestamp.from(Instant.now().plus(fromNow).truncatedTo(ChronoUnit.MICROS)),
                meeting.getId());
    }

    private static void await(BooleanSupplier condition) {
        long deadline = System.nanoTime() + Duration.ofSeconds(10).toNanos();
        while (!condition.getAsBoolean()) {
            if (System.nanoTime() > deadline) {
                throw new AssertionError("10초 안에 조건이 맞지 않았다");
            }
            try {
                Thread.sleep(50);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new AssertionError(e);
            }
        }
    }
}
