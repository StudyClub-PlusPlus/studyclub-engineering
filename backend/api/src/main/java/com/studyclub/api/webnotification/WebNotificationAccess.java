package com.studyclub.api.webnotification;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.webnotification.NotificationVisibility;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import org.springframework.stereotype.Component;

/** 요청마다 계정의 현재 역할을 다시 읽어 「조회 가능」 판정을 만든다 (JWT 에 역할이 없다). */
@Component
class WebNotificationAccess {

    private final AccountRepository accountRepository;

    WebNotificationAccess(AccountRepository accountRepository) {
        this.accountRepository = accountRepository;
    }

    /** DATETIME(6) 과 같은 마이크로초 정밀도의 현재 시각. */
    static Instant now() {
        return Instant.now().truncatedTo(ChronoUnit.MICROS);
    }

    SystemRole roleOf(Long accountId) {
        return accountRepository
                .findById(accountId)
                .orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED))
                .getSystemRole();
    }

    NotificationVisibility visibility(Long accountId, Instant now) {
        return NotificationVisibility.of(roleOf(accountId), now);
    }
}
