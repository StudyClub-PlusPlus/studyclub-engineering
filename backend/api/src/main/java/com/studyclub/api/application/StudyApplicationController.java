package com.studyclub.api.application;

import com.studyclub.api.application.StudyApplicationRequests.SubmitStudyApplicationRequest;
import com.studyclub.api.application.StudyApplicationResponses.MyStudyApplicationResponse;
import com.studyclub.api.auth.security.RequireOnboarding;
import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.net.URI;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "스터디 신청", description = "크루가 모집 중인 스터디에 신청한다")
@SecurityRequirement(name = "bearerAuth")
@RestController
@RequestMapping("/api/studies/{studyId}/applications")
public class StudyApplicationController {

    private final StudyApplicationService studyApplicationService;

    public StudyApplicationController(StudyApplicationService studyApplicationService) {
        this.studyApplicationService = studyApplicationService;
    }

    @Operation(
            summary = "스터디 신청 제출",
            description =
                    """
                    열려 있는 모집 회차에 신청서를 한 번 저장합니다.
                    디스코드 연동 회원만 신청할 수 있습니다. 제출한 별명은 신청서에 저장하고, 계정 별명이 비어 있을 때만 계정에도 저장합니다.
                    온보딩 미완료는 403 ONBOARDING_REQUIRED, 프로필 미완성은 403 PROFILE_REQUIRED 입니다.
                    이미 신청했거나 모집이 마감됐거나 정원이 가득 차면 CONFLICT입니다.
                    보낸 questionVersion 이 지금 신청 폼과 다르면 409 APPLICATION_FORM_CHANGED 입니다.""")
    @RequireOnboarding
    @PostMapping
    public ResponseEntity<Void> submit(
            @Parameter(description = "신청할 스터디 ID", example = "1") @PathVariable Long studyId,
            @RequestBody SubmitStudyApplicationRequest request,
            Authentication authentication) {
        Long applicationId =
                studyApplicationService.submit(
                        authenticatedAccountId(authentication), studyId, request);
        return ResponseEntity.created(
                        URI.create("/api/studies/" + studyId + "/applications/" + applicationId))
                .build();
    }

    @Operation(
            summary = "내 신청 여부 조회",
            description =
                    """
                    열려 있는 모집 회차(없으면 가장 최근 회차)에 내 신청서가 있는지 반환합니다.
                    신청하지 않았으면 applied=false이고 applicationId·submittedAt은 null입니다.""")
    @GetMapping("/me")
    public MyStudyApplicationResponse findMine(
            @Parameter(description = "스터디 ID", example = "1") @PathVariable Long studyId,
            Authentication authentication) {
        return studyApplicationService.findMine(authenticatedAccountId(authentication), studyId);
    }

    private Long authenticatedAccountId(Authentication authentication) {
        if (authentication == null || !(authentication.getPrincipal() instanceof Long accountId)) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED);
        }
        return accountId;
    }
}
