package com.studyclub.api.auth.validation;

import com.studyclub.domain.account.ProfilePolicy;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

public class ProfileLocationValidator
        implements ConstraintValidator<ValidProfileLocation, ProfileLocationFields> {

    @Override
    public boolean isValid(ProfileLocationFields value, ConstraintValidatorContext context) {
        if (value == null || value.city() == null || value.city().isBlank()) {
            return true;
        }
        String violation = ProfilePolicy.cityViolation(value.countryCode(), value.city());
        if (violation == null) {
            return true;
        }
        context.disableDefaultConstraintViolation();
        context.buildConstraintViolationWithTemplate(violation)
                .addPropertyNode("city")
                .addConstraintViolation();
        return false;
    }
}
