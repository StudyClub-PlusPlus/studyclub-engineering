package com.studyclub.api.study;

import java.time.LocalDate;

/** 「다음 달 기수 만들기」가 정할 날짜(KST). */
public record NextCohortPreviewResponse(
        LocalDate startDate, LocalDate endDate, LocalDate recruitDeadlineDate) {}
