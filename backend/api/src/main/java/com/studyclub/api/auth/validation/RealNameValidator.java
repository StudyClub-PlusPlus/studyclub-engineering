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
        return ProfileValidation.report(
                context, ProfilePolicy.realNameViolation(ProfilePolicy.normalize(value)));
    }
}
