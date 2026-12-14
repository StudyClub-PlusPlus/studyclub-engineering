package com.studyclub.api.study;

import jakarta.validation.constraints.Min;

public record NextCohortRequest(@Min(value = 1, message = "1 이상의 정수여야 합니다.") Integer capacity) {}
