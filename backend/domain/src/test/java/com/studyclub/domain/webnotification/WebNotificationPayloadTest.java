package com.studyclub.domain.webnotification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.studyclub.domain.study.MeetingType;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class WebNotificationPayloadTest {

    @Test
    @DisplayName("회차 묶음은 회차 번호 순으로 저장되고 비어 있을 수 없다")
    void meetingsSortedAndNonEmpty() {
        var payload =
                new WebNotificationPayload.Meetings(
                        WebNotificationType.MEETINGS_ADDED,
                        List.of(
                                new MeetingRef(3L, MeetingType.REGULAR, 3),
                                new MeetingRef(1L, MeetingType.KICKOFF, 0)));

        assertThat(payload.meetings()).extracting(MeetingRef::meetingNumber).containsExactly(0, 3);
        assertThatThrownBy(
                        () ->
                                new WebNotificationPayload.Meetings(
                                        WebNotificationType.MEETINGS_ADDED, List.of()))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("킥오프는 번호 0, 정규 회차는 1 이상이어야 한다")
    void meetingNumberMatchesKind() {
        assertThatThrownBy(() -> new MeetingRef(1L, MeetingType.KICKOFF, 1))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new MeetingRef(1L, MeetingType.REGULAR, 0))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("킥오프에는 회고 안내를 만들 수 없다")
    void retroOnlyForRegular() {
        assertThatThrownBy(
                        () ->
                                new WebNotificationPayload.RetroOpened(
                                        new MeetingRef(1L, MeetingType.KICKOFF, 0), Instant.now()))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("행사 변경 항목은 중복을 없애고 정해진 순서로 저장한다")
    void changedFieldsNormalized() {
        var payload =
                new WebNotificationPayload.EventDetailsChanged(
                        List.of(
                                WebNotificationPayload.ChangedField.ONLINE_URL,
                                WebNotificationPayload.ChangedField.TIME,
                                WebNotificationPayload.ChangedField.TIME));

        assertThat(payload.facts().get("changedFields")).isEqualTo(List.of("TIME", "ONLINE_URL"));
    }

    @Test
    @DisplayName("모두 읽음 키는 UUID 형식만 받고 대문자는 소문자로 통일한다")
    void readAllKeyNormalized() {
        String key = UUID.randomUUID().toString();

        assertThat(WebNotificationReadAll.normalizeOrNull(key.toUpperCase())).isEqualTo(key);
        assertThat(WebNotificationReadAll.normalizeOrNull("not-a-uuid")).isNull();
        assertThat(WebNotificationReadAll.normalizeOrNull(null)).isNull();
    }
}
