package com.studyclub.api.study;

import com.studyclub.api.studygroup.OwnerCaptainResponse;
import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.common.time.TimeZoneFormatService;
import com.studyclub.common.time.TimeZoneIds;
import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.RecruitmentTimeZones;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyKind;
import com.studyclub.domain.study.StudyProgram;
import com.studyclub.domain.study.StudyProgramRepository;
import com.studyclub.domain.study.StudyRecruitment;
import com.studyclub.domain.study.StudyRecruitmentRepository;
import com.studyclub.domain.study.StudyStatus;
import java.time.Instant;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 백오피스 스터디 목록 조립. DRAFT 포함 전 상태를 반환하고, 모집 상태는 최신 모집 회차의 <b>명부 ACTIVE 인원(CAPACITY_ROLES)</b>으로 판정한다
 * — 공개 목록({@link StudyListService})·대시보드와 같다 (specs/dashboard/spec.md · study-recruit-status · 결정
 * D4-A).
 */
@Service
@Transactional(readOnly = true)
public class BackofficeStudyListService {

    private static final Logger log = LoggerFactory.getLogger(BackofficeStudyListService.class);

    private final BackofficeStudyDao backofficeStudyDao;
    private final StudyParticipantRepository studyParticipantRepository;
    private final StudyRecruitmentRepository studyRecruitmentRepository;
    private final StudyProgramRepository studyProgramRepository;
    private final AccountRepository accountRepository;
    private final ObjectMapper objectMapper;

    public BackofficeStudyListService(
            BackofficeStudyDao backofficeStudyDao,
            StudyParticipantRepository studyParticipantRepository,
            StudyRecruitmentRepository studyRecruitmentRepository,
            StudyProgramRepository studyProgramRepository,
            AccountRepository accountRepository,
            ObjectMapper objectMapper) {
        this.backofficeStudyDao = backofficeStudyDao;
        this.studyParticipantRepository = studyParticipantRepository;
        this.studyRecruitmentRepository = studyRecruitmentRepository;
        this.studyProgramRepository = studyProgramRepository;
        this.accountRepository = accountRepository;
        this.objectMapper = objectMapper;
    }

    /**
     * @param displayTimeZone {@code *Formatted} 를 만들 시간대 — 컨트롤러가 헤더 규칙으로 정한다
     */
    public BackofficeStudyListResponse getStudies(
            BackofficeStudyListFilter filter, int offset, int limit, String displayTimeZone) {
        return getStudies(filter, offset, limit, Instant.now(), displayTimeZone);
    }

    public BackofficeStudyListResponse getStudies(
            BackofficeStudyListFilter filter, int offset, int limit, Instant asOf) {
        return getStudies(filter, offset, limit, asOf, TimeZoneIds.SEOUL);
    }

    /** 대시보드 보드와 목록이 같은 기준 시각으로 모집 여부를 판정한다. */
    public BackofficeStudyListResponse getStudies(
            BackofficeStudyListFilter filter,
            int offset,
            int limit,
            Instant asOf,
            String displayTimeZone) {
        validate(filter, offset, limit);
        long total = backofficeStudyDao.count(filter, asOf);
        if (total == 0) {
            return new BackofficeStudyListResponse(List.of(), 0, offset, limit, displayTimeZone);
        }
        List<Study> studies = backofficeStudyDao.getStudies(filter, asOf, offset, limit);
        if (studies.isEmpty()) {
            return new BackofficeStudyListResponse(
                    List.of(), total, offset, limit, displayTimeZone);
        }
        return new BackofficeStudyListResponse(
                toSummaries(studies, asOf, displayTimeZone), total, offset, limit, displayTimeZone);
    }

    public AdminStudySearchResponse searchStudies(
            String keyword,
            StudyKind studyKind,
            List<StudyStatus> statuses,
            int offset,
            int limit) {
        if (keyword == null) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "keyword 값이 비어 있습니다.");
        }
        BackofficeStudyListFilter filter =
                new BackofficeStudyListFilter(
                        null,
                        studyKind,
                        null,
                        null,
                        null,
                        null,
                        BackofficeStudySort.ID_DESC,
                        keyword,
                        null,
                        null,
                        statuses);
        validate(filter, offset, limit);
        Instant asOf = Instant.now();
        long total = backofficeStudyDao.count(filter, asOf);
        if (total == 0) {
            return new AdminStudySearchResponse(List.of(), 0, offset, limit);
        }
        List<AdminStudySearchResponse.Item> items =
                backofficeStudyDao.getIdAndTitles(filter, asOf, offset, limit).stream()
                        .map(row -> new AdminStudySearchResponse.Item(row.id(), row.title()))
                        .toList();
        return new AdminStudySearchResponse(items, total, offset, limit);
    }

    private void validate(BackofficeStudyListFilter filter, int offset, int limit) {
        if (filter.statuses() != null
                && (filter.status() != null
                        || filter.statuses().isEmpty()
                        || filter.statuses().contains(null))) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT, "statuses: status와 함께 지정하거나 비울 수 없습니다.");
        }
        if (filter.recruitStatus() != null && filter.recruitFilter() != null) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT, "recruitStatus와 recruitFilter는 함께 지정할 수 없습니다.");
        }
        if (filter.keyword() != null && filter.keyword().isBlank()) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "keyword 값이 비어 있습니다.");
        }
        validatePage(offset, limit);
        if (filter.effectiveSort() == BackofficeStudySort.RECRUITMENT
                && filter.status() != StudyStatus.OPEN) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT, "sort=RECRUITMENT 는 status=OPEN 과 함께 요청해야 합니다.");
        }
    }

    private static void validatePage(int offset, int limit) {
        if (offset < 0 || limit < 1 || limit > 100) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "offset·limit 이 올바르지 않습니다.");
        }
    }

    private List<BackofficeStudyListResponse.StudySummary> toSummaries(
            List<Study> studies, Instant asOf, String displayTimeZone) {
        if (studies.isEmpty()) {
            return List.of();
        }
        List<Long> studyIds = studies.stream().map(Study::getId).toList();

        Map<Long, StudyRecruitment> latestRecruitments =
                studyRecruitmentRepository.findLatestByStudyIdIn(studyIds).stream()
                        .collect(
                                Collectors.toMap(
                                        StudyRecruitment::getStudyId, r -> r, (a, b) -> a));

        // 정원을 차지하는 인원 — 명부 ACTIVE 중 정원 역할 (결정 D4-A, study-recruit-status/spec.md)
        Map<Long, Long> capacityHolders =
                studyParticipantRepository
                        .countCapacityHoldersByStudyIds(studyIds, ParticipantRole.CAPACITY_ROLES)
                        .stream()
                        .collect(Collectors.toMap(row -> (Long) row[0], row -> (Long) row[1]));
        // 보이는 인원 — 끝난 스터디는 완료자를 센다. 「인원」 정렬(BackofficeStudyQueryDao.CREW_COUNT)과 같은 기준
        Map<Long, Long> crewCounts =
                studyParticipantRepository
                        .countCrewByStudyIds(studyIds, ParticipantRole.CAPACITY_ROLES)
                        .stream()
                        .collect(Collectors.toMap(row -> (Long) row[0], row -> (Long) row[1]));

        Map<Long, StudyProgram> programs =
                studyProgramRepository
                        .findAllByIdIn(
                                studies.stream().map(Study::getProgramId).distinct().toList())
                        .stream()
                        .collect(Collectors.toMap(StudyProgram::getId, p -> p));

        // 생성자 · 담당 캡틴 — 한 번에 받는다(행마다 부르면 N+1)
        List<Long> accountIds =
                studies.stream()
                        .flatMap(s -> Stream.of(s.getCreatedBy(), s.getOwnerCaptainId()))
                        .filter(Objects::nonNull)
                        .distinct()
                        .toList();
        Map<Long, Account> accounts =
                accountIds.isEmpty()
                        ? Map.of()
                        : accountRepository.findAllById(accountIds).stream()
                                .collect(Collectors.toMap(Account::getId, a -> a));

        return studies.stream()
                .map(
                        study -> {
                            StudyRecruitment recruitment = latestRecruitments.get(study.getId());
                            Integer capacity =
                                    recruitment != null
                                            ? recruitment.getRecruitmentCapacity()
                                            : null;
                            Instant deadline =
                                    recruitment != null ? recruitment.getRecruitDeadlineAt() : null;
                            long capacityHolderCount =
                                    capacityHolders.getOrDefault(study.getId(), 0L);
                            long crewCount = crewCounts.getOrDefault(study.getId(), 0L);
                            StudyProgram program =
                                    Optional.ofNullable(programs.get(study.getProgramId()))
                                            .orElseThrow(
                                                    () ->
                                                            new BusinessException(
                                                                    ErrorCode.NOT_FOUND,
                                                                    "스터디 프로그램을 찾을 수 없습니다: "
                                                                            + study
                                                                                    .getProgramId()));
                            RecruitmentTimeZones timeZones =
                                    recruitment != null
                                            ? recruitment.timeZones()
                                            : RecruitmentTimeZones.UNSET;
                            return new BackofficeStudyListResponse.StudySummary(
                                    study.getId(),
                                    study.getProgramId(),
                                    study.getTitle(),
                                    study.statusAsOf(asOf),
                                    study.getCategory(),
                                    program.getStudyKind(),
                                    capacity,
                                    crewCount,
                                    study.recruitStatus(
                                            capacityHolderCount, deadline, capacity, asOf),
                                    recruitment != null ? recruitment.getStartAt() : null,
                                    deadline,
                                    TimeZoneFormatService.formatDeadline(
                                            deadline, displayTimeZone, asOf),
                                    study.getStartAt(),
                                    TimeZoneFormatService.format(
                                            study.getStartAt(), displayTimeZone),
                                    RecruitmentTimeZonesView.from(timeZones),
                                    timeZones.label(),
                                    hasQuestions(study.getApplicationForm()),
                                    study.getCreatedBy() == null
                                            ? null
                                            : Optional.ofNullable(
                                                            accounts.get(study.getCreatedBy()))
                                                    .map(Account::getNickname)
                                                    .orElse(null),
                                    ownerCaptain(study, accounts),
                                    cohortMonth(study, program));
                        })
                .toList();
    }

    private static OwnerCaptainResponse.OwnerCaptain ownerCaptain(
            Study study, Map<Long, Account> accounts) {
        if (study.getOwnerCaptainId() == null) return null;
        Account captain = accounts.get(study.getOwnerCaptainId());
        return captain == null
                ? null
                : new OwnerCaptainResponse.OwnerCaptain(captain.getId(), captain.getNickname());
    }

    private static String cohortMonth(Study study, StudyProgram program) {
        if (program.getStudyKind() != StudyKind.CLUB) return null;
        YearMonth month = study.clubCohortMonth();
        return month == null ? null : month.toString();
    }

    private boolean hasQuestions(String applicationForm) {
        if (applicationForm == null || applicationForm.isBlank()) return false;
        try {
            JsonNode root = objectMapper.readTree(applicationForm);
            if (root.isTextual()) {
                root = objectMapper.readTree(root.asText());
            }
            JsonNode questions = root.isArray() ? root : root.get("questions");
            return questions != null && questions.isArray() && questions.size() > 0;
        } catch (Exception e) {
            log.warn("신청 폼 파싱 실패 — 폼 없음으로 처리", e);
            return false;
        }
    }
}
