package com.studyclub.domain.webnotification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.studyclub.domain.study.MeetingType;
import com.studyclub.domain.study.StudyKind;
import java.time.Instant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class WebNotificationTest {

    private static final Instant DELIVER = Instant.parse("2026-12-01T00:00:00Z");
    private static final NotificationSubject STUDY =
            NotificationSubject.study(1L, StudyKind.STUDY, "알고리즘", 2L, "A반");

    private WebNotification notice() {
        return WebNotification.deliver(
                10L, "n1", 5L, STUDY, new WebNotificationPayload.StudyNotice(7L), 7L, DELIVER);
    }

    private WebNotification cancelled() {
        return WebNotification.deliver(
                10L,
                "e1",
                5L,
                NotificationSubject.event(3L, "특강"),
                new WebNotificationPayload.NoFacts(WebNotificationType.EVENT_CANCELLED),
                null,
                DELIVER);
    }

    @Test
    @DisplayName("중복 방지 키는 유형과 발생 건 식별자를 합친다 — 같은 계정에 같은 사건이 두 번 쌓이지 않게 하는 재료")
    void dedupKeyJoinsTypeAndSource() {
        assertThat(notice().getDedupKey()).isEqualTo("STUDY_NOTICE:n1");
    }

    @Test
    @DisplayName("만료는 발생 시각 + 1년이고 2월 29일은 다음 해 2월 28일이 된다")
    void expiresOneYearAfterDeliverWithLeapDay() {
        assertThat(WebNotification.expiresAtOf(Instant.parse("2028-02-29T10:00:00Z")))
                .isEqualTo(Instant.parse("2029-02-28T10:00:00Z"));
        assertThat(notice().getExpiresAt()).isEqualTo(Instant.parse("2027-12-01T00:00:00Z"));
    }

    @Test
    @DisplayName("원문이 필요한 유형은 원문 ID 없이 만들 수 없다")
    void contentRequiredForNotice() {
        assertThatThrownBy(
                        () ->
                                WebNotification.deliver(
                                        10L,
                                        "n1",
                                        5L,
                                        STUDY,
                                        new WebNotificationPayload.StudyNotice(7L),
                                        null,
                                        DELIVER))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("예약만 해 둔 N03 유형으로는 알림을 만들 수 없다")
    void reservedTypeNotCreatable() {
        assertThatThrownBy(
                        () ->
                                WebNotification.deliver(
                                        10L,
                                        "g1",
                                        5L,
                                        STUDY,
                                        new WebNotificationPayload.NoFacts(
                                                WebNotificationType.STUDY_GROUP_ASSIGNED),
                                        null,
                                        DELIVER))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("읽음은 최초 시각을 지키고 다시 눌러도 바뀌지 않는다")
    void markReadKeepsFirstTime() {
        WebNotification notification = notice();
        Instant first = DELIVER.plusSeconds(10);

        assertThat(notification.markRead(first)).isTrue();
        assertThat(notification.markRead(first.plusSeconds(60))).isFalse();
        assertThat(notification.getReadAt()).isEqualTo(first);
    }

    @Test
    @DisplayName("행사 취소 알림은 취소메일이 연결되기 전엔 이동, 연결되면 원문 팝업이고 한 번 연결되면 덮어쓰지 않는다")
    void cancelledActionFollowsContentLink() {
        WebNotification notification = cancelled();
        assertThat(notification.action().type()).isEqualTo(NotificationActionType.NAVIGATE);

        assertThat(notification.linkContent(100L, DELIVER.plusSeconds(5))).isTrue();
        assertThat(notification.linkContent(200L, DELIVER.plusSeconds(9))).isFalse();

        assertThat(notification.getContentId()).isEqualTo(100L);
        assertThat(notification.action().type()).isEqualTo(NotificationActionType.POPUP_EVENT_MAIL);
        assertThat(notification.getDeliverAt()).isEqualTo(DELIVER);
        assertThat(notification.getExpiresAt()).isEqualTo(Instant.parse("2027-12-01T00:00:00Z"));
    }

    @Test
    @DisplayName("원문을 나중에 연결하는 유형은 행사 취소뿐이다")
    void linkContentOnlyForCancelled() {
        assertThatThrownBy(() -> notice().linkContent(1L, DELIVER))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    @DisplayName("회고 안내의 목적지는 회차 ID 를 경로 재료로 담는다")
    void retroTargetCarriesMeetingId() {
        MeetingRef meeting = new MeetingRef(44L, MeetingType.REGULAR, 3);
        WebNotification notification =
                WebNotification.deliver(
                        10L,
                        "m44",
                        5L,
                        STUDY,
                        new WebNotificationPayload.RetroOpened(meeting, DELIVER.plusSeconds(3600)),
                        null,
                        DELIVER);

        assertThat(notification.action().target().meetingId()).isEqualTo(44L);
        assertThat(notification.action().target().studyGroupId()).isEqualTo(2L);
    }

    @Test
    @DisplayName("payload 에는 대상 줄과 유형별 사실만 있고 이메일·링크 같은 키가 없다")
    void payloadHasOnlyDeclaredKeys() {
        WebNotification notification = notice();

        assertThat(notification.getPayload()).containsOnlyKeys("subject", "noticeId");
        assertThat(notification.subject()).doesNotContainKeys("email", "nickname", "url");
    }
}
