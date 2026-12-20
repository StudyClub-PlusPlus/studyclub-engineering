package com.studyclub.api.auth;

import com.studyclub.api.auth.dto.AccountDtos.ProfileCompletionRequest;
import com.studyclub.api.auth.dto.AuthDtos.AccountSelfView;
import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.ConsentType;
import com.studyclub.domain.account.ProfilePolicy;
import java.time.Instant;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 개편 전 가입자의 강제 보충 입력 (specs/profile-fields/spec.md). 네 값과 추가 동의를 한 트랜잭션으로 저장하고 서버 별명을 만든다.
 *
 * <p>온보딩과 같이 계정 잠금 → 멱등 확인 → 수동 검증 순서다. 이미 완성된 계정은 검증보다 먼저 현재 상태로 돌려보내 두 탭이 동시에 눌러도 한쪽만 저장한다. 가입
 * 이벤트는 이미 나갔으므로 내지 않는다.
 */
@Service
public class AccountProfileCompletionService {

    private final AccountRepository accountRepository;
    private final ConsentRecorder consentRecorder;
    private final RequestValidation requestValidation;

    public AccountProfileCompletionService(
            AccountRepository accountRepository,
            ConsentRecorder consentRecorder,
            RequestValidation requestValidation) {
        this.accountRepository = accountRepository;
        this.consentRecorder = consentRecorder;
        this.requestValidation = requestValidation;
    }

    @Transactional
    public AccountSelfView complete(Long accountId, ProfileCompletionRequest request) {
        Account account =
                accountRepository
                        .findByIdForUpdate(accountId)
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                ErrorCode.UNAUTHORIZED, "유저를 찾을 수 없습니다."));
        if (account.isProfileCompleted()) {
            return AccountSelfView.from(account);
        }

        requestValidation.validateOrThrow(request);
        // 연동 여부는 요청 시점에 서버가 판정한다. 화면이 잘못 알고 있어도 서버가 이긴다.
        boolean discordLinked = account.isDiscordLinked();
        if (discordLinked && !Boolean.TRUE.equals(request.thirdPartyTransferAgreed())) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT,
                    "thirdPartyTransferAgreed: 개인정보 제3자 제공 및 국외 이전에 동의해야 합니다");
        }

        account.completeProfile(
                ProfilePolicy.normalize(request.realName()),
                ProfilePolicy.normalize(request.jobTitle()),
                request.countryCode(),
                request.city());
        Instant now = Instant.now();
        consentRecorder.recordAgreed(accountId, ConsentType.PRIVACY_ADDITIONAL, now);
        if (discordLinked) {
            consentRecorder.recordAgreed(accountId, ConsentType.THIRD_PARTY_TRANSFER, now);
        }
        return AccountSelfView.from(account);
    }
}
