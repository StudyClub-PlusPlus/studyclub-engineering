package com.studyclub.api.application;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.application.ApplicationFormQuestion;
import com.studyclub.domain.study.Study;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 저장된 신청 폼의 추가 질문을 읽는다. 답 검사 · 질문 사본 · 질문 버전이 모두 이 결과를 쓴다 — 읽는 길이 갈리면 조회가 준 질문 버전과 제출이 다시 계산한 값이
 * 어긋난다.
 */
@Component
public class ApplicationFormQuestionReader {

    private static final Logger log = LoggerFactory.getLogger(ApplicationFormQuestionReader.class);

    private final ObjectMapper objectMapper;

    ApplicationFormQuestionReader(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    /** 「참여 가능한 요일」 문항을 묻는가. 저장된 값이 없으면 묻는다 — 끄기를 모르던 폼이다 */
    public boolean asksAvailableDays(Study study) {
        String raw = study.getApplicationForm();
        if (raw == null || raw.isBlank()) {
            return true;
        }
        try {
            JsonNode form = objectMapper.readTree(raw);
            if (form.isTextual()) {
                form = objectMapper.readTree(form.asText());
            }
            JsonNode value = form.get("askAvailableDays");
            return value == null || !value.isBoolean() || value.asBoolean();
        } catch (JacksonException e) {
            log.error("저장된 신청 폼을 읽지 못했다 — studyId={}", study.getId());
            throw new BusinessException(ErrorCode.INTERNAL_ERROR);
        }
    }

    public List<ApplicationFormQuestion> questionsOf(Study study) {
        String raw = study.getApplicationForm();
        // 폼을 저장한 적 없는 스터디(옛 데이터 · 상시 모집 클럽)는 추가 질문이 없는 것이다 — 신청 폼 조회도 빈 질문으로 보여 준다 (ZAPP 스터디클럽
        // #113)
        if (raw == null || raw.isBlank()) {
            return List.of();
        }
        try {
            JsonNode form = objectMapper.readTree(raw);
            if (form.isTextual()) {
                form = objectMapper.readTree(form.asText());
            }
            JsonNode questions = form.isArray() ? form : form.get("questions");
            if (questions == null || !questions.isArray()) {
                throw new BusinessException(ErrorCode.INTERNAL_ERROR);
            }
            List<ApplicationFormQuestion> parsed =
                    objectMapper.convertValue(
                            questions, new TypeReference<List<ApplicationFormQuestion>>() {});
            if (parsed.stream()
                    .anyMatch(
                            question ->
                                    question == null
                                            || question.id() == null
                                            || question.id().isBlank()
                                            || question.type() == null
                                            || question.required() == null)) {
                throw new BusinessException(ErrorCode.INTERNAL_ERROR);
            }
            return parsed;
        } catch (IllegalArgumentException | JacksonException e) {
            log.error("저장된 신청 폼을 읽지 못했다 — studyId={}", study.getId());
            throw new BusinessException(ErrorCode.INTERNAL_ERROR);
        }
    }
}
