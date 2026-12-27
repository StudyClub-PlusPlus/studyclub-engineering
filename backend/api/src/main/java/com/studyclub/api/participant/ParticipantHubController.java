package com.studyclub.api.participant;

import com.studyclub.api.auth.security.RequireOnboarding;
import com.studyclub.api.participant.ParticipantHubResponses.MyStudyListResponse;
import com.studyclub.api.participant.ParticipantHubResponses.ParticipatingStudyDetailResponse;
import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 회원 전용 — 온보딩 미완료 계정은 {@code @RequireOnboarding} 가드가 403 ONBOARDING_REQUIRED 로 막는다. 내 스터디룸 조회는 프로필
 * 미완성도 허용한다(기존 스터디 읽기 전용).
 */
@Tag(name = "참가자 허브", description = "로그인한 참가자의 스터디·신청·일정·북마크")
@SecurityRequirement(name = "bearerAuth")
@RequireOnboarding
@RestController
@RequestMapping("/api/me")
public class ParticipantHubController {

    private final ParticipantHubQueryService participantHubQueryService;
    private final MyStudyQueryService myStudyQueryService;

    public ParticipantHubController(
            ParticipantHubQueryService participantHubQueryService,
            MyStudyQueryService myStudyQueryService) {
        this.participantHubQueryService = participantHubQueryService;
        this.myStudyQueryService = myStudyQueryService;
    }

    @Operation(summary = "내 스터디 목록 — 명부 스터디 + 회차별 내 출석")
    @RequireOnboarding(allowIncompleteProfile = true)
    @GetMapping("/studies")
    public MyStudyListResponse getMyStudies(Authentication authentication) {
        return myStudyQueryService.getMyStudies(authenticatedAccountId(authentication));
    }

    @Operation(summary = "내 수강 스터디 상세 조회")
    @RequireOnboarding(allowIncompleteProfile = true)
    @GetMapping("/studies/{studyId}")
    public ParticipatingStudyDetailResponse getParticipatingStudyDetail(
            @PathVariable Long studyId, Authentication authentication) {
        return participantHubQueryService.getParticipatingStudyDetail(
                authenticatedAccountId(authentication), studyId);
    }

    private Long authenticatedAccountId(Authentication authentication) {
        if (authentication == null || !(authentication.getPrincipal() instanceof Long accountId)) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED);
        }
        return accountId;
    }
}
