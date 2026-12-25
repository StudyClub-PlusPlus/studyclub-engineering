package com.studyclub.api.auth.validation;

import com.studyclub.domain.account.ProfilePolicy;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

/**
 * null/blank 는 통과시킨다 — 필수 여부는 {@code @NotBlank} 가 담당하고, 여기서는 형식만 본다. 사유는 {@code ProfilePolicy} 가
 * 정한다.
 */
public class RealNameValidator implements ConstraintValidator<ValidRealName, String> {

    @Override
    public boolean isValid(String value, ConstraintValidatorContext context) {
        if (value == null || value.isBlank()) {
            return true;
        }
        // 제어 문자는 trim 전 원문에서 먼저 본다 — 정리한 값만 보면 앞뒤 줄바꿈 · 탭이 통과한다
        String violation = ProfilePolicy.controlCharViolation(value);
        if (violation == null) {
            violation = ProfilePolicy.realNameViolation(ProfilePolicy.normalize(value));
        }
        return ProfileValidation.report(context, violation);
    }
}
