package com.studyclub.api.auth.validation;

import com.studyclub.domain.account.ProfilePolicy;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

public class JobTitleValidator implements ConstraintValidator<ValidJobTitle, String> {

    @Override
    public boolean isValid(String value, ConstraintValidatorContext context) {
        if (value == null || value.isBlank()) {
            return true;
        }
        return ProfileValidation.report(
                context, ProfilePolicy.jobTitleViolation(ProfilePolicy.normalize(value)));
    }
}
