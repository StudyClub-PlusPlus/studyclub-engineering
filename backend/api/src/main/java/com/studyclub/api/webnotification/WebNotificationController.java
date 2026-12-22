package com.studyclub.api.webnotification;

import com.studyclub.api.auth.security.RequireOnboarding;
import com.studyclub.api.webnotification.WebNotificationResponses.Content;
import com.studyclub.api.webnotification.WebNotificationResponses.Page;
import com.studyclub.api.webnotification.WebNotificationResponses.Read;
import com.studyclub.api.webnotification.WebNotificationResponses.ReadAll;
import com.studyclub.api.webnotification.WebNotificationResponses.UnreadCount;
import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.webnotification.WebNotificationCategory;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 내 웹 알림 (specs/web-notification/spec.md, POL-0013). 본인 수신함만 다룬다 — 알림을 만드는 API 는 없다. */
@Tag(name = "내 알림", description = "회원 웹 알림 — 목록 · 미읽음 개수 · 원문 · 읽음 · 모두 읽음")
@RestController
@RequestMapping("/api/me/notifications")
public class WebNotificationController {

    private final WebNotificationQueryService queryService;
    private final WebNotificationContentService contentService;
    private final WebNotificationReadAllService readAllService;

    public WebNotificationController(
            WebNotificationQueryService queryService,
            WebNotificationContentService contentService,
            WebNotificationReadAllService readAllService) {
        this.queryService = queryService;
        this.contentService = contentService;
        this.readAllService = readAllService;
    }

    @Operation(
            summary = "내 알림 목록",
            description = "발생 시각 최신순 커서 조회(기본 20건). 첫 요청이 스냅샷 경계를 정해 커서에 담는다. 온보딩을 마친 회원만.")
    @RequireOnboarding
    @SecurityRequirement(name = "bearerAuth")
    @GetMapping
    public Page list(
            @RequestParam(defaultValue = "false") boolean unreadOnly,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String cursor,
            @RequestParam(defaultValue = "20") int limit,
            Authentication authentication) {
        return queryService.list(
                accountId(authentication), unreadOnly, parseCategory(category), cursor, limit);
    }

    @Operation(summary = "미읽음 개수", description = "헤더 배지 · 탭 복귀용 가벼운 갱신.")
    @RequireOnboarding
    @SecurityRequirement(name = "bearerAuth")
    @GetMapping("/unread-count")
    public UnreadCount unreadCount(Authentication authentication) {
        return queryService.unreadCount(accountId(authentication));
    }

    @Operation(
            summary = "알림 원문",
            description = "공지 · 행사 안내/취소 메일 원문. 원본 수신 기록에 본인이 있어야 한다. 읽음은 바꾸지 않는다.")
    @RequireOnboarding
    @SecurityRequirement(name = "bearerAuth")
    @GetMapping("/{notificationId}/content")
    public Content content(@PathVariable Long notificationId, Authentication authentication) {
        return contentService.content(accountId(authentication), notificationId);
    }

    @Operation(summary = "개별 읽음", description = "멱등. 이미 읽었으면 최초 readAt 을 그대로 준다.")
    @RequireOnboarding
    @SecurityRequirement(name = "bearerAuth")
    @PutMapping("/{notificationId}/read")
    public Read read(@PathVariable Long notificationId, Authentication authentication) {
        return queryService.markRead(accountId(authentication), notificationId);
    }

    @Operation(
            summary = "모두 읽음",
            description =
                    "Idempotency-Key(UUID v4) 필수. 처리 범위를 먼저 따로 커밋해 고정하므로 같은 키 재시도는 첫 범위만 적용한다.")
    @RequireOnboarding
    @SecurityRequirement(name = "bearerAuth")
    @PostMapping("/read-all")
    public ReadAll readAll(
            @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
            Authentication authentication) {
        return readAllService.markAll(accountId(authentication), idempotencyKey);
    }

    private static Long accountId(Authentication authentication) {
        return (Long) authentication.getPrincipal();
    }

    private static WebNotificationCategory parseCategory(String category) {
        if (category == null || category.isBlank()) {
            return null;
        }
        try {
            return WebNotificationCategory.valueOf(category);
        } catch (IllegalArgumentException e) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "category 값이 올바르지 않습니다.");
        }
    }
}
