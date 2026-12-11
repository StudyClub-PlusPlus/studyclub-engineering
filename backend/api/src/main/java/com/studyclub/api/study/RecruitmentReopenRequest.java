package com.studyclub.api.study;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

/**
 * 추가 모집 요청. 마감은 날짜({@code YYYY-MM-DD}, 표시 시간대 23:59:59) 또는 ISO-8601 순간이다. 정원은 이 기수 전체 정원이다 — 이미 참여
 * 중인 크루도 센다. {@code null} 이면 제한 없음.
 */
public record RecruitmentReopenRequest(
        @NotNull(message = "모집 마감일을 입력하세요.") StudyDateInput recruitDeadline,
        @Min(value = 1, message = "1 이상의 정수여야 합니다.") Integer capacity) {}
