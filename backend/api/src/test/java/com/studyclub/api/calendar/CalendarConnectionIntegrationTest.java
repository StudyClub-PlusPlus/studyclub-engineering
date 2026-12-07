package com.studyclub.api.calendar;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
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
import java.util.function.BooleanSupplier;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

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

    private Account account;
    private StudyMeeting meetingA;
    private StudyMeeting meetingB;

    @BeforeEach
    void setUp() {
        rest.getRestTemplate().setRequestFactory(new JdkClientHttpRequestFactory());
        when(oauthClient.isConfigured()).thenReturn(true);
        when(oauthClient.refreshAccessToken(anyString())).thenReturn("access");
        when(gateway.insertCalendar(anyString(), anyString())).thenReturn("cal-new");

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
                            return null;
                        })
                .when(gateway)
                .insertEvent(anyString(), anyString(), any(EventPayload.class));

        syncService.reconcile(connection.getId());

        assertThat(links(connection)).isEmpty();
        assertThat(stored().getStatus()).isEqualTo(CalendarConnectionStoredStatus.DISCONNECTING);
        assertThat(stored().getConnectCount()).isZero();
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
                "n" + UUID.randomUUID().toString().replace("-", "").substring(0, 10),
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
