package com.studyclub.domain.account;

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

/**
 * 회원 약관 동의. 온보딩 완료 시 유형별 1행(버전 포함). 약관 개정 시 같은 {@link ConsentType} 에 새 {@code consentVersion} 행을
 * 추가한다.
 */
@Entity
@Table(
        name = "ACCOUNT_CONSENT",
        uniqueConstraints = {
            @UniqueConstraint(
                    name = "uk_account_consent_account_type_version",
                    columnNames = {"ACCOUNT_ID", "CONSENT_TYPE", "CONSENT_VERSION"})
        },
        indexes = {@Index(name = "idx_account_consent_account", columnList = "ACCOUNT_ID")})
public class AccountConsent extends BaseEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "ACCOUNT_ID", nullable = false)
    private Long accountId;

    @Enumerated(EnumType.STRING)
    @Column(name = "CONSENT_TYPE", nullable = false, length = 20)
    private ConsentType consentType;

    @Column(nullable = false)
    private boolean agreed;

    @Column(name = "AGREED_AT", nullable = false)
    private Instant agreedAt;

    @Column(name = "CONSENT_VERSION", nullable = false, length = 20)
    private String consentVersion;

    protected AccountConsent() {}

    public AccountConsent(
            Long accountId,
            ConsentType consentType,
            boolean agreed,
            Instant agreedAt,
            String consentVersion) {
        this.accountId = accountId;
        this.consentType = consentType;
        this.agreed = agreed;
        this.agreedAt = agreedAt;
        this.consentVersion = consentVersion;
    }

    /** 값이 지금과 같으면 아무것도 안 바꾼다 — {@code agreedAt} 은 지금 값으로 정한 시각이어야 한다. */
    public void changeAgreement(boolean agreed, Instant now) {
        if (this.agreed == agreed) {
            return;
        }
        this.agreed = agreed;
        this.agreedAt = now;
    }

    /** 새로 받은 동의로 같은 버전 행을 다시 쓴다. 값이 같아도 시각을 갱신한다 — 마케팅 동의({@link #changeAgreement})와 다르다. */
    public void reaffirm(Instant now) {
        this.agreed = true;
        this.agreedAt = now;
    }

    public Long getId() {
        return id;
    }

    public Long getAccountId() {
        return accountId;
    }

    public ConsentType getConsentType() {
        return consentType;
    }

    public boolean isAgreed() {
        return agreed;
    }

    public Instant getAgreedAt() {
        return agreedAt;
    }

    public String getConsentVersion() {
        return consentVersion;
    }
}
