package com.studyclub.api.calendar;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.calendar.CalendarConnection;
import com.studyclub.domain.calendar.CalendarConnectionRepository;
import com.studyclub.domain.calendar.CalendarConnectionStoredStatus;
import com.studyclub.domain.calendar.CalendarEventLinkRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import java.time.Instant;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 연동 상태를 바꾸는 저장. 메서드 하나가 짧은 트랜잭션 하나이고, Google 호출은 이 밖에서 한다. 모두 읽은 상태 조건부 갱신이라 영향 행이 0 이면 다른 작업이 먼저
 * 바꾼 것이다 (specs/calendar 결정 17).
 */
@Component
@Transactional
public class CalendarConnectionMutator {

    private static final String SAME_ATTEMPT =
            "c.id = :id and c.status = :status and c.connectStartedAt = :startedAt";

    private final EntityManager entityManager;
    private final CalendarConnectionRepository connectionRepository;
    private final CalendarEventLinkRepository linkRepository;

    public CalendarConnectionMutator(
            EntityManager entityManager,
            CalendarConnectionRepository connectionRepository,
            CalendarEventLinkRepository linkRepository) {
        this.entityManager = entityManager;
        this.connectionRepository = connectionRepository;
        this.linkRepository = linkRepository;
    }

    /** 연동하기 때 읽은 행. 행이 없었으면 id · status 가 null. */
    record ConnectBase(
            long accountId,
            Long id,
            CalendarConnectionStoredStatus status,
            String googleSubject,
            Instant connectedAt,
            Instant connectStartedAt) {

        static ConnectBase of(long accountId, CalendarConnection connection) {
            if (connection == null) {
                return new ConnectBase(accountId, null, null, null, null, null);
            }
            return new ConnectBase(
                    accountId,
                    connection.getId(),
                    connection.getStatus(),
                    connection.getGoogleSubject(),
                    connection.getConnectedAt(),
                    connection.getConnectStartedAt());
        }

        boolean switchesAccount(String subject) {
            return googleSubject != null && !googleSubject.equals(subject);
        }

        boolean reconnects(String subject) {
            return connectedAt != null && googleSubject != null && googleSubject.equals(subject);
        }
    }

    record ConnectGrant(String subject, String email, byte[] refreshTokenEnc, String encKeyId) {}

    /**
     * 연동 접수: 토큰 · 계정 · {@code PENDING} · 시도 식별자를 한 번에 저장하고, 다른 Google 계정이면 같은 트랜잭션에서 옛 캘린더 ID 와 대응
     * 기록을 비운다. 행이 없었으면 만든다 — 동시에 만든 요청과 겹치면 {@code DataIntegrityViolationException}. 읽은 상태가 그 사이
     * 바뀌었으면 409 {@code CALENDAR_OPERATION_IN_PROGRESS}.
     *
     * @return 연동 행 ID
     */
    public long startConnect(ConnectBase base, ConnectGrant grant, Instant startedAt) {
        if (base.id() == null) {
            return connectionRepository
                    .saveAndFlush(
                            CalendarConnection.builder()
                                    .accountId(base.accountId())
                                    .status(CalendarConnectionStoredStatus.PENDING)
                                    .googleSubject(grant.subject())
                                    .googleEmail(grant.email())
                                    .refreshTokenEnc(grant.refreshTokenEnc())
                                    .encKeyId(grant.encKeyId())
                                    .connectStartedAt(startedAt)
                                    .connectCount(0)
                                    .attemptReconnect(false)
                                    .build())
                    .getId();
        }
        boolean switched = base.switchesAccount(grant.subject());
        // 읽은 시도 식별자까지 조건에 건다: 그 사이 다른 계정으로 연동했다가 같은 상태로 돌아왔으면 switched 판정이 낡았다
        Query update =
                entityManager
                        .createQuery(
                                """
                                update CalendarConnection c
                                   set c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.PENDING,
                                       c.googleSubject = :subject,
                                       c.googleEmail = :email,
                                       c.refreshTokenEnc = :token,
                                       c.encKeyId = :keyId,
                                       c.connectStartedAt = :startedAt,
                                       c.attemptReconnect = :reconnect,
                                       c.disconnectingSince = null,
                                       c.calendarCreatingSince = null,
                                       c.lastErrorCode = null,
                                       c.updatedAt = :now
                                 where c.id = :id and c.status = :readStatus
                                   and %s
                                """
                                        .formatted(
                                                base.connectStartedAt() == null
                                                        ? "c.connectStartedAt is null"
                                                        : "c.connectStartedAt = :readStartedAt"))
                        .setParameter("subject", grant.subject())
                        .setParameter("email", grant.email())
                        .setParameter("token", grant.refreshTokenEnc())
                        .setParameter("keyId", grant.encKeyId())
                        .setParameter("startedAt", startedAt)
                        .setParameter("reconnect", base.reconnects(grant.subject()))
                        .setParameter("now", Instant.now())
                        .setParameter("id", base.id())
                        .setParameter("readStatus", base.status());
        if (base.connectStartedAt() != null) {
            update.setParameter("readStartedAt", base.connectStartedAt());
        }
        if (update.executeUpdate() == 0) {
            throw new BusinessException(ErrorCode.CALENDAR_OPERATION_IN_PROGRESS);
        }
        if (switched) {
            entityManager
                    .createQuery(
                            """
                            update CalendarConnection c
                               set c.calendarId = null, c.updatedAt = :now
                             where c.id = :id
                            """)
                    .setParameter("id", base.id())
                    .setParameter("now", Instant.now())
                    .executeUpdate();
            linkRepository.deleteByCalendarConnectionId(base.id());
        }
        return base.id();
    }

    /** 해제 시작. {@code expected} 는 읽은 상태({@code CONNECTED} · {@code DISCONNECT_UNCONFIRMED}). */
    public int markDisconnecting(long id, CalendarConnectionStoredStatus expected, Instant now) {
        return entityManager
                .createQuery(
                        """
                        update CalendarConnection c
                           set c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.DISCONNECTING,
                               c.disconnectingSince = :now,
                               c.updatedAt = :now
                         where c.id = :id and c.status = :expected
                        """)
                .setParameter("id", id)
                .setParameter("expected", expected)
                .setParameter("now", now)
                .executeUpdate();
    }

    /**
     * 시작 시각이 읽은 값 그대로이고 2분을 넘긴 {@code DISCONNECTING} 만 {@code DISCONNECT_UNCONFIRMED} 로 바꾼다. 그 사이
     * 끝났거나 다시 시작된 해제는 덮지 않는다.
     */
    public int expireStaleDisconnecting(long id, Instant disconnectingSince, Instant now) {
        return entityManager
                .createQuery(
                        """
                        update CalendarConnection c
                           set c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.DISCONNECT_UNCONFIRMED,
                               c.disconnectingSince = null,
                               c.updatedAt = :now
                         where c.id = :id
                           and c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.DISCONNECTING
                           and c.disconnectingSince = :since
                           and c.disconnectingSince < :staleBefore
                        """)
                .setParameter("id", id)
                .setParameter("now", Instant.now())
                .setParameter("since", disconnectingSince)
                .setParameter("staleBefore", now.minus(CalendarConnection.STALE_DISCONNECTING))
                .executeUpdate();
    }

    /** 자기 해제 시도({@code disconnectingSince} 가 시작 때 저장한 값)만 마무리한다. 2분 넘게 늦은 옛 해제가 새 해제를 덮지 않게. */
    public int finishDisconnected(long id, Instant disconnectingSince, Instant now) {
        return entityManager
                .createQuery(
                        """
                        update CalendarConnection c
                           set c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.DISCONNECTED,
                               c.disconnectedAt = :now,
                               c.disconnectingSince = null,
                               c.calendarCreatingSince = null,
                               c.refreshTokenEnc = null,
                               c.encKeyId = null,
                               c.googleEmail = null,
                               c.updatedAt = :now
                         where c.id = :id
                           and c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.DISCONNECTING
                           and c.disconnectingSince = :since
                        """)
                .setParameter("id", id)
                .setParameter("since", disconnectingSince)
                .setParameter("now", now)
                .executeUpdate();
    }

    public int markDisconnectUnconfirmed(long id, Instant disconnectingSince) {
        return entityManager
                .createQuery(
                        """
                        update CalendarConnection c
                           set c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.DISCONNECT_UNCONFIRMED,
                               c.disconnectingSince = null,
                               c.updatedAt = :now
                         where c.id = :id
                           and c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.DISCONNECTING
                           and c.disconnectingSince = :since
                        """)
                .setParameter("id", id)
                .setParameter("since", disconnectingSince)
                .setParameter("now", Instant.now())
                .executeUpdate();
    }

    public int markConnected(CalendarAttempt attempt, Instant now) {
        return attempt(
                        """
                        update CalendarConnection c
                           set c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.CONNECTED,
                               c.connectedAt = :now,
                               c.lastSyncedAt = :now,
                               c.connectCount = c.connectCount + 1,
                               c.lastErrorCode = null,
                               c.updatedAt = :updatedAt
                         where %s
                        """,
                        attempt)
                .setParameter("now", now)
                .executeUpdate();
    }

    /** {@code PENDING} 시도만 끝낸다. 토큰을 지우고, 만든 캘린더와 대응 기록은 「다시 시도」의 재사용을 위해 남긴다 (결정 19). */
    public int markFailed(CalendarAttempt attempt, String errorCode) {
        if (!attempt.pending()) {
            return 0;
        }
        return attempt(
                        """
                        update CalendarConnection c
                           set c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.FAILED,
                               c.refreshTokenEnc = null,
                               c.encKeyId = null,
                               c.googleEmail = null,
                               c.calendarCreatingSince = null,
                               c.lastErrorCode = :errorCode,
                               c.updatedAt = :updatedAt
                         where %s
                        """,
                        attempt)
                .setParameter("errorCode", errorCode)
                .executeUpdate();
    }

    /** 이 시도({@code CONNECTED})가 받은 invalid_grant 만 반영한다 — 해제 · 재연동 뒤 늦게 온 옛 작업의 오류가 새 연동을 끊지 않게. */
    public int markRevoked(CalendarAttempt attempt) {
        if (attempt.status() != CalendarConnectionStoredStatus.CONNECTED) {
            return 0;
        }
        return attempt(
                        """
                        update CalendarConnection c
                           set c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.REVOKED,
                               c.refreshTokenEnc = null,
                               c.encKeyId = null,
                               c.googleEmail = null,
                               c.calendarCreatingSince = null,
                               c.updatedAt = :updatedAt
                         where %s
                        """,
                        attempt)
                .executeUpdate();
    }

    public int markSynced(CalendarAttempt attempt, Instant now) {
        return attempt(
                        """
                        update CalendarConnection c
                           set c.lastSyncedAt = :now, c.lastErrorCode = null, c.updatedAt = :updatedAt
                         where %s
                        """,
                        attempt)
                .setParameter("now", now)
                .executeUpdate();
    }

    public int recordError(CalendarAttempt attempt, String errorCode) {
        return attempt(
                        """
                        update CalendarConnection c
                           set c.lastErrorCode = :errorCode, c.updatedAt = :updatedAt
                         where %s
                        """,
                        attempt)
                .setParameter("errorCode", errorCode)
                .executeUpdate();
    }

    /** 캘린더가 없는 연동의 생성을 선점한다 (결정 24). 다른 작업이 2분 안에 선점했으면 0. */
    public int acquireCalendarCreate(CalendarAttempt attempt, Instant now) {
        return attempt(
                        """
                        update CalendarConnection c
                           set c.calendarCreatingSince = :now, c.updatedAt = :updatedAt
                         where %s
                           and c.calendarId is null
                           and (c.calendarCreatingSince is null or c.calendarCreatingSince < :expiredBefore)
                        """,
                        attempt)
                .setParameter("now", now)
                .setParameter("expiredBefore", now.minus(CalendarConnection.CALENDAR_CREATE_LEASE))
                .executeUpdate();
    }

    /**
     * 지워진 캘린더의 재생성을 선점한다: 옛 {@code CALENDAR_ID} 를 비우는 것과 선점을 한 조건부 갱신으로 하고, 이긴 작업만 대응 기록을 비운다 (결정
     * 21 · 24).
     */
    public boolean resetMissingCalendar(
            CalendarAttempt attempt, String missingCalendarId, Instant now) {
        int updated =
                attempt(
                                """
                                update CalendarConnection c
                                   set c.calendarId = null, c.calendarCreatingSince = :now,
                                       c.updatedAt = :updatedAt
                                 where %s
                                   and c.calendarId = :missing
                                   and (c.calendarCreatingSince is null or c.calendarCreatingSince < :expiredBefore)
                                """,
                                attempt)
                        .setParameter("now", now)
                        .setParameter("missing", missingCalendarId)
                        .setParameter(
                                "expiredBefore",
                                now.minus(CalendarConnection.CALENDAR_CREATE_LEASE))
                        .executeUpdate();
        if (updated == 0) {
            return false;
        }
        linkRepository.deleteByCalendarConnectionId(attempt.connectionId());
        return true;
    }

    /** {@code calendars.insert} 응답의 ID 를 저장하고 선점을 푼다 (결정 22). */
    public int saveCalendarId(CalendarAttempt attempt, String calendarId) {
        return attempt(
                        """
                        update CalendarConnection c
                           set c.calendarId = :calendarId, c.calendarCreatingSince = null,
                               c.updatedAt = :updatedAt
                         where %s
                           and c.calendarId is null
                        """,
                        attempt)
                .setParameter("calendarId", calendarId)
                .executeUpdate();
    }

    /**
     * 일정 대응을 한 문장({@code INSERT … SELECT})으로 저장한다: 시도가 그대로이고 아직 대응이 없을 때만. 동시에 같은 회차를 넣은 작업과 겹치면 유일
     * 제약 위반.
     */
    public int insertLink(
            CalendarAttempt attempt,
            long meetingId,
            String googleEventId,
            String syncHash,
            Instant startsAt,
            Instant now) {
        return entityManager
                .createNativeQuery(
                        """
                        insert into CALENDAR_EVENT_LINK
                            (CALENDAR_CONNECTION_ID, STUDY_MEETING_ID, GOOGLE_EVENT_ID, SYNC_HASH, STARTS_AT,
                             CREATED_AT, UPDATED_AT)
                        select c.ID, :meetingId, :eventId, :hash, :startsAt, :now, :now
                          from CALENDAR_CONNECTION c
                         where c.ID = :id and c.STATUS = :status and c.CONNECT_STARTED_AT = :startedAt
                           and not exists (select 1 from CALENDAR_EVENT_LINK l
                                            where l.CALENDAR_CONNECTION_ID = c.ID
                                              and l.STUDY_MEETING_ID = :meetingId)
                        """)
                .setParameter("meetingId", meetingId)
                .setParameter("eventId", googleEventId)
                .setParameter("hash", syncHash)
                .setParameter("startsAt", startsAt)
                .setParameter("now", now)
                .setParameter("id", attempt.connectionId())
                .setParameter("status", attempt.status().name())
                .setParameter("startedAt", attempt.startedAt())
                .executeUpdate();
    }

    /** 일정을 다시 만들며 ID 가 바뀌었을 수 있어 Google 일정 ID 도 함께 저장한다. */
    public int updateLink(
            CalendarAttempt attempt,
            long linkId,
            String googleEventId,
            String syncHash,
            Instant startsAt) {
        return attempt(
                        """
                        update CalendarEventLink l
                           set l.googleEventId = :eventId, l.syncHash = :hash, l.startsAt = :startsAt,
                               l.updatedAt = :updatedAt
                         where l.id = :linkId
                           and exists (select 1 from CalendarConnection c where %s)
                        """,
                        attempt)
                .setParameter("eventId", googleEventId)
                .setParameter("hash", syncHash)
                .setParameter("startsAt", startsAt)
                .setParameter("linkId", linkId)
                .executeUpdate();
    }

    public int deleteLink(CalendarAttempt attempt, long linkId) {
        return attempt(
                        """
                        delete from CalendarEventLink l
                         where l.id = :linkId
                           and exists (select 1 from CalendarConnection c where %s)
                        """,
                        attempt)
                .setParameter("linkId", linkId)
                .executeUpdate();
    }

    @Transactional(readOnly = true)
    public boolean isCurrent(CalendarAttempt attempt) {
        Long count =
                entityManager
                        .createQuery(
                                "select count(c) from CalendarConnection c where " + SAME_ATTEMPT,
                                Long.class)
                        .setParameter("id", attempt.connectionId())
                        .setParameter("status", attempt.status())
                        .setParameter("startedAt", attempt.startedAt())
                        .getSingleResult();
        return count > 0;
    }

    /**
     * 같은 시도 조건을 건 문장. JPQL 일괄 갱신에는 {@code @LastModifiedDate} 가 돌지 않아 {@code :updatedAt} 이 있으면 지금
     * 시각으로 채운다.
     */
    private Query attempt(String jpql, CalendarAttempt attempt) {
        String statement = jpql.formatted(SAME_ATTEMPT);
        Query query =
                entityManager
                        .createQuery(statement)
                        .setParameter("id", attempt.connectionId())
                        .setParameter("status", attempt.status())
                        .setParameter("startedAt", attempt.startedAt());
        if (statement.contains(":updatedAt")) {
            query.setParameter("updatedAt", Instant.now());
        }
        return query;
    }
}
