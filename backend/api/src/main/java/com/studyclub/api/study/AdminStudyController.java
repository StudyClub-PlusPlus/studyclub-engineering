package com.studyclub.api.study;

import com.studyclub.api.auth.security.RequireAdmin;
import com.studyclub.api.discord.StudyDiscordLinkService;
import com.studyclub.api.timezone.DisplayTimeZoneResolver;
import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.study.ClubPeriod;
import com.studyclub.domain.study.RecruitStatus;
import com.studyclub.domain.study.StudyCategory;
import com.studyclub.domain.study.StudyKind;
import com.studyclub.domain.study.StudyStatus;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.net.URI;
import java.time.Instant;
import java.util.Set;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 백오피스의 스터디 — 목록·상세·등록·수정·삭제·공개·운영 종료. 캡틴만 ({@code @RequireAdmin}).
 *
 * <p>사용자 사이트는 {@link StudyController}({@code /api/studies})를 쓴다. 로직은 {@link StudyService} 를 같이 쓴다 —
 * specs/study/spec.md 「관객별 엔드포인트」 · specs/authz-guards/spec.md
 */
@Tag(name = "백오피스 스터디", description = "캡틴이 스터디를 조회·등록·수정·삭제한다")
@RequireAdmin
@SecurityRequirement(name = "bearerAuth")
@RestController
@RequestMapping("/api/admin/studies")
public class AdminStudyController {

    private static final Set<String> LIST_QUERY_PARAMETERS =
            Set.of(
                    "category",
                    "studyKind",
                    "status",
                    "studyId",
                    "visibility",
                    "recruitStatus",
                    "recruitFilter",
                    "keyword",
                    "hasApplicationForm",
                    "sort",
                    "displayTimeZone",
                    "offset",
                    "limit");

    private static final Set<String> SEARCH_QUERY_PARAMETERS =
            Set.of("keyword", "studyKind", "statuses", "offset", "limit");

    private final BackofficeStudyListService backofficeStudyListService;
    private final StudyService studyService;
    private final StudyDiscordLinkService studyDiscordLinkService;
    private final DisplayTimeZoneResolver displayTimeZoneResolver;
    private final AdminStudyCloseService adminStudyCloseService;
    private final AdminStudyRecruitmentService adminStudyRecruitmentService;
    private final AdminNextCohortService adminNextCohortService;
    private final StudyCaptainGuard studyCaptainGuard;

    public AdminStudyController(
            BackofficeStudyListService backofficeStudyListService,
            StudyService studyService,
            StudyDiscordLinkService studyDiscordLinkService,
            DisplayTimeZoneResolver displayTimeZoneResolver,
            AdminStudyCloseService adminStudyCloseService,
            AdminStudyRecruitmentService adminStudyRecruitmentService,
            AdminNextCohortService adminNextCohortService,
            StudyCaptainGuard studyCaptainGuard) {
        this.backofficeStudyListService = backofficeStudyListService;
        this.studyService = studyService;
        this.studyDiscordLinkService = studyDiscordLinkService;
        this.displayTimeZoneResolver = displayTimeZoneResolver;
        this.adminStudyCloseService = adminStudyCloseService;
        this.adminStudyRecruitmentService = adminStudyRecruitmentService;
        this.adminNextCohortService = adminNextCohortService;
        this.studyCaptainGuard = studyCaptainGuard;
    }

    @Operation(
            summary = "백오피스 스터디 목록 조회",
            description =
                    "ADMIN만 호출 가능. DRAFT 포함 전 상태. 모집 판정은 최신 회차 신청서 수 기준."
                            + " 검색·필터·열별 정렬 후 서버에서 페이지를 조회한다(specs/dashboard/spec.md 4.4).")
    @GetMapping
    public BackofficeStudyListResponse list(
            @RequestParam(required = false) StudyCategory category,
            @RequestParam(required = false) StudyKind studyKind,
            @RequestParam(required = false) StudyStatus status,
            @RequestParam(required = false) java.util.List<StudyStatus> statuses,
            @RequestParam(required = false) Long studyId,
            @RequestParam(required = false) StudyVisibility visibility,
            @RequestParam(required = false) RecruitStatus recruitStatus,
            @RequestParam(required = false) AdminStudyRecruitFilter recruitFilter,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) Boolean hasApplicationForm,
            @RequestParam(required = false) BackofficeStudySort sort,
            @RequestParam(required = false) String displayTimeZone,
            @RequestParam(defaultValue = "0") int offset,
            @RequestParam(defaultValue = "20") int limit,
            HttpServletRequest request,
            Authentication authentication) {
        rejectEmptyQuery(request, LIST_QUERY_PARAMETERS);
        return backofficeStudyListService.getStudies(
                new BackofficeStudyListFilter(
                        category,
                        studyKind,
                        status,
                        studyId,
                        visibility,
                        recruitStatus,
                        sort,
                        keyword,
                        hasApplicationForm,
                        recruitFilter,
                        statuses),
                offset,
                limit,
                displayTimeZone(displayTimeZone, authentication));
    }

    @Operation(
            summary = "백오피스 스터디 검색",
            description =
                    "ADMIN만 호출 가능. 제목·한 줄 소개로 찾아 ID·제목만 돌려준다. keyword 는 필수,"
                            + " studyKind·statuses 는 선택(specs/study/spec.md 스터디 검색).")
    @GetMapping("/search")
    public AdminStudySearchResponse search(
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) StudyKind studyKind,
            @RequestParam(required = false) java.util.List<StudyStatus> statuses,
            @RequestParam(defaultValue = "0") int offset,
            @RequestParam(defaultValue = "20") int limit,
            HttpServletRequest request) {
        rejectEmptyQuery(request, SEARCH_QUERY_PARAMETERS);
        return backofficeStudyListService.searchStudies(
                keyword, studyKind, statuses, offset, limit);
    }

    private String displayTimeZone(String query, Authentication authentication) {
        return displayTimeZoneResolver.forBackOffice(
                query, "displayTimeZone", (Long) authentication.getPrincipal());
    }

    /** 선택 Query는 생략할 수 있지만, 키를 보냈다면 빈 값은 유효한 필터가 아니다 (specs/dashboard/spec.md 4.4). */
    private static void rejectEmptyQuery(HttpServletRequest request, Set<String> names) {
        for (String name : names) {
            String[] values = request.getParameterValues(name);
            if (values == null) {
                continue;
            }
            for (String value : values) {
                if (value == null || value.isBlank()) {
                    throw new BusinessException(ErrorCode.INVALID_INPUT, name + " 값이 비어 있습니다.");
                }
                if (name.equals("hasApplicationForm")
                        && !value.equals("true")
                        && !value.equals("false")) {
                    throw new BusinessException(
                            ErrorCode.INVALID_INPUT, "hasApplicationForm은 true 또는 false여야 합니다.");
                }
            }
        }
    }

    @Operation(
            summary = "새 클럽 첫 기수의 기본 진행 기간",
            description = "ADMIN만 호출 가능. 작성 시각(KST) 다음 달의 클럽 기간 (POL-0012 「기수 기간」).")
    @GetMapping("/club-period")
    public ClubPeriodResponse clubPeriod(Authentication authentication) {
        studyCaptainGuard.assertCaptain((Long) authentication.getPrincipal(), "스터디 등록 권한이 없습니다.");
        return ClubPeriodResponse.of(ClubPeriod.following(Instant.now()));
    }

    @Operation(summary = "다음 달 기수 날짜 미리보기", description = "ADMIN만 호출 가능. 클럽 기수가 아니면 400.")
    @GetMapping("/{studyId}/next-cohort")
    public NextCohortPreviewResponse nextCohortPreview(
            @PathVariable Long studyId, Authentication authentication) {
        return adminNextCohortService.preview((Long) authentication.getPrincipal(), studyId);
    }

    @Operation(
            summary = "백오피스 스터디 상세 조회",
            description =
                    "ADMIN만 호출 가능. DRAFT 도 조회된다. 시각 표시는 displayTimeZone(헤더) → 저장된 헤더 → 프로필 → 서울.")
    @GetMapping("/{studyId}")
    public StudyDetailResponse detail(
            @PathVariable Long studyId,
            @RequestParam(required = false) String displayTimeZone,
            Authentication authentication) {
        return studyService.getDetailForBackOffice(
                studyId, displayTimeZone(displayTimeZone, authentication));
    }

    @Operation(
            summary = "스터디 등록",
            description =
                    "ADMIN만 호출 가능. 등록 후 STATUS=DRAFT 로 비공개. 디스코드 봇이 설정돼 있으면 등록 뒤"
                            + " 디스코드 스터디를 만들어 연결한다 (실패해도 201). 날짜만 보낸 마감 · 시작일 · 종료일은"
                            + " displayTimeZone(헤더) 달력으로 해석한다 — 종료일은 그다음 날 0시에 끝난다.")
    @PostMapping
    public ResponseEntity<Void> create(
            @Valid @RequestBody StudyCreateRequest request,
            @RequestParam(required = false) String displayTimeZone,
            Authentication authentication) {
        Long accountId = (Long) authentication.getPrincipal();
        Long studyId =
                studyService.create(
                        accountId, request, displayTimeZone(displayTimeZone, authentication));
        // 등록 트랜잭션이 커밋된 뒤에 봇을 부른다. 실패해도 등록은 성공이다 (specs/discord-study-link/spec.md)
        studyDiscordLinkService.linkAfterCreate(accountId, studyId);
        return ResponseEntity.created(URI.create("/api/admin/studies/" + studyId)).build();
    }

    @Operation(
            summary = "스터디 수정 (백오피스)",
            description =
                    "ADMIN만 호출 가능 — 네비게이터는 PATCH /api/studies/{studyId} 를 쓴다 (POL-0001)."
                            + " 보낸 필드만 반영한다. 끝난 스터디의 종료일(endAt)은 바꿀 수 없다 (409 STUDY_ENDED).")
    @PatchMapping("/{studyId}")
    public ResponseEntity<Void> update(
            @PathVariable Long studyId,
            @Valid @RequestBody StudyUpdateRequest request,
            @RequestParam(required = false) String displayTimeZone,
            Authentication authentication) {
        studyService.updateFromBackOffice(
                (Long) authentication.getPrincipal(),
                studyId,
                request,
                displayTimeZone(displayTimeZone, authentication));
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "스터디 삭제", description = "ADMIN만 호출 가능. 크루 명단·출석 기록 포함 영구 삭제.")
    @DeleteMapping("/{studyId}")
    public ResponseEntity<Void> delete(@PathVariable Long studyId) {
        studyService.delete(studyId);
        return ResponseEntity.noContent().build();
    }

    @Operation(
            summary = "스터디 공개",
            description = "ADMIN만 호출 가능. DRAFT + 신청 폼 필수. STATUS=OPEN, 최신 모집 회차 START_AT=now.")
    @PostMapping("/{studyId}/publish")
    public ResponseEntity<Void> publish(@PathVariable Long studyId, Authentication authentication) {
        studyService.publish((Long) authentication.getPrincipal(), studyId);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "스터디 공개 취소", description = "ADMIN만 호출 가능. OPEN → DRAFT. 신청·크루·출석 기록 유지.")
    @PostMapping("/{studyId}/unpublish")
    public ResponseEntity<Void> unpublish(
            @PathVariable Long studyId, Authentication authentication) {
        studyService.unpublish((Long) authentication.getPrincipal(), studyId);
        return ResponseEntity.noContent().build();
    }

    @Operation(
            summary = "스터디 운영 종료",
            description =
                    "ADMIN만 호출 가능. ENDED → CLOSED, 되돌릴 수 없다. 그 프로그램의 최신(ID 최대) 기수만."
                            + " 디스코드 채널 삭제는 확인하지 않는다. 완료된 명부는 바꾸지 않고, 남은 완료 전환만 닫기 전에 마친다.")
    @PostMapping("/{studyId}/close")
    public ResponseEntity<Void> close(@PathVariable Long studyId, Authentication authentication) {
        adminStudyCloseService.close((Long) authentication.getPrincipal(), studyId);
        return ResponseEntity.noContent().build();
    }

    @Operation(
            summary = "모집 즉시 마감",
            description =
                    "ADMIN만 호출 가능. 최신 모집 회차의 마감을 지금으로 당긴다. 진행 중이어도 된다. 작성 중 409"
                            + " STUDY_NOT_PUBLISHED, 끝난 스터디 409 STUDY_ENDED, 이미 마감 409"
                            + " RECRUITMENT_ALREADY_CLOSED.")
    @PostMapping("/{studyId}/recruitment/close")
    public ResponseEntity<Void> closeRecruitment(
            @PathVariable Long studyId, Authentication authentication) {
        adminStudyRecruitmentService.closeNow((Long) authentication.getPrincipal(), studyId);
        return ResponseEntity.noContent().build();
    }

    @Operation(
            summary = "추가 모집 열기",
            description =
                    "ADMIN만 호출 가능. 모집이 마감된 공개 스터디에 새 모집 회차를 연다. 진행 중이어도 된다. 정원은 기수 전체 정원이고"
                            + " 지금 인원보다 커야 한다. 날짜만 보낸 마감은 displayTimeZone 달력 23:59:59. 모집이 열려 있으면"
                            + " 409 RECRUITMENT_STILL_OPEN.")
    @PostMapping("/{studyId}/recruitments")
    public ResponseEntity<Void> reopenRecruitment(
            @PathVariable Long studyId,
            @Valid @RequestBody RecruitmentReopenRequest request,
            @RequestParam(required = false) String displayTimeZone,
            Authentication authentication) {
        adminStudyRecruitmentService.reopen(
                (Long) authentication.getPrincipal(),
                studyId,
                request,
                displayTimeZone(displayTimeZone, authentication));
        return ResponseEntity.created(URI.create("/api/admin/studies/" + studyId)).build();
    }

    @Operation(
            summary = "다음 달 기수 만들기",
            description =
                    "ADMIN만 호출 가능. 클럽 기수에서 다음 달 기수를 작성 중(DRAFT)으로 만들고, 이번 기수의 ACTIVE · COMPLETED"
                            + " 참여자를 기본 반 크루로 이어서 참여시킨다 — 신청 답도 옮긴다. 정원은 이어서 참여할 사람 수 이상."
                            + " 클럽 기수가 아니면 400, 다음 달 기수가 이미 있으면 409 (specs/club-cohort/spec.md).")
    @PostMapping("/{studyId}/next-cohort")
    public ResponseEntity<NextCohortResponse> createNextCohort(
            @PathVariable Long studyId,
            @Valid @RequestBody NextCohortRequest request,
            Authentication authentication) {
        NextCohortResponse created =
                adminNextCohortService.create(
                        (Long) authentication.getPrincipal(), studyId, request);
        return ResponseEntity.created(URI.create("/api/admin/studies/" + created.studyId()))
                .body(created);
    }
}
