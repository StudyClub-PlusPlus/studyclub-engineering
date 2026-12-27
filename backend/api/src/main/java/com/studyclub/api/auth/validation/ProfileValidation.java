package com.studyclub.api.auth.validation;

import jakarta.validation.ConstraintValidatorContext;

/** 정책이 돌려준 구체적 사유를 필드 메시지로 쓴다 — 기본 메시지 하나로 뭉개지 않는다. */
final class ProfileValidation {

    private ProfileValidation() {}

    static boolean report(ConstraintValidatorContext context, String violation) {
        if (violation == null) {
            return true;
        }
        context.disableDefaultConstraintViolation();
        context.buildConstraintViolationWithTemplate(violation).addConstraintViolation();
        return false;
    }
}
