package com.studyclub.api.auth.security;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * 이 컨트롤러/메서드는 온보딩을 완료한 회원만 호출할 수 있다 — {@code ONBOARDING_COMPLETED_AT IS NULL} 이면 {@link
 * OnboardingGuardInterceptor} 가 403 {@code ONBOARDING_REQUIRED} 로 막는다
 * (specs/user-onboarding/spec.md "회원 전용 API 공통 규칙").
 *
 * <p>어노테이션 자체가 없으면 "안 걸림" 이다 — 인증만 되면 온보딩 여부와 무관하게 호출 가능한 API(예: 온보딩 완료 자체, GET /api/me)가 실수로 막히지
 * 않도록 명시적으로 붙이는 쪽을 선택했다.
 */
@Target({ElementType.TYPE, ElementType.METHOD})
@Retention(RetentionPolicy.RUNTIME)
public @interface RequireOnboarding {

    /**
     * 온보딩만 보고 프로필 완성 여부는 보지 않는다 (specs/profile-fields/spec.md 「예외」). 기본값은 {@code false} — 온보딩과 프로필이
     * 모두 완성되어야 한다. 막는 쪽을 기본으로 둬서 새 API 가 표시를 빠뜨리면 열리지 않고 막힌다.
     */
    boolean allowIncompleteProfile() default false;

    /** 캡틴({@code SystemRole.ADMIN})은 프로필 판정을 건너뛴다. 백오피스가 쓰는 사용자 사이트 API 용이고 크루는 기본값대로 막힌다. */
    boolean allowIncompleteProfileForAdmin() default false;
}
