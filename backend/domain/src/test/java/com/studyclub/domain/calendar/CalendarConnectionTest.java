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

    @Test
    @DisplayName("CONNECTED 면 authorization 은 CALENDAR_ALREADY_CONNECTED")
    void blockAuthorizationWhenConnected() {
        var c = connection(CalendarConnectionStoredStatus.CONNECTED, Instant.EPOCH, null);
        assertThatThrownBy(() -> c.assertCanStartAuthorization(Instant.now()))
                .isInstanceOf(BusinessException.class)
                .extracting(e -> ((BusinessException) e).errorCode())
                .isEqualTo(ErrorCode.CALENDAR_ALREADY_CONNECTED);
    }

    @Test
    @DisplayName("PENDING 면 authorization 은 CALENDAR_OPERATION_IN_PROGRESS")
    void blockAuthorizationWhenPending() {
        var c = connection(CalendarConnectionStoredStatus.PENDING, null, null);
        assertThatThrownBy(() -> c.assertCanStartAuthorization(Instant.now()))
                .isInstanceOf(BusinessException.class)
                .extracting(e -> ((BusinessException) e).errorCode())
                .isEqualTo(ErrorCode.CALENDAR_OPERATION_IN_PROGRESS);
    }
}
