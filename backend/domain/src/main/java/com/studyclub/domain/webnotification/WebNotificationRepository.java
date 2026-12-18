package com.studyclub.domain.webnotification;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * 모든 조회·갱신의 첫 조건은 {@code ACCOUNT_ID}. 「조회 가능」 조건({@code deliverAt ≤ at}, {@code deliverAt >
 * windowStart}, {@code expiresAt > at}, 역할 범위 카테고리)은 {@link NotificationVisibility} 가 값을 만들어 넘긴다.
 */
public interface WebNotificationRepository extends JpaRepository<WebNotification, Long> {

    /** 스냅샷 경계 — 그 계정 알림의 마지막 ID, 없으면 0. */
    @Query("SELECT COALESCE(MAX(n.id), 0) FROM WebNotification n WHERE n.accountId = :accountId")
    long maxIdOf(@Param("accountId") Long accountId);

    /** 목록 한 페이지. 처음 페이지는 {@code cursorDeliverAt}/{@code cursorId} 에 맨 끝 값을 넘긴다. */
    @Query(
            """
            SELECT n FROM WebNotification n
            WHERE n.accountId = :accountId AND n.id <= :maxId
              AND n.deliverAt <= :at AND n.deliverAt > :windowStart AND n.expiresAt > :at
              AND n.category IN :categories
              AND (:unreadOnly = false OR n.readAt IS NULL)
              AND (n.deliverAt < :cursorDeliverAt
                   OR (n.deliverAt = :cursorDeliverAt AND n.id < :cursorId))
            ORDER BY n.deliverAt DESC, n.id DESC
            """)
    List<WebNotification> findPage(
            @Param("accountId") Long accountId,
            @Param("maxId") long maxId,
            @Param("at") Instant at,
            @Param("windowStart") Instant windowStart,
            @Param("categories") Collection<WebNotificationCategory> categories,
            @Param("unreadOnly") boolean unreadOnly,
            @Param("cursorDeliverAt") Instant cursorDeliverAt,
            @Param("cursorId") long cursorId,
            Pageable pageable);

    /** 정렬 위치와 무관한 조회 가능 건수. */
    @Query(
            """
            SELECT COUNT(n) FROM WebNotification n
            WHERE n.accountId = :accountId AND n.id <= :maxId
              AND n.deliverAt <= :at AND n.deliverAt > :windowStart AND n.expiresAt > :at
              AND n.category IN :categories
              AND (:unreadOnly = false OR n.readAt IS NULL)
            """)
    long countVisible(
            @Param("accountId") Long accountId,
            @Param("maxId") long maxId,
            @Param("at") Instant at,
            @Param("windowStart") Instant windowStart,
            @Param("categories") Collection<WebNotificationCategory> categories,
            @Param("unreadOnly") boolean unreadOnly);

    @Query(
            """
            SELECT n FROM WebNotification n
            WHERE n.id = :id AND n.accountId = :accountId
              AND n.deliverAt <= :at AND n.deliverAt > :windowStart AND n.expiresAt > :at
              AND n.category IN :categories
            """)
    Optional<WebNotification> findVisible(
            @Param("id") Long id,
            @Param("accountId") Long accountId,
            @Param("at") Instant at,
            @Param("windowStart") Instant windowStart,
            @Param("categories") Collection<WebNotificationCategory> categories);

    /** 개별 읽음 — 조건부 UPDATE 라 동시 요청도 최초 값 하나만 남는다. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(
            """
            UPDATE WebNotification n SET n.readAt = :at, n.updatedAt = :at
            WHERE n.id = :id AND n.accountId = :accountId AND n.readAt IS NULL
              AND n.deliverAt <= :at AND n.deliverAt > :windowStart AND n.expiresAt > :at
              AND n.category IN :categories
            """)
    int markRead(
            @Param("id") Long id,
            @Param("accountId") Long accountId,
            @Param("at") Instant at,
            @Param("windowStart") Instant windowStart,
            @Param("categories") Collection<WebNotificationCategory> categories);

    /** 모두 읽음 — 읽음 시각은 {@code asOf} 라 재시도로 바뀌지 않는다. 90일 하한과 만료는 현재 시각으로 판정한다. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(
            """
            UPDATE WebNotification n SET n.readAt = :asOf, n.updatedAt = :now
            WHERE n.accountId = :accountId AND n.readAt IS NULL AND n.id <= :maxId
              AND n.deliverAt <= :asOf AND n.deliverAt > :windowStart AND n.expiresAt > :now
              AND n.category IN :categories
            """)
    int markAllRead(
            @Param("accountId") Long accountId,
            @Param("maxId") long maxId,
            @Param("asOf") Instant asOf,
            @Param("windowStart") Instant windowStart,
            @Param("now") Instant now,
            @Param("categories") Collection<WebNotificationCategory> categories);

    /** 회원 탈퇴 — 이 계정의 알림 전부. 1년 보관보다 즉시 삭제가 우선이다. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("DELETE FROM WebNotification n WHERE n.accountId = :accountId")
    int deleteAllByAccount(@Param("accountId") Long accountId);

    /**
     * 일일 정리 — 만료된 알림의 {@code (EXPIRES_AT, ID)} 키셋 후보. {@code idx_web_notification_expires} 순서 그대로
     * 읽어 정렬 없이 앞에서부터 끊는다 (리뷰 #608 R09). 다음 쪽은 직전 후보의 {@code (expiresAt, id)} 를 넘긴다.
     */
    @Query(
            """
            SELECT new com.studyclub.domain.webnotification.RetentionCursor(n.id, n.expiresAt)
            FROM WebNotification n
            WHERE n.expiresAt <= :now
              AND (n.expiresAt > :afterExpiresAt
                   OR (n.expiresAt = :afterExpiresAt AND n.id > :afterId))
            ORDER BY n.expiresAt, n.id
            """)
    List<RetentionCursor> findExpired(
            @Param("now") Instant now,
            @Param("afterExpiresAt") Instant afterExpiresAt,
            @Param("afterId") long afterId,
            Pageable pageable);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("DELETE FROM WebNotification n WHERE n.id IN :ids AND n.expiresAt <= :now")
    int deleteExpired(@Param("ids") Collection<Long> ids, @Param("now") Instant now);

    boolean existsByAccountIdAndDedupKey(Long accountId, String dedupKey);

    /**
     * N21 원문 연결 — 연결이 없는 알림에만, 최초 메일 하나로 수렴한다. {@code ID}·{@code DELIVER_AT}·{@code READ_AT}·만료는
     * 건드리지 않는다. 90일이 지났거나 만료된 알림은 연결하지 않는다.
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(
            """
            UPDATE WebNotification n
            SET n.contentId = :mailId, n.contentLinkedAt = :now, n.updatedAt = :now
            WHERE n.accountId = :accountId AND n.dedupKey = :dedupKey AND n.contentId IS NULL
              AND n.deliverAt > :windowStart AND n.expiresAt > :now
            """)
    int linkContent(
            @Param("accountId") Long accountId,
            @Param("dedupKey") String dedupKey,
            @Param("mailId") Long mailId,
            @Param("now") Instant now,
            @Param("windowStart") Instant windowStart);

    /** 보정 작업 — 최근 90일 안의 연결 전 행사 취소 알림. */
    @Query(
            """
            SELECT n FROM WebNotification n
            WHERE n.type = com.studyclub.domain.webnotification.WebNotificationType.EVENT_CANCELLED
              AND n.contentId IS NULL AND n.deliverAt > :windowStart AND n.expiresAt > :now
              AND n.id > :afterId
            ORDER BY n.id
            """)
    List<WebNotification> findUnlinkedCancellations(
            @Param("windowStart") Instant windowStart,
            @Param("now") Instant now,
            @Param("afterId") long afterId,
            Pageable pageable);
}
