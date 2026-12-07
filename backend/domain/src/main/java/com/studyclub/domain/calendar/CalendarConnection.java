package com.studyclub.domain.calendar;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.support.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Duration;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Entity
@Table(
        name = "CALENDAR_CONNECTION",
        uniqueConstraints =
                @UniqueConstraint(
                        name = "uk_calendar_connection_account",
                        columnNames = {"ACCOUNT_ID"}),
        indexes = {@Index(name = "idx_calendar_connection_status", columnList = "STATUS")})
@Getter
@Builder
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@AllArgsConstructor(access = AccessLevel.PRIVATE)
public class CalendarConnection extends BaseEntity {

    public static final Duration STALE_DISCONNECTING = Duration.ofMinutes(2);
    public static final Duration CALENDAR_CREATE_LEASE = Duration.ofMinutes(2);
    public static final Duration PENDING_TIMEOUT = Duration.ofHours(2);

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "ACCOUNT_ID", nullable = false)
    private Long accountId;

    @Enumerated(EnumType.STRING)
    @Column(name = "STATUS", nullable = false, length = 32)
    private CalendarConnectionStoredStatus status;

    @Column(name = "GOOGLE_SUBJECT", length = 255)
    private String googleSubject;

    @Column(name = "GOOGLE_EMAIL", length = 320)
    private String googleEmail;

    @Column(name = "CALENDAR_ID", length = 255)
    private String calendarId;

    @Column(name = "CALENDAR_CREATING_SINCE")
    private Instant calendarCreatingSince;

    @Column(name = "REFRESH_TOKEN_ENC", length = 1024)
    private byte[] refreshTokenEnc;

    @Column(name = "ENC_KEY_ID", length = 16)
    private String encKeyId;

    @Column(name = "CONNECTED_AT")
    private Instant connectedAt;

    @Column(name = "DISCONNECTED_AT")
    private Instant disconnectedAt;

    @Column(name = "CONNECT_COUNT", nullable = false)
    private int connectCount;

    @Column(name = "CONNECT_STARTED_AT")
    private Instant connectStartedAt;

    @Column(name = "ATTEMPT_RECONNECT", nullable = false)
    private boolean attemptReconnect;

    @Column(name = "DISCONNECTING_SINCE")
    private Instant disconnectingSince;

    @Column(name = "LAST_SYNCED_AT")
    private Instant lastSyncedAt;

    @Column(name = "LAST_ERROR_CODE", length = 40)
    private String lastErrorCode;

    public boolean previouslyConnected() {
        return connectedAt != null;
    }

    public CalendarConnectionViewStatus statusView(Instant now) {
        if (status == null || status == CalendarConnectionStoredStatus.DISCONNECTED) {
            return CalendarConnectionViewStatus.NOT_CONNECTED;
        }
        if (status == CalendarConnectionStoredStatus.DISCONNECTING
                && disconnectingSince != null
                && disconnectingSince.plus(STALE_DISCONNECTING).isBefore(now)) {
            return CalendarConnectionViewStatus.DISCONNECT_UNCONFIRMED;
        }
        return switch (status) {
            case PENDING -> CalendarConnectionViewStatus.PENDING;
            case CONNECTED -> CalendarConnectionViewStatus.CONNECTED;
            case REVOKED -> CalendarConnectionViewStatus.REVOKED;
            case FAILED -> CalendarConnectionViewStatus.FAILED;
            case DISCONNECTING -> CalendarConnectionViewStatus.DISCONNECTING;
            case DISCONNECT_UNCONFIRMED -> CalendarConnectionViewStatus.DISCONNECT_UNCONFIRMED;
            case DISCONNECTED -> CalendarConnectionViewStatus.NOT_CONNECTED;
        };
    }

    public CalendarConnectionActions actions(Instant now) {
        return switch (statusView(now)) {
            case NOT_CONNECTED, REVOKED -> new CalendarConnectionActions(true, false, false);
            case FAILED -> new CalendarConnectionActions(false, true, false);
            case CONNECTED, DISCONNECT_UNCONFIRMED ->
                    new CalendarConnectionActions(false, false, true);
            case PENDING, DISCONNECTING -> CalendarConnectionActions.none();
        };
    }

    /**
     * 새 인증 시작과 연동하기(콜백)가 같은 검사를 쓴다: {@code CONNECTED} 면 409 {@code CALENDAR_ALREADY_CONNECTED}, 진행
     * 중이거나 해제 결과를 확인해야 하면 409 {@code CALENDAR_OPERATION_IN_PROGRESS} (specs/calendar 결정 9).
     */
    public void assertCanStartConnect(Instant now) {
        switch (statusView(now)) {
            case CONNECTED -> throw new BusinessException(ErrorCode.CALENDAR_ALREADY_CONNECTED);
            case PENDING, DISCONNECTING, DISCONNECT_UNCONFIRMED ->
                    throw new BusinessException(ErrorCode.CALENDAR_OPERATION_IN_PROGRESS);
            case NOT_CONNECTED, REVOKED, FAILED -> {}
        }
    }
}
