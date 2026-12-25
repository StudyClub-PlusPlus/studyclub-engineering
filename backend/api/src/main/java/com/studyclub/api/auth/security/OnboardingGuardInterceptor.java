package com.studyclub.api.auth.security;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * {@link RequireOnboarding} 이 붙은 핸들러 앞에서 온보딩 완료 여부와 프로필 완성 여부를 같은 계정 조회로 확인한다. 인증 자체는 시큐리티 필터가 이미
 * 끝낸 뒤다. 온보딩 판정이 프로필 판정보다 먼저다.
 */
@Component
public class OnboardingGuardInterceptor implements HandlerInterceptor {

    private final AccountRepository accountRepository;

    public OnboardingGuardInterceptor(AccountRepository accountRepository) {
        this.accountRepository = accountRepository;
    }

    @Override
    public boolean preHandle(
            HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (!(handler instanceof HandlerMethod handlerMethod)) {
            return true;
        }
        RequireOnboarding requirement = requirementOf(handlerMethod);
        if (requirement == null) {
            return true;
        }

        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !(authentication.getPrincipal() instanceof Long accountId)) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED);
        }

        Account account =
                accountRepository
                        .findById(accountId)
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                ErrorCode.UNAUTHORIZED, "유저를 찾을 수 없습니다."));
        if (account.getOnboardingCompletedAt() == null) {
            throw new BusinessException(ErrorCode.ONBOARDING_REQUIRED);
        }
        if (account.isProfileCompleted() || skipsProfile(requirement, account)) {
            return true;
        }
        throw new BusinessException(ErrorCode.PROFILE_REQUIRED);
    }

    private boolean skipsProfile(RequireOnboarding requirement, Account account) {
        return requirement.allowIncompleteProfile()
                || (requirement.allowIncompleteProfileForAdmin()
                        && account.getSystemRole() == SystemRole.ADMIN);
    }

    /** 메서드의 표시가 클래스의 표시보다 먼저다. */
    private RequireOnboarding requirementOf(HandlerMethod handlerMethod) {
        RequireOnboarding onMethod = handlerMethod.getMethodAnnotation(RequireOnboarding.class);
        return onMethod != null
                ? onMethod
                : handlerMethod.getBeanType().getAnnotation(RequireOnboarding.class);
    }
}
