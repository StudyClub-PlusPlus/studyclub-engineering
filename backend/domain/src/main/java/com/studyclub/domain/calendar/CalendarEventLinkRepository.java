package com.studyclub.domain.calendar;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CalendarEventLinkRepository extends JpaRepository<CalendarEventLink, Long> {

    List<CalendarEventLink> findByCalendarConnectionId(Long calendarConnectionId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from CalendarEventLink l where l.calendarConnection.id = :connectionId")
    void deleteByCalendarConnectionId(@Param("connectionId") Long connectionId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    void deleteByCalendarConnectionIdAndStudyMeetingId(
            Long calendarConnectionId, Long studyMeetingId);
}
