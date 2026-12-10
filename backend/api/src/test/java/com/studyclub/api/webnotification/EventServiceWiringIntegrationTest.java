package com.studyclub.api.webnotification;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.api.event.AdminClubEventRequest;
import com.studyclub.api.event.AdminClubEventService;
import com.studyclub.api.event.AdminClubEventStatusRequest;
import com.studyclub.domain.event.ChannelDraft;
import com.studyclub.domain.event.ClubEvent;
import com.studyclub.domain.event.ClubEventRepository;
import com.studyclub.domain.event.EventChannel;
import com.studyclub.domain.event.EventConfirmation;
import com.studyclub.domain.event.EventDraft;
import com.studyclub.domain.event.registration.ClubEventRegistration;
import com.studyclub.domain.event.registration.ClubEventRegistrationRepository;
import com.studyclub.domain.webnotification.WebNotificationDispatch;
import com.studyclub.domain.webnotification.WebNotificationDispatchRepository;
import com.studyclub.domain.webnotification.WebNotificationReadAllRepository;
import com.studyclub.domain.webnotification.WebNotificationRepository;
import com.studyclub.domain.webnotification.WebNotificationType;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/**
 * 실제 행사 서비스 호출 → 발생 건 (specs/web-notification 「N20 행사 정보 변경 판정」 · 「N21」, A28 ~ A31). 이벤트를 직접 던지지 않고
 * 운영 서비스({@code AdminClubEventService}) 를 불러, 서비스가 맞는 때에 맞는 내용으로 이벤트를 내는지 결과(발생 건)로 본다.
 */
@SpringBootTest(
        properties = {
            "spring.datasource.url=jdbc:h2:mem:web-notification-event-wiring;MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000",
            "web-notification.launched-at=2020-01-01T00:00:00Z",
            "web-notification.poller.enabled=false",
            "web-notification.reconcile.enabled=false"
        })
class EventServiceWiringIntegrationTest {

    private static final Long CAPTAIN = 7701L;
    private static final Long ONLINE_CONFIRMED = 7702L;
    private static final Long OFFLINE_CONFIRMED = 7703L;
    private static final Long PENDING = 7704L;
    private static final Long DECLINED = 7705L;

    @Autowired AdminClubEventService service;
    @Autowired ClubEventRepository events;
    @Autowired ClubEventRegistrationRepository registrations;
    @Autowired WebNotificationDispatchRepository dispatches;
    @Autowired WebNotificationRepository notifications;
    @Autowired WebNotificationReadAllRepository readAlls;
    @Autowired JdbcTemplate jdbc;

    @MockitoBean WebNotificationDispatchNudger nudger;

    private Long eventId;

    @BeforeEach
    void setUp() {
        readAlls.deleteAll();
        notifications.deleteAll();
        dispatches.deleteAll();
        Timestamp ts = Timestamp.from(Instant.now());
        for (Long id : List.of(CAPTAIN, ONLINE_CONFIRMED, OFFLINE_CONFIRMED, PENDING, DECLINED)) {
            if (jdbc.queryForObject("SELECT COUNT(*) FROM ACCOUNT WHERE ID = ?", Integer.class, id)
                    == 0) {
                jdbc.update(
                        "INSERT INTO ACCOUNT (ID, EMAIL, NICKNAME, SYSTEM_ROLE, TIME_ZONE,"
                                + " ONBOARDING_COMPLETED_AT, CREATED_AT, UPDATED_AT)"
                                + " VALUES (?, ?, ?, 'MEMBER', 'Asia/Seoul', ?, ?, ?)",
                        id,
                        "w" + id + "@wn-wiring.com",
                        "닉" + id,
                        ts,
                        ts,
                        ts);
            }
        }
        // 기존 메일 구독자가 같은 트랜잭션에서 템플릿을 읽는다 — 테스트 DB 에는 없어서 만든다
        for (String type :
                List.of(
                        "EVENT_REGISTRATION_PENDING",
                        "EVENT_REGISTRATION_CONFIRMED",
                        "EVENT_REGISTRATION_DECLINED",
                        "EVENT_REGISTRATION_CANCELLED",
                        "EVENT_CANCELLATION",
                        "EVENT_ANNOUNCEMENT")) {
            if (jdbc.queryForObject(
                            "SELECT COUNT(*) FROM NOTIFICATION_TEMPLATE WHERE EVENT_TYPE = ?"
                                    + " AND CHANNEL = 'EMAIL'",
                            Integer.class,
                            type)
                    == 0) {
                jdbc.update(
                        "INSERT INTO NOTIFICATION_TEMPLATE (EVENT_TYPE, CHANNEL, SUBJECT, BODY,"
                                + " CREATED_AT, UPDATED_AT) VALUES (?, 'EMAIL', '제목', '본문', ?, ?)",
                        type,
                        ts,
                        ts);
            }
        }
        eventId = newEvent(EventConfirmation.REVIEW);
        confirmed(ONLINE_CONFIRMED, EventChannel.ONLINE);
        confirmed(OFFLINE_CONFIRMED, EventChannel.OFFLINE);
        registration(PENDING, EventChannel.ONLINE);
        ClubEventRegistration declined = registration(DECLINED, EventChannel.ONLINE);
        declined.decline(CAPTAIN, Instant.now());
        registrations.save(declined);
    }

    @Test
    @DisplayName("A28 일시가 바뀌면 확정·대기 신청자에게 TIME 한 건씩 가고, 거절된 신청자는 받지 않는다")
    void timeChangeGoesToConfirmedAndPending() {
        Instant start = current().getStartsAt().plus(1, ChronoUnit.DAYS);
        service.update(CAPTAIN, eventId, request(current(), start, null, null, null, "REVIEW"));

        WebNotificationDispatch dispatch = only(WebNotificationType.EVENT_DETAILS_CHANGED);
        assertThat(recipients(dispatch))
                .containsExactlyInAnyOrder(ONLINE_CONFIRMED, OFFLINE_CONFIRMED, PENDING);
        assertThat(fields(dispatch, PENDING)).contains("TIME");
    }

    @Test
    @DisplayName("A29 제목·설명·공백만 바뀐 링크 수정은 알림을 만들지 않는다")
    void cosmeticEditsCreateNothing() {
        ClubEvent now = current();
        service.update(
                CAPTAIN,
                eventId,
                request(
                        now,
                        now.getStartsAt(),
                        null,
                        "  https://meet.example.com/x  ",
                        "새 제목",
                        "REVIEW"));

        assertThat(dispatches.count()).isZero();
    }

    @Test
    @DisplayName("A28 장소만 바뀌면 오프라인 확정자에게만 VENUE 가 가고, 링크만 바뀌면 온라인 확정자에게만 ONLINE_URL 이 간다")
    void venueAndLinkGoToTheirOwnChannels() {
        ClubEvent now = current();
        service.update(
                CAPTAIN, eventId, request(now, now.getStartsAt(), "서초", null, null, "REVIEW"));
        WebNotificationDispatch venue = only(WebNotificationType.EVENT_DETAILS_CHANGED);
        assertThat(recipients(venue)).containsExactly(OFFLINE_CONFIRMED);
        assertThat(fields(venue, OFFLINE_CONFIRMED)).contains("VENUE").doesNotContain("TIME");

        dispatches.deleteAll();
        ClubEvent afterVenue = current();
        service.update(
                CAPTAIN,
                eventId,
                request(
                        afterVenue,
                        afterVenue.getStartsAt(),
                        null,
                        "https://meet.example.com/new",
                        null,
                        "REVIEW"));
        WebNotificationDispatch link = only(WebNotificationType.EVENT_DETAILS_CHANGED);
        assertThat(recipients(link)).containsExactly(ONLINE_CONFIRMED);
        assertThat(fields(link, ONLINE_CONFIRMED)).contains("ONLINE_URL");
    }

    @Test
    @DisplayName("A30 확정 방식을 자동으로 바꾸면 새로 확정된 신청자는 확정 알림(N16)만 받고 일시 변경 알림에서는 빠진다")
    void switchToAutoExcludesNewlyConfirmedFromDetails() {
        ClubEvent now = current();
        Instant start = now.getStartsAt().plus(1, ChronoUnit.DAYS);
        service.update(CAPTAIN, eventId, request(now, start, null, null, null, "AUTO"));

        assertThat(recipients(only(WebNotificationType.EVENT_REGISTRATION_CONFIRMED)))
                .containsExactly(PENDING);
        WebNotificationDispatch details = only(WebNotificationType.EVENT_DETAILS_CHANGED);
        assertThat(recipients(details))
                .containsExactlyInAnyOrder(ONLINE_CONFIRMED, OFFLINE_CONFIRMED);
    }

    @Test
    @DisplayName("A31 행사 전체 취소는 취소 직전 대기·확정 신청자에게 N21 한 건씩 가고, 거절된 신청자와 N18 은 없다")
    void eventCancellationNotifiesActiveRegistrations() {
        service.changeStatus(
                CAPTAIN,
                eventId,
                new AdminClubEventStatusRequest("CANCELLED", current().getVersion()));

        WebNotificationDispatch dispatch = only(WebNotificationType.EVENT_CANCELLED);
        assertThat(recipients(dispatch))
                .containsExactlyInAnyOrder(ONLINE_CONFIRMED, OFFLINE_CONFIRMED, PENDING);
        assertThat(dispatches.findAll())
                .noneMatch(d -> d.getType() == WebNotificationType.EVENT_REGISTRATION_CANCELLED);
    }

    // ── 도우미 ───────────────────────────────────────────────────────────────

    private ClubEvent current() {
        return events.findById(eventId).orElseThrow();
    }

    private AdminClubEventRequest request(
            ClubEvent base,
            Instant startsAt,
            String location,
            String onlineUrl,
            String title,
            String confirmation) {
        return new AdminClubEventRequest(
                base.getVersion(),
                title != null ? title : base.getTitle(),
                base.getSummary(),
                base.getDescription(),
                base.getTimeZone(),
                startsAt.toString(),
                startsAt.plus(2, ChronoUnit.HOURS).toString(),
                base.getDeadlineAt().toString(),
                "HYBRID",
                new AdminClubEventRequest.Offline(
                        10, location != null ? location : channelColumn("OFFLINE", "LOCATION")),
                new AdminClubEventRequest.Online(
                        10, onlineUrl != null ? onlineUrl : channelColumn("ONLINE", "ONLINE_URL")),
                confirmation,
                List.of());
    }

    // 채널은 지연 로딩이라 트랜잭션 밖에서는 DB 에서 직접 읽는다
    private String channelColumn(String channel, String column) {
        return jdbc.queryForObject(
                "SELECT "
                        + column
                        + " FROM CLUB_EVENT_CHANNEL WHERE CLUB_EVENT_ID = ? AND CHANNEL = ?",
                String.class,
                eventId,
                channel);
    }

    private Long newEvent(EventConfirmation confirmation) {
        Instant start = Instant.now().plus(10, ChronoUnit.DAYS).truncatedTo(ChronoUnit.MINUTES);
        EventDraft draft =
                new EventDraft(
                        "행사",
                        "요약",
                        "설명",
                        "Asia/Seoul",
                        start,
                        start.plus(2, ChronoUnit.HOURS),
                        start.minus(1, ChronoUnit.DAYS),
                        confirmation,
                        List.of(
                                ChannelDraft.online(10, "https://meet.example.com/x"),
                                ChannelDraft.offline(10, "강남")),
                        List.of());
        return events.save(
                        ClubEvent.publish(
                                draft, CAPTAIN, UUID.randomUUID().toString(), Instant.now()))
                .getId();
    }

    private ClubEventRegistration registration(Long accountId, EventChannel channel) {
        return registrations.save(
                ClubEventRegistration.submit(
                        eventId,
                        accountId,
                        channel,
                        EventConfirmation.REVIEW,
                        "Asia/Seoul",
                        List.of(),
                        Map.of(),
                        UUID.randomUUID().toString()));
    }

    private void confirmed(Long accountId, EventChannel channel) {
        ClubEventRegistration registration = registration(accountId, channel);
        registration.confirm(CAPTAIN, Instant.now());
        registrations.save(registration);
    }

    private WebNotificationDispatch only(WebNotificationType type) {
        List<WebNotificationDispatch> list =
                dispatches.findAll().stream().filter(d -> d.getType() == type).toList();
        assertThat(list).as("%s 발생 건", type).hasSize(1);
        return list.get(0);
    }

    private List<Long> recipients(WebNotificationDispatch dispatch) {
        return jdbc.queryForList(
                "SELECT ACCOUNT_ID FROM WEB_NOTIFICATION_DISPATCH_RECIPIENT WHERE DISPATCH_ID = ?",
                Long.class,
                dispatch.getId());
    }

    private String fields(WebNotificationDispatch dispatch, Long accountId) {
        return jdbc.queryForObject(
                "SELECT CAST(PAYLOAD AS VARCHAR) FROM WEB_NOTIFICATION_DISPATCH_RECIPIENT"
                        + " WHERE DISPATCH_ID = ? AND ACCOUNT_ID = ?",
                String.class,
                dispatch.getId(),
                accountId);
    }
}
