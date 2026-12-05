package com.studyclub.api.calendar;

import com.studyclub.domain.calendar.CalendarConnection;
import com.studyclub.domain.calendar.CalendarConnectionStoredStatus;
import jakarta.persistence.EntityManager;
import java.time.Instant;
import org.springframework.stereotype.Component;

@Component
public class CalendarConnectionMutator {

    private final EntityManager entityManager;

    public CalendarConnectionMutator(EntityManager entityManager) {
        this.entityManager = entityManager;
    }

    public int markDisconnecting(long id, CalendarConnectionStoredStatus expected) {
        return entityManager
                .createQuery(
                        """
                        update CalendarConnection c
                           set c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.DISCONNECTING,
                               c.disconnectingSince = :now
                         where c.id = :id and c.status = :expected
                        """)
                .setParameter("id", id)
                .setParameter("expected", expected)
                .setParameter("now", Instant.now())
                .executeUpdate();
    }

    public int finishDisconnected(long id) {
        return entityManager
                .createQuery(
                        """
                        update CalendarConnection c
                           set c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.DISCONNECTED,
                               c.disconnectedAt = :now,
                               c.disconnectingSince = null,
                               c.refreshTokenEnc = null,
                               c.encKeyId = null,
                               c.googleEmail = null
                         where c.id = :id
                           and c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.DISCONNECTING
                        """)
                .setParameter("id", id)
                .setParameter("now", Instant.now())
                .executeUpdate();
    }

    public int markDisconnectUnconfirmed(long id) {
        return entityManager
                .createQuery(
                        """
                        update CalendarConnection c
                           set c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.DISCONNECT_UNCONFIRMED,
                               c.disconnectingSince = null
                         where c.id = :id
                           and c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.DISCONNECTING
                        """)
                .setParameter("id", id)
                .executeUpdate();
    }

    public int markConnected(long id, Instant connectStartedAt, Instant now) {
        return entityManager
                .createQuery(
                        """
                        update CalendarConnection c
                           set c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.CONNECTED,
                               c.connectedAt = :now,
                               c.connectCount = c.connectCount + 1,
                               c.lastErrorCode = null
                         where c.id = :id
                           and c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.PENDING
                           and c.connectStartedAt = :startedAt
                        """)
                .setParameter("id", id)
                .setParameter("startedAt", connectStartedAt)
                .setParameter("now", now)
                .executeUpdate();
    }

    public int markFailed(long id, Instant connectStartedAt, String errorCode) {
        return entityManager
                .createQuery(
                        """
                        update CalendarConnection c
                           set c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.FAILED,
                               c.refreshTokenEnc = null,
                               c.encKeyId = null,
                               c.googleEmail = null,
                               c.lastErrorCode = :errorCode
                         where c.id = :id
                           and c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.PENDING
                           and c.connectStartedAt = :startedAt
                        """)
                .setParameter("id", id)
                .setParameter("startedAt", connectStartedAt)
                .setParameter("errorCode", errorCode)
                .executeUpdate();
    }

    public int markRevoked(long id) {
        return entityManager
                .createQuery(
                        """
                        update CalendarConnection c
                           set c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.REVOKED,
                               c.refreshTokenEnc = null,
                               c.encKeyId = null,
                               c.googleEmail = null
                         where c.id = :id
                           and c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.CONNECTED
                        """)
                .setParameter("id", id)
                .executeUpdate();
    }

    public int saveCalendarIdIfPending(
            long id, Instant connectStartedAt, String calendarId, Instant now) {
        return entityManager
                .createQuery(
                        """
                        update CalendarConnection c
                           set c.calendarId = :calendarId,
                               c.calendarCreatingSince = null
                         where c.id = :id
                           and c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.PENDING
                           and c.connectStartedAt = :startedAt
                        """)
                .setParameter("id", id)
                .setParameter("calendarId", calendarId)
                .setParameter("startedAt", connectStartedAt)
                .setParameter("now", now)
                .executeUpdate();
    }

    public int tryAcquireCalendarCreate(long id, Instant connectStartedAt, Instant now) {
        return entityManager
                .createQuery(
                        """
                        update CalendarConnection c
                           set c.calendarCreatingSince = :now
                         where c.id = :id
                           and c.status = com.studyclub.domain.calendar.CalendarConnectionStoredStatus.PENDING
                           and c.connectStartedAt = :startedAt
                           and c.calendarId is null
                           and (c.calendarCreatingSince is null
                                or c.calendarCreatingSince < :expiredBefore)
                        """)
                .setParameter("id", id)
                .setParameter("startedAt", connectStartedAt)
                .setParameter("now", now)
                .setParameter("expiredBefore", now.minus(CalendarConnection.CALENDAR_CREATE_LEASE))
                .executeUpdate();
    }
}
