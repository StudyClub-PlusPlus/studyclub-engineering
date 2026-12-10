package com.studyclub.domain.webnotification;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface WebNotificationDispatchRepository
        extends JpaRepository<WebNotificationDispatch, Long> {

    /** 회원 탈퇴 — 전달 대기 중인 이 계정 몫의 수신자 행. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("DELETE FROM WebNotificationDispatchRecipient r WHERE r.accountId = :accountId")
    int deleteRecipientsOfAccount(@Param("accountId") Long accountId);

    /**
     * 일일 정리 — 끝난 발생 건 후보. {@code DONE}·{@code CANCELLED} 는 {@code doneBefore}, {@code FAILED} 는
     * {@code failedBefore} 이전.
     */
    @Query(
            """
            SELECT d.id FROM WebNotificationDispatch d
            WHERE d.id > :afterId
              AND ((d.status IN (com.studyclub.domain.webnotification.DispatchStatus.DONE,
                                 com.studyclub.domain.webnotification.DispatchStatus.CANCELLED)
                    AND d.updatedAt <= :doneBefore)
                   OR (d.status = com.studyclub.domain.webnotification.DispatchStatus.FAILED
                       AND d.updatedAt <= :failedBefore))
            ORDER BY d.id
            """)
    List<Long> findCleanupIds(
            @Param("doneBefore") Instant doneBefore,
            @Param("failedBefore") Instant failedBefore,
            @Param("afterId") long afterId,
            Pageable pageable);

    /** 수신자 행은 FK cascade 로 함께 지워진다. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("DELETE FROM WebNotificationDispatch d WHERE d.id IN :ids")
    int deleteByIds(@Param("ids") Collection<Long> ids);

    boolean existsByTypeAndSourceKey(WebNotificationType type, String sourceKey);

    /** 폴러 후보 — 수신자를 발생 시점에 고정한 건만(예약형은 이 코드가 다루지 않는다). 오래된 순. */
    @Query(
            """
            SELECT d.id FROM WebNotificationDispatch d
            WHERE d.status = com.studyclub.domain.webnotification.DispatchStatus.PENDING
              AND d.recipientMode = com.studyclub.domain.webnotification.RecipientMode.FIXED
              AND d.nextAttemptAt <= :now
            ORDER BY d.nextAttemptAt, d.id
            """)
    List<Long> findDueIds(@Param("now") Instant now, Pageable pageable);

    /** 선점 — 조건부 UPDATE 라 같은 건을 두 곳에서 동시에 집지 못한다. 선점이 {@code expiredBefore} 이전이면 만료로 본다. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(
            """
            UPDATE WebNotificationDispatch d SET d.lockedAt = :now
            WHERE d.id = :id
              AND d.status = com.studyclub.domain.webnotification.DispatchStatus.PENDING
              AND d.recipientMode = com.studyclub.domain.webnotification.RecipientMode.FIXED
              AND d.nextAttemptAt <= :now
              AND (d.lockedAt IS NULL OR d.lockedAt <= :expiredBefore)
            """)
    int claim(
            @Param("id") Long id,
            @Param("now") Instant now,
            @Param("expiredBefore") Instant expiredBefore);
}
