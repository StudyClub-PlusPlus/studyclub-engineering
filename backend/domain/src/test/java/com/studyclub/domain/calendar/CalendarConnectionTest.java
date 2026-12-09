package com.studyclub.domain.calendar;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import java.time.Instant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class CalendarConnectionTest {

    private static CalendarConnection connection(
            CalendarConnectionStoredStatus status,
            Instant connectedAt,
            Instant disconnectingSince) {
        return CalendarConnection.builder()
                .accountId(1L)
                .status(status)
                .connectCount(0)
                .attemptReconnect(false)
                .connectedAt(connectedAt)
                .disconnectingSince(disconnectingSince)
                .build();
    }

    @Test
    @DisplayName("DISCONNECTED 는 NOT_CONNECTED 로 보이고 connect 만 가능")
    void disconnectedView() {
        var now = Instant.parse("2026-06-01T12:00:00Z");
        var c = connection(CalendarConnectionStoredStatus.DISCONNECTED, null, null);

        assertThat(c.statusView(now)).isEqualTo(CalendarConnectionViewStatus.NOT_CONNECTED);
        assertThat(c.previouslyConnected()).isFalse();
        assertThat(c.actions(now)).isEqualTo(new CalendarConnectionActions(true, false, false));
    }

    @Test
    @DisplayName("한 번 연동한 적이 있으면 previouslyConnected")
    void previouslyConnected() {
        var c = connection(CalendarConnectionStoredStatus.DISCONNECTED, Instant.EPOCH, null);
        assertThat(c.previouslyConnected()).isTrue();
    }

    @Test
    @DisplayName("REVOKED 는 connect, FAILED 는 retry")
    void revokedAndFailedActions() {
        var now = Instant.now();
        assertThat(
                        connection(CalendarConnectionStoredStatus.REVOKED, Instant.EPOCH, null)
                                .actions(now))
                .isEqualTo(new CalendarConnectionActions(true, false, false));
        assertThat(
                        connection(CalendarConnectionStoredStatus.FAILED, Instant.EPOCH, null)
                                .actions(now))
                .isEqualTo(new CalendarConnectionActions(false, true, false));
    }

    @Test
    @DisplayName("DISCONNECTING 이 2분 넘기면 화면은 DISCONNECT_UNCONFIRMED")
    void staleDisconnecting() {
        var now = Instant.parse("2026-06-01T12:05:00Z");
        var since = Instant.parse("2026-06-01T12:00:00Z");
        var c = connection(CalendarConnectionStoredStatus.DISCONNECTING, Instant.EPOCH, since);

        assertThat(c.statusView(now))
                .isEqualTo(CalendarConnectionViewStatus.DISCONNECT_UNCONFIRMED);
        assertThat(c.actions(now)).isEqualTo(new CalendarConnectionActions(false, false, true));
    }

    private static ErrorCode connectBlockedBy(CalendarConnection c, Instant now) {
        try {
            c.assertCanStartConnect(now);
            return null;
        } catch (BusinessException e) {
            return e.errorCode();
        }
    }

    @Test
    @DisplayName(
            "CONNECTED 면 새 인증 · 연동하기는 409 CALENDAR_ALREADY_CONNECTED — 진행 중(IN_PROGRESS)과 화면 안내가 다르다")
    void blockConnectWhenConnected() {
        var c = connection(CalendarConnectionStoredStatus.CONNECTED, Instant.EPOCH, null);
        assertThatThrownBy(() -> c.assertCanStartConnect(Instant.now()))
                .isInstanceOf(BusinessException.class)
                .extracting(e -> ((BusinessException) e).errorCode())
                .isEqualTo(ErrorCode.CALENDAR_ALREADY_CONNECTED);
    }

    @Test
    @DisplayName(
            "PENDING · DISCONNECTING · DISCONNECT_UNCONFIRMED(중단된 해제 포함)이면 409 CALENDAR_OPERATION_IN_PROGRESS — 해제 결과 확인 전에 새 연동을 막는다")
    void blockConnectWhileInProgress() {
        var now = Instant.parse("2026-06-01T12:05:00Z");
        var fresh = Instant.parse("2026-06-01T12:04:00Z");
        var stale = Instant.parse("2026-06-01T12:00:00Z");

        assertThat(
                        connectBlockedBy(
                                connection(CalendarConnectionStoredStatus.PENDING, null, null),
                                now))
                .isEqualTo(ErrorCode.CALENDAR_OPERATION_IN_PROGRESS);
        assertThat(
                        connectBlockedBy(
                                connection(
                                        CalendarConnectionStoredStatus.DISCONNECTING,
                                        Instant.EPOCH,
                                        fresh),
                                now))
                .isEqualTo(ErrorCode.CALENDAR_OPERATION_IN_PROGRESS);
        assertThat(
                        connectBlockedBy(
                                connection(
                                        CalendarConnectionStoredStatus.DISCONNECTING,
                                        Instant.EPOCH,
                                        stale),
                                now))
                .isEqualTo(ErrorCode.CALENDAR_OPERATION_IN_PROGRESS);
        assertThat(
                        connectBlockedBy(
                                connection(
                                        CalendarConnectionStoredStatus.DISCONNECT_UNCONFIRMED,
                                        Instant.EPOCH,
                                        null),
                                now))
                .isEqualTo(ErrorCode.CALENDAR_OPERATION_IN_PROGRESS);
    }

    @Test
    @DisplayName("행 없음과 같은 DISCONNECTED · REVOKED · FAILED 에서만 연동을 시작할 수 있다")
    void connectAllowed() {
        var now = Instant.now();
        for (var status :
                new CalendarConnectionStoredStatus[] {
                    CalendarConnectionStoredStatus.DISCONNECTED,
                    CalendarConnectionStoredStatus.REVOKED,
                    CalendarConnectionStoredStatus.FAILED
                }) {
            assertThat(connectBlockedBy(connection(status, Instant.EPOCH, null), now))
                    .as(status.name())
                    .isNull();
        }
    }

    @Test
    @DisplayName("2분 안의 DISCONNECTING 은 그대로 DISCONNECTING 이고 버튼이 없다 — 진행 중인 해제를 다시 시작하지 않게")
    void freshDisconnecting() {
        var now = Instant.parse("2026-06-01T12:01:00Z");
        var since = Instant.parse("2026-06-01T12:00:00Z");
        var c = connection(CalendarConnectionStoredStatus.DISCONNECTING, Instant.EPOCH, since);

        assertThat(c.statusView(now)).isEqualTo(CalendarConnectionViewStatus.DISCONNECTING);
        assertThat(c.actions(now)).isEqualTo(CalendarConnectionActions.none());
    }
}
