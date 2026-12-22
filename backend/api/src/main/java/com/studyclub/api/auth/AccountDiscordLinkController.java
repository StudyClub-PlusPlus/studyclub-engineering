package com.studyclub.api.auth;

import com.studyclub.api.auth.dto.AccountDtos.DiscordLinkRequest;
import com.studyclub.api.auth.security.RequireOnboarding;
import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 디스코드 계정 연동. specs/study-application/spec.md 「디스코드 계정 연동」.
 *
 * <p>연결({@code POST})은 프로필 완성 뒤에만 한다 (specs/profile-fields). 해제({@code DELETE})는 가드를 걸지 않는다 — 보충 입력
 * 전에도 참여 중 스터디가 없으면 해제할 수 있다.
 */
@Tag(name = "디스코드 계정 연동", description = "디스코드 OAuth 인가 코드로 내 계정에 디스코드를 연결")
@SecurityRequirement(name = "bearerAuth")
@RestController
@RequestMapping("/api/me/discord")
@RequiredArgsConstructor
public class AccountDiscordLinkController {

    private final AccountDiscordLinkService accountDiscordLinkService;

    @Operation(summary = "디스코드 계정 연동 — 길드 멤버만, 같은 계정·같은 ID 재연동은 성공")
    @RequireOnboarding
    @PostMapping("/link")
    public ResponseEntity<DiscordLinkResponse> link(
            Authentication authentication, @Valid @RequestBody DiscordLinkRequest request) {
        if (authentication == null || !(authentication.getPrincipal() instanceof Long accountId)) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED);
        }
        boolean joinedGuild = accountDiscordLinkService.link(accountId, request.code());
        return ResponseEntity.ok(new DiscordLinkResponse(joinedGuild));
    }

    /**
     * @param joinedGuild 이번 연동에서 스터디클럽 서버에 새로 들어갔는가 — 신청 창이 「서버에 들어왔다 · 규칙 동의가 남았다」 를 띄운다
     */
    public record DiscordLinkResponse(boolean joinedGuild) {}

    @Operation(summary = "디스코드 계정 연결 해제 — 참여 중인 스터디가 있으면 409, 연동 안 된 계정도 204")
    @DeleteMapping("/link")
    public ResponseEntity<Void> unlink(Authentication authentication) {
        if (authentication == null || !(authentication.getPrincipal() instanceof Long accountId)) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED);
        }
        accountDiscordLinkService.unlink(accountId);
        return ResponseEntity.noContent().build();
    }
}
