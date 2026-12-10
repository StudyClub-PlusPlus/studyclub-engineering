package com.studyclub.domain.webnotification;

import com.studyclub.domain.support.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * 회원 한 명의 웹 알림 한 건 (specs/web-notification/spec.md, POL-0013).
 *
 * <p>애그리거트 루트이자 단독이다. 메일 아웃박스인 {@code NOTIFICATION} 과 다르다 — 읽음 · 90일 노출 · 역할 범위가 수명을 가르므로 따로 둔다.
 * 문장은 저장하지 않고 {@link #getType() 유형}과 {@code payload} 의 당시 사실만 둔다.
 */
@Entity
@Table(
        name = "WEB_NOTIFICATION",
        uniqueConstraints =
                @UniqueConstraint(
                        name = "uk_web_notification_account_dedup",
                        columnNames = {"ACCOUNT_ID", "DEDUP_KEY"}),
        indexes = {
            @Index(name = "idx_web_notification_account_id", columnList = "ACCOUNT_ID, ID"),
            @Index(
                    name = "idx_web_notification_account_deliver",
                    columnList = "ACCOUNT_ID, DELIVER_AT, ID"),
            @Index(
                    name = "idx_web_notification_account_category_deliver",
                    columnList = "ACCOUNT_ID, CATEGORY, DELIVER_AT, ID"),
            @Index(
                    name = "idx_web_notification_account_read",
                    columnList = "ACCOUNT_ID, READ_AT, DELIVER_AT"),
            @Index(name = "idx_web_notification_expires", columnList = "EXPIRES_AT, ID"),
            @Index(name = "idx_web_notification_type_deliver", columnList = "TYPE, DELIVER_AT")
        })
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class WebNotification extends BaseEntity {

    /** {@code SOURCE_KEY} 의 최대 길이. {@code DEDUP_KEY = {TYPE}:{SOURCE_KEY}} 가 160자 안에 들어오게 한다. */
    public static final int SOURCE_KEY_MAX_LENGTH = 115;

    public static final int DEDUP_KEY_MAX_LENGTH = 160;

    private static final String SUBJECT_KEY = "subject";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "ACCOUNT_ID", nullable = false)
    private Long accountId;

    @Enumerated(EnumType.STRING)
    @Column(name = "TYPE", nullable = false, length = 40)
    private WebNotificationType type;

    /** 유형에서 파생한 필터용 사본. */
    @Enumerated(EnumType.STRING)
    @Column(name = "CATEGORY", nullable = false, length = 20)
    private WebNotificationCategory category;

    @Column(name = "DEDUP_KEY", nullable = false, length = DEDUP_KEY_MAX_LENGTH)
    private String dedupKey;

    /** 만든 발생 건. 정리된 뒤에는 고아가 되어도 된다. */
    @Column(name = "DISPATCH_ID")
    private Long dispatchId;

    /** {@code subject} 와 유형별 사실. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "PAYLOAD", nullable = false, columnDefinition = "json")
    private Map<String, Object> payload;

    /** 원문 원본 ID: 공지({@code STUDY_NOTICE.ID}) · 행사 메일({@code EVENT_MAIL.ID}). 취소 알림은 연결 전 null. */
    @Column(name = "CONTENT_ID")
    private Long contentId;

    @Column(name = "CONTENT_LINKED_AT")
    private Instant contentLinkedAt;

    /** 원래 발생 시각. 정렬 · 90일 노출 · 1년 보관의 기준이라 지연 생성돼도 바뀌지 않는다. */
    @Column(name = "DELIVER_AT", nullable = false)
    private Instant deliverAt;

    @Column(name = "EXPIRES_AT", nullable = false)
    private Instant expiresAt;

    @Column(name = "READ_AT")
    private Instant readAt;

    private WebNotification(
            Long accountId,
            String sourceKey,
            Long dispatchId,
            NotificationSubject subject,
            WebNotificationPayload facts,
            Long contentId,
            Instant deliverAt) {
        this.accountId = accountId;
        this.type = facts.type();
        this.category = type.category();
        this.dedupKey = dedupKeyOf(type, sourceKey);
        this.dispatchId = dispatchId;
        Map<String, Object> stored = new LinkedHashMap<>();
        stored.put(SUBJECT_KEY, subject.toMap());
        stored.putAll(facts.facts());
        this.payload = stored;
        this.contentId = contentId;
        this.deliverAt = deliverAt;
        this.expiresAt = expiresAtOf(deliverAt);
    }

    private WebNotification(
            Long accountId,
            WebNotificationDispatch dispatch,
            Map<String, Object> recipientFacts,
            Long contentId) {
        this.accountId = accountId;
        this.type = dispatch.getType();
        this.category = type.category();
        this.dedupKey = dedupKeyOf(type, dispatch.getSourceKey());
        this.dispatchId = dispatch.getId();
        Map<String, Object> stored = new LinkedHashMap<>(dispatch.getPayload());
        if (recipientFacts != null) {
            stored.putAll(recipientFacts);
        }
        this.payload = stored;
        this.contentId = contentId;
        this.deliverAt = dispatch.getDeliverAt();
        this.expiresAt = expiresAtOf(deliverAt);
    }

    /**
     * 발생 건에서 수신자 한 명의 알림을 만든다(전달기가 쓴다). 공통 사실 위에 수신자별 사실을 덮어쓴다. 발생 시각은 발생 건의 값 그대로라 지연 전달돼도 노출·보관
     * 기간이 늘지 않는다.
     */
    public static WebNotification fromDispatch(
            WebNotificationDispatch dispatch,
            Long accountId,
            Map<String, Object> recipientFacts,
            Long contentId) {
        Objects.requireNonNull(dispatch, "dispatch");
        Objects.requireNonNull(accountId, "accountId");
        WebNotificationType type = dispatch.getType();
        boolean contentRequired =
                type == WebNotificationType.STUDY_NOTICE
                        || type == WebNotificationType.EVENT_ANNOUNCEMENT;
        if (contentRequired && contentId == null) {
            throw new IllegalArgumentException("원문 ID 가 필요한 유형입니다: " + type);
        }
        if (!type.hasContent() && contentId != null) {
            throw new IllegalArgumentException("원문이 없는 유형입니다: " + type);
        }
        return new WebNotification(accountId, dispatch, recipientFacts, contentId);
    }

    /**
     * 알림을 만든다. 중복 방지 키는 {@code {TYPE}:{sourceKey}} 이고 계정과 함께 유일하다.
     *
     * @param contentId 원문이 있는 유형(공지 · 행사 안내)은 필수, 행사 취소는 이미 받은 취소메일이 있을 때만, 나머지는 null
     */
    public static WebNotification deliver(
            Long accountId,
            String sourceKey,
            Long dispatchId,
            NotificationSubject subject,
            WebNotificationPayload facts,
            Long contentId,
            Instant deliverAt) {
        Objects.requireNonNull(accountId, "accountId");
        Objects.requireNonNull(subject, "subject");
        Objects.requireNonNull(facts, "facts");
        Objects.requireNonNull(deliverAt, "deliverAt");
        WebNotificationType type = facts.type();
        if (!type.isCreatable()) {
            throw new IllegalArgumentException("만들 수 없는 알림 유형입니다: " + type);
        }
        boolean contentRequired =
                type == WebNotificationType.STUDY_NOTICE
                        || type == WebNotificationType.EVENT_ANNOUNCEMENT;
        if (contentRequired && contentId == null) {
            throw new IllegalArgumentException("원문 ID 가 필요한 유형입니다: " + type);
        }
        if (!type.hasContent() && contentId != null) {
            throw new IllegalArgumentException("원문이 없는 유형입니다: " + type);
        }
        return new WebNotification(
                accountId, sourceKey, dispatchId, subject, facts, contentId, deliverAt);
    }

    public static String dedupKeyOf(WebNotificationType type, String sourceKey) {
        Objects.requireNonNull(type, "type");
        if (sourceKey == null || sourceKey.isBlank()) {
            throw new IllegalArgumentException("발생 건 식별자가 비어 있습니다.");
        }
        if (sourceKey.length() > SOURCE_KEY_MAX_LENGTH) {
            throw new IllegalArgumentException("발생 건 식별자가 너무 깁니다: " + sourceKey.length());
        }
        return type.name() + ":" + sourceKey;
    }

    /** 만료 시각 = 발생 시각(UTC)에 1년을 더한 값. 2월 29일은 다음 해 2월 28일 같은 시각이 된다. 읽음 · 원문 연결 · 재처리로 늘리지 않는다. */
    public static Instant expiresAtOf(Instant deliverAt) {
        return deliverAt.atZone(ZoneOffset.UTC).plusYears(1).toInstant();
    }

    /** 읽음으로 바꾼다. 이미 읽었으면 최초 시각을 그대로 두고 false. */
    public boolean markRead(Instant now) {
        if (readAt != null) {
            return false;
        }
        readAt = now;
        return true;
    }

    public boolean isRead() {
        return readAt != null;
    }

    /**
     * 행사 취소 알림에 취소메일 원문을 단다. 연결이 없을 때만 한 번 — 최초 메일이 고정되고 재발송 · 추가 취소메일이 덮지 않는다. {@code ID} · {@code
     * DELIVER_AT} · {@code READ_AT} · 만료는 건드리지 않는다.
     *
     * @return 이번에 연결했으면 true
     */
    public boolean linkContent(Long eventMailId, Instant now) {
        Objects.requireNonNull(eventMailId, "eventMailId");
        if (type != WebNotificationType.EVENT_CANCELLED) {
            throw new IllegalStateException("원문을 나중에 연결하는 유형이 아닙니다: " + type);
        }
        if (contentId != null) {
            return false;
        }
        contentId = eventMailId;
        contentLinkedAt = now;
        return true;
    }

    /** 대상 줄. 생성 당시 이름과 ID 그대로. */
    @SuppressWarnings("unchecked")
    public Map<String, Object> subject() {
        return (Map<String, Object>) payload.get(SUBJECT_KEY);
    }

    /** {@code subject} 를 뺀 유형별 사실. */
    public Map<String, Object> facts() {
        Map<String, Object> facts = new LinkedHashMap<>(payload);
        facts.remove(SUBJECT_KEY);
        return facts;
    }

    public boolean isVisible(NotificationVisibility visibility) {
        return visibility.isVisible(this);
    }

    /** 클릭 동작 판정. 행사 취소는 취소메일이 연결되기 전에는 이동, 연결된 뒤에는 원문 팝업이다. */
    public NotificationAction action() {
        NotificationActionType actionType =
                type == WebNotificationType.EVENT_CANCELLED && contentId != null
                        ? NotificationActionType.POPUP_EVENT_MAIL
                        : type.actionType();
        return new NotificationAction(actionType, type.destination(), target());
    }

    private NotificationTarget target() {
        Map<String, Object> subject = subject();
        Long meetingId =
                type.destination() == NotificationDestination.STUDY_RETRO
                        ? meetingIdOf(payload.get("meeting"))
                        : null;
        return new NotificationTarget(
                longOf(subject.get("studyId")),
                longOf(subject.get("studyGroupId")),
                meetingId,
                longOf(subject.get("eventId")),
                longOf(subject.get("feedbackId")));
    }

    @SuppressWarnings("unchecked")
    private static Long meetingIdOf(Object meeting) {
        return meeting instanceof Map<?, ?> map
                ? longOf(((Map<String, Object>) map).get("meetingId"))
                : null;
    }

    private static Long longOf(Object value) {
        return value instanceof Number number ? number.longValue() : null;
    }
}
