package com.studyclub.domain.event.registration;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.domain.event.ChannelDraft;
import com.studyclub.domain.event.ClubEvent;
import com.studyclub.domain.event.EventChannel;
import com.studyclub.domain.event.EventConfirmation;
import com.studyclub.domain.event.EventDraft;
import com.studyclub.domain.event.EventStatus;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 행사 한 건 「구글 캘린더에 추가」 버튼 (specs/calendar §행사 한 건 저장). */
class ClubEventApplicationCanAddToCalendarTest {

    private static final Instant STARTS = Instant.parse("2026-12-20T10:00:00Z");
    private static final Instant ENDS = Instant.parse("2026-12-20T13:00:00Z");
    private static final Instant BEFORE = STARTS.minus(Duration.ofDays(1));

    private static ClubEvent event(Instant endsAt) {
        EventDraft draft =
                new EventDraft(
                        "연말 밋업",
                        "한 줄 소개",
                        "소개",
                        "Asia/Seoul",
                        STARTS,
                        endsAt,
                        STARTS.minus(Duration.ofDays(2)),
                        EventConfirmation.REVIEW,
                        List.of(ChannelDraft.online(10, null)),
                        List.of());
        return ClubEvent.publish(draft, 1L, "key", STARTS.minus(Duration.ofDays(3)));
    }

    private static ClubEventRegistration registration(EventConfirmation confirmation) {
        return ClubEventRegistration.submit(
                1L, 2L, EventChannel.ONLINE, confirmation, "Asia/Seoul", List.of(), Map.of(), "k");
    }

    @Test
    @DisplayName("참가 확정이고 취소 · 종료 전이면 보인다")
    void confirmedBeforeEnd() {
        assertThat(
                        ClubEventApplication.canAddToCalendar(
                                event(ENDS), registration(EventConfirmation.AUTO), BEFORE))
                .isTrue();
    }

    @Test
    @DisplayName("신청이 없거나 확인 대기 · 취소면 안 보인다 — 참가가 확정된 일정만 저장한다")
    void notConfirmed() {
        ClubEventRegistration cancelled = registration(EventConfirmation.AUTO);
        cancelled.cancelBySelf(BEFORE);

        assertThat(ClubEventApplication.canAddToCalendar(event(ENDS), null, BEFORE)).isFalse();
        assertThat(
                        ClubEventApplication.canAddToCalendar(
                                event(ENDS), registration(EventConfirmation.REVIEW), BEFORE))
                .isFalse();
        assertThat(ClubEventApplication.canAddToCalendar(event(ENDS), cancelled, BEFORE)).isFalse();
    }

    @Test
    @DisplayName("행사가 취소되면 안 보인다")
    void eventCancelled() {
        ClubEvent event = event(ENDS);
        event.changeStatus(EventStatus.CANCELLED, event.getVersion(), BEFORE);

        assertThat(
                        ClubEventApplication.canAddToCalendar(
                                event, registration(EventConfirmation.AUTO), BEFORE))
                .isFalse();
    }

    @Test
    @DisplayName("종료 시각이 되면 안 보인다 (경계: 종료 1초 전은 보임)")
    void endBoundary() {
        ClubEventRegistration confirmed = registration(EventConfirmation.AUTO);

        assertThat(
                        ClubEventApplication.canAddToCalendar(
                                event(ENDS), confirmed, ENDS.minusSeconds(1)))
                .isTrue();
        assertThat(ClubEventApplication.canAddToCalendar(event(ENDS), confirmed, ENDS)).isFalse();
    }

    @Test
    @DisplayName("종료 시각이 없으면 행사 시간대에서 시작일 다음 날 00:00 이 종료다")
    void noEndUsesNextMidnight() {
        ClubEventRegistration confirmed = registration(EventConfirmation.AUTO);
        // 2026-12-20 19:00 KST 시작 → 12-21 00:00 KST = 12-20 15:00Z
        Instant midnight = Instant.parse("2026-12-20T15:00:00Z");

        assertThat(
                        ClubEventApplication.canAddToCalendar(
                                event(null), confirmed, midnight.minusSeconds(1)))
                .isTrue();
        assertThat(ClubEventApplication.canAddToCalendar(event(null), confirmed, midnight))
                .isFalse();
    }
}
