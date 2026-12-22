package com.studyclub.api.auth;

import com.studyclub.domain.account.AccountConsent;
import com.studyclub.domain.account.AccountConsentRepository;
import com.studyclub.domain.account.ConsentType;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import org.springframework.stereotype.Component;

/**
 * 보충 입력 · 디스코드 연결처럼 그때마다 새로 받는 동의를 현재 버전 행에 기록한다. 행이 없으면 만들고, 있으면 {@code AGREED=true} 로 두고 시각을 새로
 * 쓴다. 호출자는 계정 행을 잠근 트랜잭션 안에서 부른다 — 그렇지 않으면 동시에 온 두 요청이 둘 다 "행 없음" 을 보고 만들다 UNIQUE 에 걸린다.
 */
@Component
public class ConsentRecorder {

    private final AccountConsentRepository accountConsentRepository;

    public ConsentRecorder(AccountConsentRepository accountConsentRepository) {
        this.accountConsentRepository = accountConsentRepository;
    }

    public void recordAgreed(Long accountId, ConsentType type, Instant now) {
        // AGREED_AT 컬럼은 초 단위(DATETIME)다. 맞춰 두지 않으면 응답과 DB 값이 어긋난다.
        Instant agreedAt = now.truncatedTo(ChronoUnit.SECONDS);
        accountConsentRepository
                .findByAccountIdAndConsentTypeAndConsentVersion(
                        accountId, type, type.currentVersion())
                .ifPresentOrElse(
                        consent -> consent.reaffirm(agreedAt),
                        () ->
                                accountConsentRepository.save(
                                        new AccountConsent(
                                                accountId,
                                                type,
                                                true,
                                                agreedAt,
                                                type.currentVersion())));
    }
}
