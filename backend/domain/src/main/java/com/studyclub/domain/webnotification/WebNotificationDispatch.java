package com.studyclub.domain.webnotification;

import com.studyclub.domain.support.BaseEntity;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToMany;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * 알림 발생 건 한 건 — 업무 트랜잭션에 함께 저장하는 아웃박스이자 N14 예약 (specs/web-notification/spec.md 「생성 규칙」).
 *
 * <p>애그리거트 루트다. 수신자({@link WebNotificationDispatchRecipient})는 루트를 거쳐서만 만들고 지운다. 알림 행은 이 건을 커밋한 뒤에
 * 만든다.
 */
@Entity
@Table(
        name = "WEB_NOTIFICATION_DISPATCH",
        uniqueConstraints =
                @UniqueConstraint(
                        name = "uk_web_notification_dispatch_source",
                        columnNames = {"TYPE", "SOURCE_KEY"}),
        indexes = {
            @Index(
                    name = "idx_web_notification_dispatch_pending",
                    columnList = "STATUS, NEXT_ATTEMPT_AT, ID"),
            @Index(
                    name = "idx_web_notification_dispatch_cleanup",
                    columnList = "STATUS, UPDATED_AT, ID")
        })
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class WebNotificationDispatch extends BaseEntity {

    /** 이 횟수만큼 실패하면 {@code FAILED}. */
    public static final int MAX_ATTEMPTS = 5;

    /** 재시도 간격의 상한. 간격은 {@code 2^시도} 분이다. */
    public static final Duration MAX_BACKOFF = Duration.ofMinutes(30);

    /** 선점이 이 시간 지나면 만료 — 전달 중 죽은 작업을 폴러가 다시 집는다. */
    public static final Duration CLAIM_TTL = Duration.ofMinutes(5);

    private static final int LAST_ERROR_MAX_LENGTH = 200;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Enumerated(EnumType.STRING)
    @Column(name = "TYPE", nullable = false, length = 40)
    private WebNotificationType type;

    @Column(name = "SOURCE_KEY", nullable = false, length = WebNotification.SOURCE_KEY_MAX_LENGTH)
    private String sourceKey;

    @Enumerated(EnumType.STRING)
    @Column(name = "RECIPIENT_MODE", nullable = false, length = 30)
    private RecipientMode recipientMode;

    /** 수신자 공통 사실({@code subject} 포함). */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "PAYLOAD", nullable = false, columnDefinition = "json")
    private Map<String, Object> payload;

    @Enumerated(EnumType.STRING)
    @Column(name = "STATUS", nullable = false, length = 20)
    private DispatchStatus status;

    /** 원래 발생 시각, N14 는 예약 시각. 알림 행의 {@code DELIVER_AT} 이 된다. */
    @Column(name = "DELIVER_AT", nullable = false)
    private Instant deliverAt;

    @Column(name = "NEXT_ATTEMPT_AT", nullable = false)
    private Instant nextAttemptAt;

    @Column(name = "LOCKED_AT")
    private Instant lockedAt;

    @Column(name = "ATTEMPT_COUNT", nullable = false)
    private int attemptCount;

    /** 예외 클래스 이름만. 메시지에는 개인정보가 섞일 수 있어 남기지 않는다. */
    @Column(name = "LAST_ERROR", length = LAST_ERROR_MAX_LENGTH)
    private String lastError;

    @Column(name = "PROCESSED_AT")
    private Instant processedAt;

    @Getter(AccessLevel.NONE)
    @OneToMany(cascade = CascadeType.ALL, orphanRemoval = true)
    @JoinColumn(name = "DISPATCH_ID", nullable = false, updatable = false)
    private List<WebNotificationDispatchRecipient> recipients = new ArrayList<>();

    private WebNotificationDispatch(
            WebNotificationType type,
            String sourceKey,
            RecipientMode recipientMode,
            NotificationSubject subject,
            WebNotificationPayload facts,
            Instant deliverAt,
            Instant now) {
        this.type = type;
        this.sourceKey = sourceKey;
        this.recipientMode = recipientMode;
        Map<String, Object> stored = new LinkedHashMap<>();
        stored.put("subject", subject.toMap());
        stored.putAll(facts.facts());
        this.payload = stored;
        this.status = DispatchStatus.PENDING;
        // DATETIME(6) 과 같은 마이크로초 정밀도로 맞춘다 — 저장 정밀도보다 곱게 들고 있으면 「시각이 됐는가」 비교가 한 틱 어긋난다
        this.deliverAt = deliverAt.truncatedTo(ChronoUnit.MICROS);
        Instant start = now.truncatedTo(ChronoUnit.MICROS);
        this.nextAttemptAt = this.deliverAt.isAfter(start) ? this.deliverAt : start;
    }

    /** 수신자를 발생 시점에 고정하는 일반 발생 건. 바로 전달 대상이다. */
    public static WebNotificationDispatch fixed(
            String sourceKey,
            NotificationSubject subject,
            WebNotificationPayload facts,
            Instant deliverAt,
            Instant now) {
        return create(sourceKey, RecipientMode.FIXED, subject, facts, deliverAt, now);
    }

    /** 지금 만든 시각을 기준으로 하는 일반 발생 건. 구독자가 발생 시각만 넘겨 쓴다. */
    public static WebNotificationDispatch fixed(
            String sourceKey,
            NotificationSubject subject,
            WebNotificationPayload facts,
            Instant deliverAt) {
        return fixed(sourceKey, subject, facts, deliverAt, Instant.now());
    }

    /** 전달 시점에 수신자를 계산하는 예약 건(N14). {@code deliverAt} 이 도달하면 전달한다. */
    public static WebNotificationDispatch reserved(
            String sourceKey,
            NotificationSubject subject,
            WebNotificationPayload facts,
            Instant deliverAt,
            Instant now) {
        return create(sourceKey, RecipientMode.RESOLVE_AT_DELIVERY, subject, facts, deliverAt, now);
    }

    private static WebNotificationDispatch create(
            String sourceKey,
            RecipientMode mode,
            NotificationSubject subject,
            WebNotificationPayload facts,
            Instant deliverAt,
            Instant now) {
        Objects.requireNonNull(subject, "subject");
        Objects.requireNonNull(facts, "facts");
        Objects.requireNonNull(deliverAt, "deliverAt");
        Objects.requireNonNull(now, "now");
        WebNotificationType type = facts.type();
        if (!type.isCreatable()) {
            throw new IllegalArgumentException("만들 수 없는 알림 유형입니다: " + type);
        }
        WebNotification.dedupKeyOf(type, sourceKey);
        return new WebNotificationDispatch(type, sourceKey, mode, subject, facts, deliverAt, now);
    }

    /** 수신자를 더한다. 같은 계정은 한 번만 — 여러 역할로 겹쳐도 알림은 계정당 1건이다. */
    public void addRecipient(Long accountId, Map<String, Object> recipientFacts) {
        if (recipientMode != RecipientMode.FIXED) {
            throw new IllegalStateException("수신자를 전달 시점에 계산하는 발생 건입니다.");
        }
        Objects.requireNonNull(accountId, "accountId");
        boolean exists = recipients.stream().anyMatch(r -> r.getAccountId().equals(accountId));
        if (!exists) {
            recipients.add(new WebNotificationDispatchRecipient(accountId, recipientFacts));
        }
    }

    public List<WebNotificationDispatchRecipient> getRecipients() {
        return List.copyOf(recipients);
    }

    /** 지금 집을 수 있는가: 대기 중이고 시각이 됐고 다른 작업이 선점하지 않았다(선점이 만료됐으면 가능). */
    public boolean isClaimable(Instant now) {
        return status == DispatchStatus.PENDING
                && !nextAttemptAt.isAfter(now)
                && (lockedAt == null || !lockedAt.plus(CLAIM_TTL).isAfter(now));
    }

    public void claim(Instant now) {
        if (!isClaimable(now)) {
            throw new IllegalStateException("집을 수 없는 발생 건입니다: " + status);
        }
        lockedAt = now;
    }

    public void complete(Instant now) {
        status = DispatchStatus.DONE;
        processedAt = now;
        lockedAt = null;
    }

    /**
     * 전달 중 예외. 시도 횟수를 올리고 {@code 2^시도} 분(최대 30분) 뒤로 미룬다. {@link #MAX_ATTEMPTS} 번째 실패면 {@code
     * FAILED}.
     *
     * @return {@code FAILED} 가 됐으면 true — 호출한 쪽이 운영 알람을 보낸다
     */
    public boolean fail(String errorClass, Instant now) {
        attemptCount++;
        lastError = truncate(errorClass);
        lockedAt = null;
        if (attemptCount >= MAX_ATTEMPTS) {
            status = DispatchStatus.FAILED;
            processedAt = now;
            return true;
        }
        Duration backoff = Duration.ofMinutes(1L << attemptCount);
        nextAttemptAt = now.plus(backoff.compareTo(MAX_BACKOFF) > 0 ? MAX_BACKOFF : backoff);
        return false;
    }

    /** 아직 전달하지 않은 예약의 시각을 바꾼다(N14 재계산 · 전달 직전 미룸). {@code DONE} 은 건드리지 않는다. */
    public void reschedule(Instant newDeliverAt) {
        if (status != DispatchStatus.PENDING) {
            throw new IllegalStateException("대기 중인 발생 건만 시각을 바꿀 수 있습니다: " + status);
        }
        Objects.requireNonNull(newDeliverAt, "newDeliverAt");
        deliverAt = newDeliverAt;
        nextAttemptAt = newDeliverAt;
        lockedAt = null;
    }

    public void cancel(Instant now) {
        if (status != DispatchStatus.PENDING) {
            throw new IllegalStateException("대기 중인 발생 건만 취소할 수 있습니다: " + status);
        }
        status = DispatchStatus.CANCELLED;
        processedAt = now;
        lockedAt = null;
    }

    private static String truncate(String errorClass) {
        if (errorClass == null) {
            return null;
        }
        return errorClass.length() <= LAST_ERROR_MAX_LENGTH
                ? errorClass
                : errorClass.substring(0, LAST_ERROR_MAX_LENGTH);
    }
}
