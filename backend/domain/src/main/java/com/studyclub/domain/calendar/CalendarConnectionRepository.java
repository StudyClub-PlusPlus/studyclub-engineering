package com.studyclub.domain.calendar;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CalendarConnectionRepository extends JpaRepository<CalendarConnection, Long> {

    Optional<CalendarConnection> findByAccountId(Long accountId);

    /**
     * 탈퇴 전용. 대응 기록 저장({@code INSERT … SELECT})이 연동 행을 읽어 잠그므로, 먼저 쓰기 잠금을 잡으면 탈퇴가 커밋될 때까지 새 대응이 끼어들지
     * 못한다 — 끼어들면 연동 행 삭제가 외래키에 걸린다.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from CalendarConnection c where c.accountId = :accountId")
    Optional<CalendarConnection> findByAccountIdForUpdate(@Param("accountId") Long accountId);

    Collection<CalendarConnection> findByStatusIn(
            Collection<CalendarConnectionStoredStatus> statuses);

    List<CalendarConnection> findByAccountIdInAndStatusIn(
            Collection<Long> accountIds, Collection<CalendarConnectionStoredStatus> statuses);
}
