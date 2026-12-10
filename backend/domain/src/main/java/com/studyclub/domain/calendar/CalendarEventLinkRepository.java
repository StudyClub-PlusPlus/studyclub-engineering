package com.studyclub.domain.calendar;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CalendarEventLinkRepository extends JpaRepository<CalendarEventLink, Long> {

    List<CalendarEventLink> findByCalendarConnectionId(Long calendarConnectionId);

    boolean existsByCalendarConnectionIdAndStudyMeetingId(
            Long calendarConnectionId, Long studyMeetingId);

    // clearAutomatically 를 두지 않는다 — 탈퇴처럼 같은 트랜잭션에서 앞서 읽은 계정 · 연동 엔티티가 detach 된다
    @Modifying(flushAutomatically = true)
    @Query("delete from CalendarEventLink l where l.calendarConnection.id = :connectionId")
    int deleteByCalendarConnectionId(@Param("connectionId") Long connectionId);
}
