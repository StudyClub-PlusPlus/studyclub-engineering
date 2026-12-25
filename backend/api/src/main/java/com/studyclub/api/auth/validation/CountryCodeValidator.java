package com.studyclub.api.auth.validation;

import com.studyclub.domain.account.ProfilePolicy;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

public class CountryCodeValidator implements ConstraintValidator<ValidCountryCode, String> {

    @Override
    public boolean isValid(String value, ConstraintValidatorContext context) {
        if (value == null || value.isBlank()) {
            return true;
        }
        return ProfileValidation.report(context, ProfilePolicy.countryCodeViolation(value));
    }
}
