package com.studyclub.api.auth.dto;

import com.studyclub.api.auth.validation.ProfileLocationFields;
import com.studyclub.api.auth.validation.ValidCountryCode;
import com.studyclub.api.auth.validation.ValidJobTitle;
import com.studyclub.api.auth.validation.ValidNickname;
import com.studyclub.api.auth.validation.ValidProfileLocation;
import com.studyclub.api.auth.validation.ValidRealName;
import com.studyclub.api.auth.validation.ValidTimeZone;
import com.studyclub.domain.account.AccountConsent;
import com.studyclub.domain.account.LeaveReason;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;

/**
 * ACCOUNT 리소스(POST /accounts/onboarding, /api/me) DTO 모음. 로그인/토큰 응답 DTO({@link AuthDtos})와는 관심사가 달라
 * 분리한다 — 여긴 "가입 완료 이후의 계정 관리" 쪽이다.
 */
public final class AccountDtos {

    private AccountDtos() {}

    /**
     * 온보딩 완료 요청 (POST /accounts/onboarding). 만 14세 이상 확인 · 약관 3종 · 이름 · 닉네임 · 직군 · 거주 지역 · 타임존. 형식
     * 검증(400)은 여기서 전부 끝낸다 — 여러 필드가 동시에 틀려도 {@code GlobalExceptionHandler.handleValidation} 이 한 응답에
     * 콤마로 모아 준다. 닉네임 중복(409)은 DB 조회가 필요한 규칙이라 서비스 계층의 몫이다.
     */
    @ValidProfileLocation
    public record OnboardingRequest(
            @Schema(
                            description = "만 14세 이상이라는 본인 확인. 최초 온보딩에 true 필수이며 별도 저장하지 않습니다.",
                            example = "true")
                    @NotNull(message = "만 14세 이상 여부를 확인해야 합니다") @AssertTrue(message = "만 14세 이상이어야 가입할 수 있습니다") Boolean age14Confirmed,
            @AssertTrue(message = "약관에 동의해야 합니다") boolean termsOfServiceAgreed,
            @AssertTrue(message = "개인정보 수집·이용에 동의해야 합니다") boolean privacyPolicyAgreed,
            @NotNull(message = "마케팅 수신 동의 여부는 필수입니다") Boolean marketingAgreed,
            @NotBlank(message = "이름은 필수입니다") @ValidRealName String realName,
            @NotBlank(message = "닉네임은 필수입니다") @ValidNickname String nickname,
            @NotBlank(message = "직군은 필수입니다") @ValidJobTitle String jobTitle,
            @NotBlank(message = "국가는 필수입니다") @ValidCountryCode String countryCode,
            @NotBlank(message = "도시는 필수입니다") String city,
            @NotBlank(message = "타임존은 필수입니다") @ValidTimeZone String timeZone,
            @Schema(
                            description =
                                    "브라우저 GA4 client_id (_ga 쿠키의 끝 두 마디). 선택 — 가입 이벤트의 유입 귀속에만 쓰고 저장하지 않습니다.",
                            example = "1234567890.1700000000")
                    String gaClientId)
            implements ProfileLocationFields {}

    /**
     * 프로필 수정 요청 (PATCH /api/me). 닉네임·이름·직군·거주 지역·타임존 모두 필수 — 부분 갱신이 없다. 온보딩과 같은 검증기를 써야 두 화면이 같은 값을
     * 두고 다른 말을 하지 않는다.
     */
    @ValidProfileLocation
    public record UpdateProfileRequest(
            @NotBlank(message = "닉네임은 필수입니다") @ValidNickname String nickname,
            @NotBlank(message = "이름은 필수입니다") @ValidRealName String realName,
            @NotBlank(message = "직군은 필수입니다") @ValidJobTitle String jobTitle,
            @NotBlank(message = "국가는 필수입니다") @ValidCountryCode String countryCode,
            @NotBlank(message = "도시는 필수입니다") String city,
            @NotBlank(message = "타임존은 필수입니다") @ValidTimeZone String timeZone)
            implements ProfileLocationFields {}

    /**
     * 기존 회원 보충 입력 요청 (POST /api/me/profile-completion). 닉네임·타임존은 받지 않는다. {@code
     * thirdPartyTransferAgreed} 의 필수 여부는 요청 시점의 디스코드 연동 여부로 서버가 정하므로 여기서는 누락을 허용한다.
     */
    @ValidProfileLocation
    public record ProfileCompletionRequest(
            @NotBlank(message = "이름은 필수입니다") @ValidRealName String realName,
            @NotBlank(message = "직군은 필수입니다") @ValidJobTitle String jobTitle,
            @NotBlank(message = "국가는 필수입니다") @ValidCountryCode String countryCode,
            @NotBlank(message = "도시는 필수입니다") String city,
            @NotNull(message = "개인정보 추가 수집·이용 동의는 필수입니다") @AssertTrue(message = "개인정보 추가 수집·이용에 동의해야 합니다") Boolean additionalPrivacyAgreed,
            Boolean thirdPartyTransferAgreed)
            implements ProfileLocationFields {}

    /**
     * 프로필 사진 연결 요청 (PUT /api/me/profile-image). 번호만 받는다 — 주소 문자열을 받으면 외부 이미지·추적 픽셀을 꽂을 수 있다. 검증
     * 어노테이션을 안 붙이는 이유: 번호가 없든 틀리든 서비스가 같은 문구로 400 을 낸다 — 어떤 번호가 존재하는지 응답으로 알 수 없게.
     */
    public record UpdateProfileImageRequest(Long fileId) {}

    /** 마케팅 수신 동의 변경 요청 (PUT /api/me/marketing-consent). false 도 정상값이라 누락만 막는다. */
    public record UpdateMarketingConsentRequest(
            @NotNull(message = "마케팅 수신 동의 여부는 필수입니다") Boolean agreed) {}

    /** 마케팅 수신 동의 현재 값. {@code agreedAt} 은 지금 값으로 정한 시각이고, 동의 행이 없으면 null 이다. */
    public record MarketingConsentView(boolean agreed, Instant agreedAt) {

        public static MarketingConsentView from(AccountConsent consent) {
            return new MarketingConsentView(consent.isAgreed(), consent.getAgreedAt());
        }

        public static MarketingConsentView notAgreed() {
            return new MarketingConsentView(false, null);
        }
    }

    /**
     * 회원 탈퇴 요청 (DELETE /api/me). {@code reason} 은 선택 — 정해진 값 셋({@link LeaveReason}) 중 하나만 받는다. 자유
     * 문장은 집계가 안 되므로 애초에 받지 않는다 — 정해진 값 밖의 문자열은 역직렬화 단계에서 {@code HttpMessageNotReadableException} 으로
     * 걸러져 {@code GlobalExceptionHandler} 가 400 INVALID_INPUT 으로 응답한다.
     */
    public record LeaveRequest(LeaveReason reason) {}

    /**
     * 디스코드 계정 연동 요청 (POST /api/me/discord/link). 바디에 {@code discordId}·{@code handle} 이 있어도 읽지 않는다
     * — 값은 서버가 디스코드에서 받는다.
     */
    public record DiscordLinkRequest(
            @NotBlank(message = "code 는 필수입니다") String code,
            @NotNull(message = "개인정보 제3자 제공 및 국외 이전 동의는 필수입니다") @AssertTrue(message = "개인정보 제3자 제공 및 국외 이전에 동의해야 합니다") Boolean thirdPartyTransferAgreed) {}
}
