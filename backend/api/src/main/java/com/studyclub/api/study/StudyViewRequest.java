package com.studyclub.api.study;

import jakarta.validation.constraints.NotNull;
import java.util.UUID;

/**
 * @param visitorId 브라우저의 1st-party 무작위 ID
 */
public record StudyViewRequest(@NotNull UUID visitorId) {}
