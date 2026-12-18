package com.studyclub.domain.webnotification;

import java.time.Instant;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface WebNotificationReadAllRepository
        extends JpaRepository<WebNotificationReadAll, Long> {

    Optional<WebNotificationReadAll> findByAccountIdAndIdempotencyKey(
            Long accountId, String idempotencyKey);

    /** 회원 탈퇴. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("DELETE FROM WebNotificationReadAll r WHERE r.accountId = :accountId")
    int deleteAllByAccount(@Param("accountId") Long accountId);

    /** 일일 정리 — 하루 지난 범위 행. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("DELETE FROM WebNotificationReadAll r WHERE r.createdAt <= :before")
    int deleteCreatedBefore(@Param("before") Instant before);
}
