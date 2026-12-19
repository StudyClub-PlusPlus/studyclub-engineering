package com.studyclub.api.auth.validation;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * 도시가 그 국가의 도시 목록에 있는지 검사한다. 위반은 {@code city} 필드에 붙는다. 국가 자체의 위반은 {@link ValidCountryCode} 가 맡는다.
 */
@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = ProfileLocationValidator.class)
public @interface ValidProfileLocation {
    String message() default "유효하지 않은 도시입니다";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};
}
