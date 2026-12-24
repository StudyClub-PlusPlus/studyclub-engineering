package com.studyclub.api.study;

import com.studyclub.domain.study.ClubPeriod;
import java.time.LocalDate;

/** 새 클럽 첫 기수의 기본 진행 기간(KST). 등록 폼이 채워 두고 캡틴이 고칠 수 있다. */
public record ClubPeriodResponse(LocalDate startDate, LocalDate endDate) {

    static ClubPeriodResponse of(ClubPeriod period) {
        return new ClubPeriodResponse(period.firstDay(), period.lastDay());
    }
}
