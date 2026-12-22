package com.studyclub.api.webnotification;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.api.auth.JwtService;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.study.StudyKind;
import com.studyclub.domain.webnotification.NotificationSubject;
import com.studyclub.domain.webnotification.WebNotification;
import com.studyclub.domain.webnotification.WebNotificationPayload;
import com.studyclub.domain.webnotification.WebNotificationReadAllRepository;
import com.studyclub.domain.webnotification.WebNotificationRepository;
import com.studyclub.domain.webnotification.WebNotificationType;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.List;
import java.util.Map;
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

/**
 * 내 웹 알림 조회 API — 성공 하나, 실패 여럿 (specs/web-notification/spec.md). 스냅샷 경계로 이어보기·모두 읽음이 첫 조회 때 있던 행만
 * 다루는지, 남의 알림·90일 경과·역할 범위 밖이 같은 404/403 으로 막히는지를 본다.
 */
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties =
                "spring.datasource.url=jdbc:h2:mem:web-notification-api;MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000")
@AutoConfigureTestRestTemplate
class WebNotificationApiIntegrationTest {

    private static final Long ME = 7101L;
    private static final Long OTHER = 7102L;
    private static final Long CAPTAIN = 7103L;
    private static final Long NOT_ONBOARDED = 7104L;

    @Autowired TestRestTemplate rest;
    @Autowired JwtService jwt;
    @Autowired AccountRepository accountRepository;
    @Autowired WebNotificationRepository notifications;
    @Autowired WebNotificationReadAllRepository readAlls;
    @Autowired JdbcTemplate jdbc;

    private int seq;

    @BeforeEach
    void setUp() {
        rest.getRestTemplate().setRequestFactory(new JdkClientHttpRequestFactory());
        readAlls.deleteAll();
        notifications.deleteAll();
        account(ME, "me@wn-test.com", true);
        account(OTHER, "other@wn-test.com", true);
        account(CAPTAIN, "captain@wn-test.com", true);
        account(NOT_ONBOARDED, "new@wn-test.com", false);
        jdbc.update("UPDATE ACCOUNT SET SYSTEM_ROLE = ? WHERE ID = ?", "ADMIN", CAPTAIN);
        jdbc.update("UPDATE ACCOUNT SET SYSTEM_ROLE = ? WHERE ID = ?", "MEMBER", ME);
    }

    @Test
    @DisplayName("성공 - 최신순 커서 조회, 개별 읽음 멱등, 모두 읽음은 첫 시도 때 있던 행만 읽는다")
    void listReadAndReadAll() {
        Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        WebNotification oldest = joined(ME, now.minus(Duration.ofHours(3)));
        WebNotification middle = joined(ME, now.minus(Duration.ofHours(2)));
        WebNotification newest = joined(ME, now.minus(Duration.ofHours(1)));
        joined(OTHER, now.minus(Duration.ofHours(1)));

        // 첫 페이지: 2건 + 다음 있음
        var first = get("/api/me/notifications?limit=2", ME);
        assertThat(first.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(ids(first))
                .containsExactly(newest.getId().intValue(), middle.getId().intValue());
        assertThat(first.getBody())
                .containsEntry("totalCount", 3)
                .containsEntry("unreadCount", 3)
                .containsEntry("hasNext", true)
                .containsEntry("canMarkAllRead", true)
                .containsEntry(
                        "availableCategories", List.of("STUDY", "EVENT", "FEEDBACK", "ACCOUNT"));

        // 이어보기 중 복구 생성된 행(발생 시각은 과거)은 같은 이어보기에 끼어들지 않는다
        WebNotification late = joined(ME, now.minus(Duration.ofHours(2)).minusSeconds(30));
        var second =
                get(
                        "/api/me/notifications?limit=2&cursor=" + first.getBody().get("nextCursor"),
                        ME);
        assertThat(ids(second)).containsExactly(oldest.getId().intValue());
        assertThat(second.getBody()).containsEntry("hasNext", false);
        assertThat(get("/api/me/notifications", ME).getBody()).containsEntry("totalCount", 4);

        // 개별 읽음은 멱등 — 최초 readAt 유지
        var read1 = put("/api/me/notifications/" + newest.getId() + "/read", ME);
        var read2 = put("/api/me/notifications/" + newest.getId() + "/read", ME);
        assertThat(read1.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(read2.getBody()).containsEntry("readAt", read1.getBody().get("readAt"));
        assertThat(read1.getBody()).containsEntry("unreadCount", 3);

        // 모두 읽음: 첫 시도 뒤 도착한 행은 같은 키 재시도로 읽히지 않는다
        String key = "11111111-1111-4111-8111-111111111111";
        var firstTry = post("/api/me/notifications/read-all", ME, key);
        assertThat(firstTry.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(firstTry.getBody())
                .containsEntry("updatedCount", 3)
                .containsEntry("unreadCount", 0);
        joined(ME, now.minusSeconds(5));
        var retry = post("/api/me/notifications/read-all", ME, key);
        assertThat(retry.getBody())
                .containsEntry("updatedCount", 0)
                .containsEntry("unreadCount", 1);
        assertThat(notifications.findById(late.getId()).orElseThrow().isRead()).isTrue();
    }

    @Test
    @DisplayName("실패 - 인증 · 온보딩 · 입력 오류는 정해진 코드로 막힌다")
    void guards() {
        assertThat(rest.getForEntity("/api/me/notifications", Map.class).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);

        var notOnboarded = get("/api/me/notifications", NOT_ONBOARDED);
        assertThat(notOnboarded.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(notOnboarded.getBody()).containsEntry("errorCode", "ONBOARDING_REQUIRED");

        assertThat(get("/api/me/notifications?category=BOGUS", ME).getBody())
                .containsEntry("errorCode", "INVALID_INPUT");
        assertThat(get("/api/me/notifications?limit=21", ME).getBody())
                .containsEntry("errorCode", "INVALID_INPUT");
        assertThat(get("/api/me/notifications?cursor=%%%", ME).getBody())
                .containsEntry("errorCode", "INVALID_INPUT");
        assertThat(post("/api/me/notifications/read-all", ME, null).getBody())
                .containsEntry("errorCode", "INVALID_INPUT");
    }

    @Test
    @DisplayName("실패 - 크루는 운영 종류를 못 보고 캡틴만 본다")
    void managementScope() {
        Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        notifications.save(
                WebNotification.deliver(
                        CAPTAIN,
                        "app-1",
                        null,
                        NotificationSubject.study(1L, StudyKind.STUDY, "스터디", null, null),
                        new WebNotificationPayload.StudyApplicationReceived(5L),
                        null,
                        now.minusSeconds(60)));

        var denied = get("/api/me/notifications?category=MANAGEMENT", ME);
        assertThat(denied.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(denied.getBody())
                .containsEntry("errorCode", "NOTIFICATION_CATEGORY_NOT_ALLOWED");

        var captain = get("/api/me/notifications?category=MANAGEMENT", CAPTAIN);
        assertThat(captain.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(captain.getBody()).containsEntry("totalCount", 1);

        // 권한이 내려가면 같은 알림이 404 로 막힌다
        Long id = notifications.findAll().get(0).getId();
        jdbc.update("UPDATE ACCOUNT SET SYSTEM_ROLE = 'MEMBER' WHERE ID = ?", CAPTAIN);
        assertThat(put("/api/me/notifications/" + id + "/read", CAPTAIN).getBody())
                .containsEntry("errorCode", "NOTIFICATION_NOT_FOUND");
    }

    @Test
    @DisplayName("실패 - 남의 알림 · 90일 경과 알림은 같은 404 이고 읽음 상태를 바꾸지 않는다")
    void notFound() {
        Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        WebNotification others = joined(OTHER, now.minusSeconds(60));
        WebNotification expired = joined(ME, now.minus(Duration.ofDays(90)).minusSeconds(1));

        for (WebNotification target : List.of(others, expired)) {
            var response = put("/api/me/notifications/" + target.getId() + "/read", ME);
            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
            assertThat(response.getBody()).containsEntry("errorCode", "NOTIFICATION_NOT_FOUND");
            assertThat(notifications.findById(target.getId()).orElseThrow().isRead()).isFalse();
        }
        assertThat(get("/api/me/notifications", ME).getBody()).containsEntry("totalCount", 0);
    }

    @Test
    @DisplayName("실패 - 1시간 지난 커서는 스냅샷 만료, 역할 범위가 바뀐 모두 읽음 재시도는 409")
    void snapshotExpiredAndScopeChanged() {
        Instant old = Instant.now().minus(Duration.ofHours(2));
        String raw = old + "|10|" + old + "|10";
        String cursor = Base64.getUrlEncoder().withoutPadding().encodeToString(raw.getBytes());
        var expired = get("/api/me/notifications?cursor=" + cursor, ME);
        assertThat(expired.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(expired.getBody()).containsEntry("errorCode", "NOTIFICATION_SNAPSHOT_EXPIRED");

        String key = "22222222-2222-4222-8222-222222222222";
        assertThat(post("/api/me/notifications/read-all", ME, key).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        jdbc.update("UPDATE ACCOUNT SET SYSTEM_ROLE = 'ADMIN' WHERE ID = ?", ME);
        var changed = post("/api/me/notifications/read-all", ME, key);
        assertThat(changed.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(changed.getBody())
                .containsEntry("errorCode", "NOTIFICATION_READ_ALL_SCOPE_CHANGED");
    }

    @Test
    @DisplayName("원문 - 공지는 받는 사람 기록이 있을 때만 주고, 기록이 없거나 원문 없는 유형은 막는다")
    void content() {
        Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        Timestamp ts = Timestamp.from(now);
        jdbc.update(
                "INSERT INTO STUDY_NOTICE (ID, STUDY_ID, STUDY_GROUP_ID, SENDER_ACCOUNT_ID, TITLE, BODY,"
                        + " SEND_EMAIL, SEND_DISCORD, DISCORD_STATUS, CREATED_AT, UPDATED_AT)"
                        + " VALUES (9001, 1, 1, ?, '제목', '본문', TRUE, FALSE, 'NOT_REQUESTED', ?, ?)",
                OTHER,
                ts,
                ts);
        jdbc.update(
                "INSERT INTO STUDY_NOTICE_RECIPIENT (NOTICE_ID, ACCOUNT_ID, DISCORD_MENTIONED,"
                        + " CREATED_AT, UPDATED_AT) VALUES (9001, ?, FALSE, ?, ?)",
                ME,
                ts,
                ts);
        WebNotification withRecord = notice(ME, 9001L, now.minusSeconds(30));
        WebNotification noRecord = notice(OTHER, 9001L, now.minusSeconds(20));
        WebNotification joined = joined(ME, now.minusSeconds(10));

        var ok = get("/api/me/notifications/" + withRecord.getId() + "/content", ME);
        assertThat(ok.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(ok.getBody())
                .containsEntry("title", "제목")
                .containsEntry("body", "본문")
                .containsEntry("contentFormat", "TEXT")
                .containsEntry("senderWithdrawn", false);
        assertThat(notifications.findById(withRecord.getId()).orElseThrow().isRead()).isFalse();

        var unavailable = get("/api/me/notifications/" + noRecord.getId() + "/content", OTHER);
        assertThat(unavailable.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(unavailable.getBody())
                .containsEntry("errorCode", "NOTIFICATION_CONTENT_UNAVAILABLE");

        assertThat(get("/api/me/notifications/" + joined.getId() + "/content", ME).getBody())
                .containsEntry("errorCode", "INVALID_INPUT");
    }

    @Test
    @DisplayName("원문 - 행사 취소 알림은 DB 에서 다시 읽은 subject 의 행사 ID(JSON 숫자)와 취소메일의 행사가 같으면 원문을 준다")
    void eventCancellationContent() {
        Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        Timestamp ts = Timestamp.from(now);
        long eventId = 880100L;
        jdbc.update(
                "INSERT INTO EVENT_MAIL (ID, CLUB_EVENT_ID, TYPE, AUDIENCE, TEMPLATE_ID, SUBJECT, BODY,"
                        + " FORMAT, NOTICE, DISPLAY_TIME_ZONE, RECIPIENT_COUNT, SENDER_ACCOUNT_ID,"
                        + " IDEMPOTENCY_KEY, CREATED_AT, UPDATED_AT)"
                        + " VALUES (880101, ?, 'CANCELLATION', 'CANCELLED_ACTIVE', 1, '제목', '본문',"
                        + " 'TEXT', '', 'Asia/Seoul', 1, ?, '00000000-0000-4000-8000-000000880101', ?, ?)",
                eventId,
                OTHER,
                ts,
                ts);
        jdbc.update(
                "INSERT INTO EVENT_MAIL_RECIPIENT (EVENT_MAIL_ID, ACCOUNT_ID, REGISTRATION_ID, CHANNEL,"
                        + " CREATED_AT, UPDATED_AT) VALUES (880101, ?, 1, 'ONLINE', ?, ?)",
                ME,
                ts,
                ts);
        jdbc.update(
                "INSERT INTO NOTIFICATION (EVENT_TYPE, REFERENCE_ID, RECIPIENT_USER_ID, RECIPIENT_TYPE,"
                        + " RECIPIENT_VALUE, STATUS, TEMPLATE_ID, PAYLOAD, SUBJECT_TEMPLATE, BODY_TEMPLATE,"
                        + " CREATED_AT, UPDATED_AT)"
                        + " VALUES ('EVENT_CANCELLATION', 880101, ?, 'EMAIL', 'me@wn-api.com', 'SENT', 1,"
                        + " '{}' FORMAT JSON, '행사 취소 안내', '본문입니다', ?, ?)",
                ME,
                ts,
                ts);
        WebNotification cancelled =
                notifications.save(
                        WebNotification.deliver(
                                ME,
                                "event-" + (++seq),
                                null,
                                NotificationSubject.event(eventId, "특강"),
                                new WebNotificationPayload.NoFacts(
                                        WebNotificationType.EVENT_CANCELLED),
                                880101L,
                                now.minusSeconds(5)));

        var ok = get("/api/me/notifications/" + cancelled.getId() + "/content", ME);

        assertThat(ok.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(ok.getBody()).containsEntry("title", "행사 취소 안내");
    }

    private WebNotification joined(Long accountId, Instant deliverAt) {
        return notifications.save(
                WebNotification.deliver(
                        accountId,
                        "src-" + (++seq),
                        null,
                        NotificationSubject.study(1L, StudyKind.STUDY, "스터디", 2L, "A반"),
                        new WebNotificationPayload.StudyJoined(100L + seq),
                        null,
                        deliverAt));
    }

    private WebNotification notice(Long accountId, Long noticeId, Instant deliverAt) {
        return notifications.save(
                WebNotification.deliver(
                        accountId,
                        "notice-" + (++seq),
                        null,
                        NotificationSubject.study(1L, StudyKind.STUDY, "스터디", 2L, "A반"),
                        new WebNotificationPayload.StudyNotice(noticeId),
                        noticeId,
                        deliverAt));
    }

    @SuppressWarnings("unchecked")
    private static List<Integer> ids(ResponseEntity<Map> response) {
        return ((List<Map<String, Object>>) response.getBody().get("items"))
                .stream().map(item -> (Integer) item.get("id")).toList();
    }

    private void account(Long id, String email, boolean onboarded) {
        if (accountRepository.findById(id).isPresent()) {
            return;
        }
        Timestamp now = Timestamp.from(Instant.now());
        jdbc.update(
                "INSERT INTO ACCOUNT (REAL_NAME, JOB_TITLE, COUNTRY_CODE, CITY, ID, EMAIL, NICKNAME,"
                        + " SYSTEM_ROLE, TIME_ZONE, ONBOARDING_COMPLETED_AT, CREATED_AT, UPDATED_AT)"
                        + " VALUES ('홍길동', 'BE', 'KR', 'Seoul', ?, ?, ?, ?, ?, ?, ?, ?)",
                id,
                email,
                "닉" + id,
                SystemRole.MEMBER.name(),
                "Asia/Seoul",
                onboarded ? now : null,
                now,
                now);
    }

    private HttpHeaders auth(Long accountId) {
        HttpHeaders headers = new HttpHeaders();
        String email = accountRepository.findById(accountId).orElseThrow().getEmail();
        headers.setBearerAuth(jwt.issueAccess(String.valueOf(accountId), email));
        return headers;
    }

    @SuppressWarnings("rawtypes")
    private ResponseEntity<Map> get(String url, Long accountId) {
        return rest.exchange(url, HttpMethod.GET, new HttpEntity<>(auth(accountId)), Map.class);
    }

    @SuppressWarnings("rawtypes")
    private ResponseEntity<Map> put(String url, Long accountId) {
        return rest.exchange(url, HttpMethod.PUT, new HttpEntity<>(auth(accountId)), Map.class);
    }

    @SuppressWarnings("rawtypes")
    private ResponseEntity<Map> post(String url, Long accountId, String idempotencyKey) {
        HttpHeaders headers = auth(accountId);
        if (idempotencyKey != null) {
            headers.set("Idempotency-Key", idempotencyKey);
        }
        return rest.exchange(url, HttpMethod.POST, new HttpEntity<>(headers), Map.class);
    }
}
