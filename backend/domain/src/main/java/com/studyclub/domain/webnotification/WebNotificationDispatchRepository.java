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
     * 일일 정리 — {@code DONE} · {@code CANCELLED} 발생 건 후보. {@code (STATUS, UPDATED_AT, ID)} 인덱스 순서로
     * {@code (updatedAt, id)} 키셋을 읽는다(리뷰 #608 R10). {@code FAILED} 는 보관 기간이 달라 {@link
     * #findFailedCleanup} 로 따로 읽는다.
     */
    @Query(
            """
            SELECT new com.studyclub.domain.webnotification.RetentionCursor(d.id, d.updatedAt)
            FROM WebNotificationDispatch d
            WHERE d.status IN (com.studyclub.domain.webnotification.DispatchStatus.DONE,
                               com.studyclub.domain.webnotification.DispatchStatus.CANCELLED)
              AND d.updatedAt <= :before
              AND (d.updatedAt > :afterAt OR (d.updatedAt = :afterAt AND d.id > :afterId))
            ORDER BY d.updatedAt, d.id
            """)
    List<RetentionCursor> findDoneCleanup(
            @Param("before") Instant before,
            @Param("afterAt") Instant afterAt,
            @Param("afterId") long afterId,
            Pageable pageable);

    /** 일일 정리 — {@code FAILED} 발생 건 후보. 위와 같은 키셋이다. */
    @Query(
            """
            SELECT new com.studyclub.domain.webnotification.RetentionCursor(d.id, d.updatedAt)
            FROM WebNotificationDispatch d
            WHERE d.status = com.studyclub.domain.webnotification.DispatchStatus.FAILED
              AND d.updatedAt <= :before
              AND (d.updatedAt > :afterAt OR (d.updatedAt = :afterAt AND d.id > :afterId))
            ORDER BY d.updatedAt, d.id
            """)
    List<RetentionCursor> findFailedCleanup(
            @Param("before") Instant before,
            @Param("afterAt") Instant afterAt,
            @Param("afterId") long afterId,
            Pageable pageable);

    /** 수신자 행은 FK cascade 로 함께 지워진다. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("DELETE FROM WebNotificationDispatch d WHERE d.id IN :ids")
    int deleteByIds(@Param("ids") Collection<Long> ids);

    boolean existsByTypeAndSourceKey(WebNotificationType type, String sourceKey);

    /**
     * 전달 청크 — 발생 건의 수신자를 ID 오름차순 키셋으로 읽는다. 발생 건을 통째로 올려 자바에서 거르면 청크마다 수신자 전체를 다시 읽는다(리뷰 #608 R05).
     */
    @Query(
            """
            SELECT r FROM WebNotificationDispatch d JOIN d.recipients r
            WHERE d.id = :dispatchId AND r.id > :afterId
            ORDER BY r.id
            """)
    List<WebNotificationDispatchRecipient> findRecipientsAfter(
            @Param("dispatchId") Long dispatchId,
            @Param("afterId") Long afterId,
            Pageable pageable);

    /** 같은 유형의 발생 건을 식별자로 찾는다 — N14 예약을 회차 ID 로 모아 재계산 · 취소할 때. */
    List<WebNotificationDispatch> findByTypeAndSourceKeyIn(
            WebNotificationType type, Collection<String> sourceKeys);

    /**
     * 폴러 후보 — 시각이 된 대기 건. 수신자를 고정한 건과 전달 때 계산하는 예약(N14) 모두. 오래된 순. 다른 곳이 선점 중인 건은 뺀다 — 안 빼면 선점 중인
     * 100건이 후보를 계속 채워 뒤쪽 대기 건이 밀린다(리뷰 #608 R11). 선점이 {@code expiredBefore} 이전이면 만료로 보고 {@link
     * #claim} 과 같은 기준으로 다시 집는다.
     */
    @Query(
            """
            SELECT d.id FROM WebNotificationDispatch d
            WHERE d.status = com.studyclub.domain.webnotification.DispatchStatus.PENDING
              AND d.nextAttemptAt <= :now
              AND (d.lockedAt IS NULL OR d.lockedAt <= :expiredBefore)
            ORDER BY d.nextAttemptAt, d.id
            """)
    List<Long> findDueIds(
            @Param("now") Instant now,
            @Param("expiredBefore") Instant expiredBefore,
            Pageable pageable);

    /** 선점 — 조건부 UPDATE 라 같은 건을 두 곳에서 동시에 집지 못한다. 선점이 {@code expiredBefore} 이전이면 만료로 본다. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(
            """
            UPDATE WebNotificationDispatch d SET d.lockedAt = :now
            WHERE d.id = :id
              AND d.status = com.studyclub.domain.webnotification.DispatchStatus.PENDING
              AND d.nextAttemptAt <= :now
              AND (d.lockedAt IS NULL OR d.lockedAt <= :expiredBefore)
            """)
    int claim(
            @Param("id") Long id,
            @Param("now") Instant now,
            @Param("expiredBefore") Instant expiredBefore);
}
