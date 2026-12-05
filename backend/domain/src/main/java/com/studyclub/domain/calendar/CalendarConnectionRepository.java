package com.studyclub.domain.calendar;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CalendarConnectionRepository extends JpaRepository<CalendarConnection, Long> {

    Optional<CalendarConnection> findByAccountId(Long accountId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from CalendarConnection c where c.accountId = :accountId")
    Optional<CalendarConnection> findByAccountIdForUpdate(@Param("accountId") Long accountId);

    Collection<CalendarConnection> findByStatusIn(
            Collection<CalendarConnectionStoredStatus> statuses);
}
