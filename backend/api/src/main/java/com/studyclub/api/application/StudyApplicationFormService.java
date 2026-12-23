package com.studyclub.api.application;

import com.studyclub.api.application.StudyApplicationFormRequests.ApplicationFormQuestionRequest;
import com.studyclub.api.application.StudyApplicationFormRequests.StudyApplicationFormRequest;
import com.studyclub.api.application.StudyApplicationFormResponses.ApplicationFormQuestionResponse;
import com.studyclub.api.application.StudyApplicationFormResponses.StudyApplicationFormResponse;
import com.studyclub.api.study.StudyCaptainGuard;
import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.application.ApplicationFormQuestionType;
import com.studyclub.domain.application.ApplicationQuestionSnapshot;
import com.studyclub.domain.application.ApplicationQuestionVersion;
import com.studyclub.domain.application.StudyApplication;
import com.studyclub.domain.application.StudyApplicationRepository;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyRecruitmentRepository;
import com.studyclub.domain.study.StudyRepository;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Service
public class StudyApplicationFormService {

    private static final Logger log = LoggerFactory.getLogger(StudyApplicationFormService.class);

    private static final int TITLE_MAX = 200;
    private static final int DESCRIPTION_MAX = 5_000;
    private static final int PLACEHOLDER_MAX = 200;
    private static final int OPTION_MAX = 200;

    /** 「출석부에 표시」를 켤 수 있는 질문 수 (specs/club-cohort) */
    private static final int MAX_ROSTER_QUESTIONS = 2;

    private static final String DISCORD_QUESTION_ID = "discord";

    private final StudyRepository studyRepository;
    private final StudyRecruitmentRepository studyRecruitmentRepository;
    private final StudyApplicationRepository studyApplicationRepository;
    private final StudyCaptainGuard studyCaptainGuard;
    private final ObjectMapper objectMapper;
    private final ApplicationFormQuestionReader formQuestionReader;

    public StudyApplicationFormService(
            StudyRepository studyRepository,
            StudyRecruitmentRepository studyRecruitmentRepository,
            StudyApplicationRepository studyApplicationRepository,
            StudyCaptainGuard studyCaptainGuard,
            ObjectMapper objectMapper,
            ApplicationFormQuestionReader formQuestionReader) {
        this.studyRepository = studyRepository;
        this.studyRecruitmentRepository = studyRecruitmentRepository;
        this.studyApplicationRepository = studyApplicationRepository;
        this.studyCaptainGuard = studyCaptainGuard;
        this.objectMapper = objectMapper;
        this.formQuestionReader = formQuestionReader;
    }

    /** 백오피스 조회 — 권한은 {@code @RequireAdmin}. 본문은 사용자 사이트 조회와 같다. */
    @Transactional(readOnly = true)
    public StudyApplicationFormResponse getFormForBackOffice(Long studyId, Long accountId) {
        return getForm(studyId, accountId);
    }

    /** 사용자 사이트 조회 — 공개 스터디면 누구나, 비공개면 캡틴·네비게이터만. */
    @Transactional(readOnly = true)
    public StudyApplicationFormResponse getForm(Long studyId, Long accountId) {
        Study study =
                studyRepository
                        .findById(studyId)
                        .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
        if (!study.isPubliclyVisible()) {
            studyCaptainGuard.assertCaptainOrNavigator(
                    accountId, studyId, "이 스터디의 신청 폼을 볼 권한이 없습니다.");
        }
        return toResponse(study);
    }

    /**
     * 백오피스 저장 — 권한은 {@code @RequireAdmin}. 담당 캡틴({@code STUDY.OWNER_CAPTAIN_ID})만, NULL 이면 캡틴 누구나.
     */
    @Transactional
    public StudyApplicationFormResponse replaceFormFromBackOffice(
            Long studyId, Long accountId, StudyApplicationFormRequest request) {
        // 신청 제출이 같은 행을 잠근다 — 제출이 읽은 폼 · 질문 버전이 그 신청이 커밋될 때까지 바뀌지 않는다
        Study study =
                studyRepository
                        .findByIdForUpdate(studyId)
                        .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
        studyCaptainGuard.assertOwnerCaptain(
                accountId, study.getOwnerCaptainId(), "담당 캡틴만 신청 폼을 수정할 수 있습니다.");
        return replace(study, request);
    }

    /** 저장 자체는 어느 화면에서 왔든 같다 — 권한만 위에서 갈린다. */
    private StudyApplicationFormResponse replace(Study study, StudyApplicationFormRequest request) {
        boolean askAvailableDays =
                request.askAvailableDays() != null
                        ? request.askAvailableDays()
                        : formQuestionReader.asksAvailableDays(study);
        NormalizedApplicationForm form = normalize(request, askAvailableDays);
        fillMissingQuestionsSnapshots(study);
        try {
            study.replaceApplicationForm(objectMapper.writeValueAsString(form));
        } catch (JacksonException e) {
            log.error("신청 폼 직렬화 실패 — studyId={}", study.getId(), e);
            throw new BusinessException(ErrorCode.INTERNAL_ERROR);
        }
        return toResponse(study);
    }

    /** 폼을 바꾸기 전에, 사본을 두기 전에 낸 신청에 지금(저장 전) 질문을 사본으로 남긴다. */
    private void fillMissingQuestionsSnapshots(Study study) {
        List<StudyApplication> applications =
                studyApplicationRepository.findWithoutQuestionsSnapshotByStudyId(study.getId());
        if (applications.isEmpty()) {
            return;
        }
        List<ApplicationQuestionSnapshot> questions =
                ApplicationQuestionSnapshot.snapshotOf(formQuestionReader.questionsOf(study));
        applications.forEach(application -> application.fillMissingQuestionsSnapshot(questions));
    }

    /** 형식·길이는 요청 DTO 의 Bean Validation 이 막는다. 여기서는 <b>규칙</b>만 본다 — 공백 정리, 플랫폼 문항, id 중복, 타입별 조합. */
    private NormalizedApplicationForm normalize(
            StudyApplicationFormRequest request, boolean askAvailableDays) {
        String title = normalizeOptionalSingleLine(request.title(), TITLE_MAX, "title");
        String description =
                normalizeOptionalMultiline(request.description(), DESCRIPTION_MAX, "description");
        List<NormalizedApplicationQuestion> questions = normalizeQuestions(request.questions());
        return new NormalizedApplicationForm(title, description, questions, askAvailableDays);
    }

    private List<NormalizedApplicationQuestion> normalizeQuestions(
            List<ApplicationFormQuestionRequest> questions) {
        Set<String> ids = new HashSet<>();
        List<NormalizedApplicationQuestion> normalized =
                questions.stream().map(question -> normalizeQuestion(question, ids)).toList();
        long rosterCount =
                normalized.stream().filter(q -> Boolean.TRUE.equals(q.showInRoster())).count();
        if (rosterCount > MAX_ROSTER_QUESTIONS) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT,
                    "출석부에 표시(showInRoster)는 질문 " + MAX_ROSTER_QUESTIONS + "개까지 설정할 수 있습니다.");
        }
        return normalized;
    }

    private NormalizedApplicationQuestion normalizeQuestion(
            ApplicationFormQuestionRequest question, Set<String> ids) {
        String id = normalizeRequiredSingleLine(question.id(), TITLE_MAX, "questions[].id");
        if (DISCORD_QUESTION_ID.equals(id)) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "플랫폼 기본 문항은 추가 질문에 넣을 수 없습니다.");
        }
        if (!ids.add(id)) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "질문 id가 중복되었습니다.");
        }

        ApplicationFormQuestionType type = questionTypeOf(question.type());
        String label =
                normalizeRequiredSingleLine(question.label(), TITLE_MAX, "questions[].label");
        Boolean required = question.required();
        String placeholder =
                type.supportsPlaceholder()
                        ? normalizeOptionalSingleLine(
                                question.placeholder(), PLACEHOLDER_MAX, "questions[].placeholder")
                        : null;
        String description =
                normalizeOptionalMultiline(
                        question.description(), DESCRIPTION_MAX, "questions[].description");
        List<String> options = normalizeOptions(type, question.options());
        Boolean allowOther = normalizeAllowOther(type, question.allowOther());
        if (Boolean.TRUE.equals(question.showInRoster()) && !type.supportsRoster()) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT, "장문형 질문은 출석부에 표시(showInRoster)할 수 없습니다.");
        }
        return new NormalizedApplicationQuestion(
                id,
                label,
                type.name(),
                required,
                placeholder,
                description,
                options,
                allowOther,
                question.showInRoster());
    }

    private ApplicationFormQuestionType questionTypeOf(String raw) {
        try {
            return ApplicationFormQuestionType.valueOf(
                    normalizeRequiredSingleLine(raw, TITLE_MAX, "questions[].type"));
        } catch (IllegalArgumentException e) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "지원하지 않는 질문 타입입니다.");
        }
    }

    private List<String> normalizeOptions(ApplicationFormQuestionType type, List<String> options) {
        if (!type.usesOptions()) {
            return null;
        }
        if (options == null || options.isEmpty()) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "선택지를 하나 이상 넣어 주세요.");
        }
        List<String> normalized =
                options.stream()
                        .map(
                                option ->
                                        normalizeRequiredSingleLine(
                                                option, OPTION_MAX, "questions[].options[]"))
                        .toList();
        if (normalized.isEmpty()) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "선택지를 하나 이상 넣어 주세요.");
        }
        return normalized;
    }

    private Boolean normalizeAllowOther(ApplicationFormQuestionType type, Boolean allowOther) {
        if (allowOther == null) {
            return null;
        }
        if (!type.supportsOther()) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "allowOther를 사용할 수 없는 질문 타입입니다.");
        }
        return allowOther;
    }

    private String normalizeOptionalSingleLine(String value, int max, String field) {
        if (value == null) {
            return null;
        }
        String normalized = value.replaceAll("[\\r\\n\\t]+", " ").trim();
        if (normalized.isEmpty()) {
            return null;
        }
        assertMaxLength(normalized, max, field);
        return normalized;
    }

    private String normalizeRequiredSingleLine(String value, int max, String field) {
        String normalized = normalizeOptionalSingleLine(value, max, field);
        if (normalized == null) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, field + " 값을 입력해 주세요.");
        }
        return normalized;
    }

    private String normalizeOptionalMultiline(String value, int max, String field) {
        if (value == null || value.isBlank()) {
            return null;
        }
        assertMaxLength(value, max, field);
        return value;
    }

    private void assertMaxLength(String value, int max, String field) {
        if (value.length() > max) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, field + " 길이 제한을 넘었습니다.");
        }
    }

    private StudyApplicationFormResponse toResponse(Study study) {
        StoredApplicationForm form = storedFormOf(study.getApplicationForm());
        return new StudyApplicationFormResponse(
                study.getId(),
                form.title() != null ? form.title() : study.getTitle(),
                form.description() != null ? form.description() : study.getOneLineSummary(),
                study.getSchedule(),
                study.requiresScheduleAgreement(studyRepository.isClub(study.getId())),
                recruitDeadlineOf(study.getId()),
                study.getCategory().name(),
                study.getOneLineSummary(),
                study.getDescription(),
                form.questions(),
                ApplicationQuestionVersion.of(
                        ApplicationQuestionSnapshot.snapshotOf(
                                formQuestionReader.questionsOf(study))),
                // 클럽은 요일을 받지 않는다 (POL-0012) — 저장된 값과 무관하다
                !studyRepository.isClub(study.getId())
                        && formQuestionReader.asksAvailableDays(study));
    }

    private Instant recruitDeadlineOf(Long studyId) {
        return studyRecruitmentRepository.findOpenByStudyIdOrderByStartAtDesc(studyId).stream()
                .findFirst()
                .map(recruitment -> recruitment.getRecruitDeadlineAt())
                .orElse(null);
    }

    public void copyQuestions(Study source, Study destination) {
        String raw = source.getApplicationForm();
        if (raw == null || raw.isBlank()) return;
        // 원본 JSON의 추가 필드를 보존하되, 신청 시 읽을 수 없는 질문은 복제하지 않는다.
        formQuestionReader.questionsOf(source);
        JsonNode form = jsonNodeOf(raw);
        JsonNode questions = form.isArray() ? form : form.get("questions");
        boolean askAvailableDays = formQuestionReader.asksAvailableDays(source);
        boolean hasQuestions = questions != null && questions.isArray() && !questions.isEmpty();
        if (hasQuestions || !askAvailableDays) {
            java.util.Map<String, Object> copy = new java.util.LinkedHashMap<>();
            copy.put("questions", hasQuestions ? questions : List.of());
            if (!askAvailableDays) {
                copy.put("askAvailableDays", false);
            }
            destination.replaceApplicationForm(objectMapper.writeValueAsString(copy));
        }
    }

    private StoredApplicationForm storedFormOf(String raw) {
        if (raw == null || raw.isBlank()) {
            return new StoredApplicationForm(null, null, List.of());
        }
        try {
            JsonNode form = jsonNodeOf(raw);
            String title = textOrNull(form.get("title"));
            String description = textOrNull(form.get("description"));
            JsonNode questionsNode = form.get("questions");
            List<ApplicationFormQuestionResponse> questions =
                    questionsNode != null && questionsNode.isArray()
                            ? objectMapper.convertValue(
                                    questionsNode,
                                    new TypeReference<List<ApplicationFormQuestionResponse>>() {})
                            : List.of();
            return new StoredApplicationForm(title, description, questions);
        } catch (IllegalArgumentException | JacksonException e) {
            log.error("저장된 신청 폼을 읽지 못했다 — 원문 길이={}", raw.length(), e);
            throw new BusinessException(ErrorCode.INTERNAL_ERROR);
        }
    }

    /**
     * applicationForm JSON 에 questions 가 1개 이상 있으면 {@code true}. null·빈 값·0개 질문·파싱 불가 모두 {@code
     * false}.
     */
    public boolean hasAtLeastOneQuestion(String applicationForm) {
        if (applicationForm == null || applicationForm.isBlank()) {
            return false;
        }
        try {
            JsonNode root = jsonNodeOf(applicationForm);
            JsonNode questions = root.path("questions");
            return questions.isArray() && !questions.isEmpty();
        } catch (JacksonException e) {
            return false;
        }
    }

    /**
     * 저장된 폼을 읽는다. JSON 을 <b>문자열로 한 번 더 감싼</b> 값이 들어 있는 경우를 함께 받아 준다 — 이 API 이전에 들어간 레거시 데이터 때문이다.
     * 새로 저장하는 경로는 항상 객체로 넣으므로, 레거시가 정리되면 이 분기를 지운다.
     */
    private JsonNode jsonNodeOf(String raw) throws JacksonException {
        JsonNode node = objectMapper.readTree(raw);
        if (node.isTextual()) {
            return objectMapper.readTree(node.asText());
        }
        return node;
    }

    private String textOrNull(JsonNode node) {
        return node != null && !node.isNull() ? node.asText() : null;
    }

    private record NormalizedApplicationForm(
            String title,
            String description,
            List<NormalizedApplicationQuestion> questions,
            boolean askAvailableDays) {}

    private record NormalizedApplicationQuestion(
            String id,
            String label,
            String type,
            Boolean required,
            String placeholder,
            String description,
            List<String> options,
            Boolean allowOther,
            Boolean showInRoster) {}

    private record StoredApplicationForm(
            String title, String description, List<ApplicationFormQuestionResponse> questions) {}
}
