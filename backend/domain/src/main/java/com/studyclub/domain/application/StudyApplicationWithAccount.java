package com.studyclub.domain.application;

import java.time.Instant;
import java.util.List;

public record StudyApplicationWithAccount(
        Long id,
        Long recruitmentId,
        Long accountId,
        String nickname,
        String email,
        String timeZone,
        String formAnswer,
        List<ApplicationQuestionSnapshot> questionsSnapshot,
        Instant createdAt) {}
