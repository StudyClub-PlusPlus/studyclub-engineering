package com.studyclub.domain.calendar;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CalendarConnectionRepository extends JpaRepository<CalendarConnection, Long> {

    Optional<CalendarConnection> findByAccountId(Long accountId);

    Collection<CalendarConnection> findByStatusIn(
            Collection<CalendarConnectionStoredStatus> statuses);

    List<CalendarConnection> findByAccountIdInAndStatusIn(
            Collection<Long> accountIds, Collection<CalendarConnectionStoredStatus> statuses);
}
