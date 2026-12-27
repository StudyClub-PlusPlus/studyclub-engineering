package com.studyclub.api.auth.validation;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** 직군 형식 규칙 — 프리셋 코드 또는 직접 입력. 실제 판정은 {@code ProfilePolicy}(domain)에 위임한다. */
@Target(ElementType.FIELD)
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = JobTitleValidator.class)
public @interface ValidJobTitle {
    String message() default "유효하지 않은 직군입니다";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};
}
