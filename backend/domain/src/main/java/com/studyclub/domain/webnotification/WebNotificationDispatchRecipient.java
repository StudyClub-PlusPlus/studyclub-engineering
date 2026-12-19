package com.studyclub.domain.webnotification;

import com.studyclub.domain.support.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.util.Map;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * 발생 시점 수신자 한 명. 발생 건({@link WebNotificationDispatch})을 통해서만 만들고 지운다. 계정은 ID 참조뿐이라 탈퇴 때 이 행을 직접 지워
 * 전달 대기분을 취소한다.
 */
@Entity
@Table(
        name = "WEB_NOTIFICATION_DISPATCH_RECIPIENT",
        uniqueConstraints =
                @UniqueConstraint(
                        name = "uk_web_notification_dispatch_recipient",
                        columnNames = {"DISPATCH_ID", "ACCOUNT_ID"}),
        indexes =
                @Index(
                        name = "idx_web_notification_dispatch_recipient_account",
                        columnList = "ACCOUNT_ID"))
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class WebNotificationDispatchRecipient extends BaseEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "ACCOUNT_ID", nullable = false)
    private Long accountId;

    /** 수신자별 사실(N13 상태 · N16 채널 · N20 항목). 공통 사실만 있으면 null. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "PAYLOAD", columnDefinition = "json")
    private Map<String, Object> payload;

    WebNotificationDispatchRecipient(Long accountId, Map<String, Object> payload) {
        this.accountId = accountId;
        this.payload = payload == null || payload.isEmpty() ? null : payload;
    }
}
