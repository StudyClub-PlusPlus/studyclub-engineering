package com.studyclub.api.calendar;

import com.studyclub.api.auth.security.RequireOnboarding;
import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "구글 캘린더 연동", description = "내 스터디룸 캘린더 연동 (specs/calendar)")
@SecurityRequirement(name = "bearerAuth")
@RestController
@RequestMapping("/api/me/calendar-connection")
@RequireOnboarding
public class CalendarConnectionController {

    private final CalendarConnectionService connectionService;

    public CalendarConnectionController(CalendarConnectionService connectionService) {
        this.connectionService = connectionService;
    }

    @Operation(summary = "연동 상태 조회")
    @GetMapping
    public CalendarConnectionResponses.CalendarStatusResponse status(
            Authentication authentication) {
        return connectionService.status(accountId(authentication));
    }

    @Operation(summary = "Google 동의 화면 주소")
    @PostMapping("/authorization")
    public CalendarConnectionResponses.CalendarAuthorizationResponse authorization(
            Authentication authentication) {
        return connectionService.authorization(accountId(authentication));
    }

    @Operation(summary = "연동 접수")
    @PostMapping
    public ResponseEntity<CalendarConnectionResponses.CalendarConnectAcceptedResponse> connect(
            Authentication authentication, @Valid @RequestBody ConnectRequest request) {
        var body =
                connectionService.connect(
                        accountId(authentication), request.code(), request.state());
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(body);
    }

    @Operation(summary = "연동 해제")
    @DeleteMapping
    public CalendarConnectionResponses.CalendarDisconnectResponse disconnect(
            Authentication authentication) {
        return connectionService.disconnect(accountId(authentication));
    }

    private static long accountId(Authentication authentication) {
        if (authentication == null || !(authentication.getPrincipal() instanceof Long id)) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED);
        }
        return id;
    }

    public record ConnectRequest(
            @NotBlank @Size(max = 2000) String code, @NotBlank @Size(max = 2000) String state) {}
}
