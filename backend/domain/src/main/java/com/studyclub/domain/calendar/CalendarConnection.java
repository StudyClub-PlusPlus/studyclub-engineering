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

    public boolean blocksNewAuthorization(Instant now) {
        CalendarConnectionViewStatus view = statusView(now);
        return view == CalendarConnectionViewStatus.CONNECTED
                || view == CalendarConnectionViewStatus.PENDING
                || view == CalendarConnectionViewStatus.DISCONNECTING
                || view == CalendarConnectionViewStatus.DISCONNECT_UNCONFIRMED;
    }

    public boolean canAcceptConnect(Instant now) {
        if (status == null || status == CalendarConnectionStoredStatus.DISCONNECTED) {
            return true;
        }
        return status == CalendarConnectionStoredStatus.REVOKED
                || status == CalendarConnectionStoredStatus.FAILED;
    }

    public void assertCanStartAuthorization(Instant now) {
        CalendarConnectionViewStatus view = statusView(now);
        if (view == CalendarConnectionViewStatus.CONNECTED) {
            throw new BusinessException(ErrorCode.CALENDAR_ALREADY_CONNECTED);
        }
        if (blocksNewAuthorization(now)) {
            throw new BusinessException(ErrorCode.CALENDAR_OPERATION_IN_PROGRESS);
        }
    }

    public boolean reconnectedWith(String newGoogleSubject) {
        return connectedAt != null
                && googleSubject != null
                && googleSubject.equals(newGoogleSubject);
    }

    public void applyPendingConnect(
            String subject,
            String email,
            byte[] refreshEnc,
            String keyId,
            Instant startedAt,
            boolean attemptReconnect,
            boolean switchedAccount) {
        this.googleSubject = subject;
        this.googleEmail = email;
        this.refreshTokenEnc = refreshEnc;
        this.encKeyId = keyId;
        this.connectStartedAt = startedAt;
        this.attemptReconnect = attemptReconnect;
        this.status = CalendarConnectionStoredStatus.PENDING;
        this.disconnectingSince = null;
        if (switchedAccount) {
            this.calendarId = null;
        }
    }

    public void clearCalendarId() {
        this.calendarId = null;
        this.calendarCreatingSince = null;
    }

    public void assignCalendarId(String calendarId) {
        this.calendarId = calendarId;
        this.calendarCreatingSince = null;
    }
}
