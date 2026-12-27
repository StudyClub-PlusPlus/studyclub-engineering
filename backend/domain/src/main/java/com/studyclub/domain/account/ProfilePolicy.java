package com.studyclub.domain.account;

import com.studyclub.common.profile.JobPreset;
import com.studyclub.common.profile.ProfileLocations;
import com.studyclub.common.validation.JsTrim;

/**
 * 이름 · 직군 · 거주 지역 형식 규칙 (specs/profile-fields/spec.md 「검증」). 온보딩 · 보충 입력 · 프로필 수정이 이 한 벌을 쓴다. 닉네임
 * 정책처럼 웹 계층을 모르는 순수 규칙이고, 호출 전 {@link #normalize} 를 거친 값을 넘긴다.
 */
public final class ProfilePolicy {

    public static final int REAL_NAME_MAX = 12;
    public static final int JOB_CUSTOM_MAX = 10;
    public static final int NICKNAME_CITY_MAX = 8;
    public static final int DISCORD_NICKNAME_MAX = 32;

    /** 서버 별명({@code 이름/직군/지역})의 구분자라 이름 · 직군에 들어갈 수 없다. */
    private static final char SEPARATOR = '/';

    private static final String FORBIDDEN_CHAR_MESSAGE = "'/' · 줄바꿈 · 이모지는 쓸 수 없습니다";

    private ProfilePolicy() {}

    /** 저장하는 값은 앞뒤 공백을 지운 값이다. 화면의 JS {@code trim()} 과 같은 기준이라 NBSP · BOM 만 있는 값은 빈 값이다. */
    public static String normalize(String raw) {
        return JsTrim.trim(raw);
    }

    public static String realNameViolation(String normalized) {
        if (normalized == null || normalized.isEmpty()) {
            return "이름은 필수입니다";
        }
        if (normalized.codePointCount(0, normalized.length()) > REAL_NAME_MAX) {
            return "1~" + REAL_NAME_MAX + "자여야 합니다";
        }
        return forbiddenCharViolation(normalized);
    }

    public static String jobTitleViolation(String normalized) {
        if (normalized == null || normalized.isEmpty()) {
            return "직군은 필수입니다";
        }
        if (JobPreset.ofCode(normalized).isPresent()) {
            return null;
        }
        if (normalized.codePointCount(0, normalized.length()) > JOB_CUSTOM_MAX) {
            return "직접 입력은 1~" + JOB_CUSTOM_MAX + "자여야 합니다";
        }
        return forbiddenCharViolation(normalized);
    }

    /** 국가 코드는 대문자만 받는다. 대소문자를 바꿔 주지 않는다. */
    public static String countryCodeViolation(String countryCode) {
        if (countryCode == null || countryCode.isEmpty()) {
            return "국가는 필수입니다";
        }
        return ProfileLocations.hasCountry(countryCode) ? null : "지원하지 않는 국가입니다";
    }

    /** 그 국가의 도시 목록에 있는 표준 영문 이름과 정확히 일치해야 한다. 국가가 틀렸으면 국가 쪽 위반이 먼저라 여기서는 보지 않는다. */
    public static String cityViolation(String countryCode, String city) {
        if (city == null || city.isEmpty()) {
            return "도시는 필수입니다";
        }
        if (!ProfileLocations.hasCountry(countryCode)) {
            return null;
        }
        return ProfileLocations.find(countryCode, city).isPresent() ? null : "선택한 국가의 도시가 아닙니다";
    }

    /** 서버 별명 {@code 이름/직군/지역}. 지역은 화면 언어와 상관없이 한국어 도시명(약칭 매핑 포함)이다. */
    public static String serverNickname(
            String realName, String jobTitle, String countryCode, String city) {
        String region =
                ProfileLocations.find(countryCode, city)
                        .map(ProfileLocations.City::nicknameCity)
                        .orElseThrow(
                                () ->
                                        new IllegalArgumentException(
                                                "지역 표에 없는 도시: " + countryCode + ":" + city));
        return realName + SEPARATOR + jobTitle + SEPARATOR + region;
    }

    /**
     * 제어 문자(줄바꿈 · 탭 포함, {@code \p{Cc}}) 검사. trim 이 앞뒤의 줄바꿈 · 탭을 지우기 전에 받은 원문에 해야 한다 — 정리한 값만 보면
     * 「홍길동\n」 · 「\t백엔드」 가 통과해 화면과 서버의 판정이 달라진다. 길이 검사와 저장은 정리한 값이다.
     */
    public static String controlCharViolation(String raw) {
        if (raw == null) {
            return null;
        }
        return raw.codePoints().anyMatch(cp -> Character.getType(cp) == Character.CONTROL)
                ? FORBIDDEN_CHAR_MESSAGE
                : null;
    }

    private static String forbiddenCharViolation(String normalized) {
        boolean forbidden =
                normalized
                        .codePoints()
                        .anyMatch(
                                cp ->
                                        cp == SEPARATOR
                                                || Character.getType(cp) == Character.CONTROL
                                                || Character.isExtendedPictographic(cp));
        return forbidden ? FORBIDDEN_CHAR_MESSAGE : null;
    }
}
