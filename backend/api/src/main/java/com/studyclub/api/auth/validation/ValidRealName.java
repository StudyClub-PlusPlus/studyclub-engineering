package com.studyclub.api.auth.validation;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** 이름(실명) 형식 규칙 — 실제 판정은 {@code ProfilePolicy}(domain)에 위임한다. */
@Target(ElementType.FIELD)
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = RealNameValidator.class)
public @interface ValidRealName {
    String message() default "유효하지 않은 이름입니다";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};
}
