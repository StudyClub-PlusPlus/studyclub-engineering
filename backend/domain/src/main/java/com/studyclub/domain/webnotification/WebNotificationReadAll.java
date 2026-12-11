package com.studyclub.domain.webnotification;

import com.studyclub.common.validation.IdempotencyKeys;
import com.studyclub.domain.support.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Instant;
import java.util.Objects;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * 「모두 읽음」 처리 범위. 첫 시도 순간의 기준 시각 · 알림함 경계 ID · 역할 범위를 읽음 처리와 <b>다른 트랜잭션으로 먼저 커밋</b>해 둔다. 읽음 처리가 실패해도
 * 같은 키 재시도는 이 범위만 다시 처리한다 — 그 사이 도착한 알림은 건드리지 않는다.
 */
@Entity
@Table(
        name = "WEB_NOTIFICATION_READ_ALL",
        uniqueConstraints =
                @UniqueConstraint(
                        name = "uk_web_notification_read_all_account_key",
                        columnNames = {"ACCOUNT_ID", "IDEMPOTENCY_KEY"}),
        indexes =
                @Index(
                        name = "idx_web_notification_read_all_created",
                        columnList = "CREATED_AT, ID"))
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class WebNotificationReadAll extends BaseEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "ACCOUNT_ID", nullable = false)
    private Long accountId;

    /** 화면이 모두 읽음 클릭마다 만드는 UUID v4 문자열(소문자). */
    @Column(name = "IDEMPOTENCY_KEY", nullable = false, length = 36)
    private String idempotencyKey;

    /** 90일 하한 · {@code DELIVER_AT} 상한의 기준이자 {@code READ_AT} 에 쓰는 값. */
    @Column(name = "AS_OF", nullable = false)
    private Instant asOf;

    /** 첫 시도 때 그 계정의 {@code MAX(WEB_NOTIFICATION.ID)}, 알림이 없으면 0. 이후 생긴 알림은 제외한다. */
    @Column(name = "SNAPSHOT_MAX_ID", nullable = false)
    private long snapshotMaxId;

    @Column(name = "INCLUDES_MANAGEMENT", nullable = false)
    private boolean includesManagement;

    private WebNotificationReadAll(
            Long accountId,
            String idempotencyKey,
            Instant asOf,
            long snapshotMaxId,
            boolean includesManagement) {
        this.accountId = accountId;
        this.idempotencyKey = idempotencyKey;
        this.asOf = asOf;
        this.snapshotMaxId = snapshotMaxId;
        this.includesManagement = includesManagement;
    }

    public static WebNotificationReadAll fix(
            Long accountId,
            String idempotencyKey,
            Instant asOf,
            long snapshotMaxId,
            boolean includesManagement) {
        Objects.requireNonNull(accountId, "accountId");
        Objects.requireNonNull(asOf, "asOf");
        if (snapshotMaxId < 0) {
            throw new IllegalArgumentException("snapshotMaxId 는 0 이상이어야 합니다.");
        }
        return new WebNotificationReadAll(
                accountId, normalize(idempotencyKey), asOf, snapshotMaxId, includesManagement);
    }

    /**
     * 키가 UUID v4 이면 공백을 떼고 소문자로 통일한 값, 아니면 null (행사 신청의 {@code Idempotency-Key} 와 같은 규칙, 리뷰 #608
     * R14).
     */
    public static String normalizeOrNull(String key) {
        return IdempotencyKeys.normalizeOrNull(key);
    }

    private static String normalize(String key) {
        Objects.requireNonNull(key, "idempotencyKey");
        String normalized = IdempotencyKeys.normalizeOrNull(key);
        if (normalized == null) {
            throw new IllegalArgumentException("UUID v4 형식이 아닙니다.");
        }
        return normalized;
    }

    /** 저장된 역할 범위가 지금 역할 범위와 같은가. 다르면 재시도를 409 로 거절한다. */
    public boolean sameScopeAs(boolean currentIncludesManagement) {
        return includesManagement == currentIncludesManagement;
    }

    /** 이 범위로 만든 노출 판정(기준 시각 = {@code asOf}). */
    public NotificationVisibility visibility() {
        return NotificationVisibility.of(includesManagement, asOf);
    }
}
