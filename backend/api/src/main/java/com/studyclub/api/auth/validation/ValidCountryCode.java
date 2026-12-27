package com.studyclub.api.auth.validation;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** 서버 지역 표에 있는 ISO alpha-2 대문자 코드인지 검사한다. 소문자를 대문자로 바꿔 주지 않는다. */
@Target(ElementType.FIELD)
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = CountryCodeValidator.class)
public @interface ValidCountryCode {
    String message() default "유효하지 않은 국가입니다";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};
}
