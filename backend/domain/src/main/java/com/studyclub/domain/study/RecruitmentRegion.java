package com.studyclub.domain.study;

import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

/**
 * 모집 지역 — 스터디가 <b>어느 나라 기준으로 진행되는지</b> 알리는 값이다 (언어 · 활동 시간대). 정확한 시간대가 아니다 (POL-0006, 2026-12-12).
 *
 * <p>화면은 미정 · 한국 · 미국 · 동시 넷만 고른다. 저장 모양({@link RecruitmentTimeZones})은 그대로 두고 대표 시간대로 옮긴다 — 한국 =
 * 서울, 미국 = LA(서부 · 동부를 나누지 않는다), 동시 = 둘 다. 예전 {@code all} 은 동시로, 한국 · 미국 밖 지역만 고른 옛 값은 미정으로 읽는다.
 * Playground {@code regionOf} 와 같은 규칙이다.
 */
public enum RecruitmentRegion {
    UNSET("미정"),
    KR("한국"),
    US("미국"),
    BOTH("동시");

    public static final String KR_ZONE = "Asia/Seoul";
    public static final String US_ZONE = "America/Los_Angeles";

    /** 미국으로 읽는 시간대. 저장은 LA 하나로 하지만 옛 값의 뉴욕 · 시카고 등도 미국으로 읽는다. */
    public static final Set<String> US_ZONES =
            Set.of(
                    "America/Los_Angeles",
                    "America/New_York",
                    "America/Chicago",
                    "America/Denver",
                    "America/Phoenix",
                    "America/Anchorage",
                    "America/Detroit",
                    "Pacific/Honolulu");

    private final String label;

    RecruitmentRegion(String label) {
        this.label = label;
    }

    public String label() {
        return label;
    }

    /** 저장 값 → 지역. */
    public static RecruitmentRegion of(RecruitmentTimeZones value) {
        return switch (value.mode()) {
            case ALL -> BOTH;
            case UNSET -> UNSET;
            case SELECTED -> {
                boolean kr = value.zones().contains(KR_ZONE);
                boolean us = value.zones().stream().anyMatch(US_ZONES::contains);
                yield kr && us ? BOTH : kr ? KR : us ? US : UNSET;
            }
        };
    }

    /** 지역 → 저장 값. */
    public RecruitmentTimeZones toTimeZones() {
        return switch (this) {
            case KR -> new RecruitmentTimeZones(RecruitmentTimeZoneMode.SELECTED, List.of(KR_ZONE));
            case US -> new RecruitmentTimeZones(RecruitmentTimeZoneMode.SELECTED, List.of(US_ZONE));
            case BOTH ->
                    new RecruitmentTimeZones(
                            RecruitmentTimeZoneMode.SELECTED, List.of(KR_ZONE, US_ZONE));
            case UNSET -> RecruitmentTimeZones.UNSET;
        };
    }

    /**
     * 사이트 목록 필터. 한국 → 한국 · 동시, 미국 → 미국 · 동시, 동시 → 동시만. 미정은 어느 필터에도 보인다 — 아직 정하지 않은 스터디를 숨기지 않는다.
     */
    public boolean admits(RecruitmentRegion study) {
        if (this == UNSET || study == UNSET) return true;
        if (this == BOTH) return study == BOTH;
        return study == this || study == BOTH;
    }

    /** 쿼리 값 {@code KR} · {@code US} · {@code BOTH}(대소문자 무시). 미정은 필터 값이 아니다. */
    public static Optional<RecruitmentRegion> fromFilter(String code) {
        if (code == null) return Optional.empty();
        return switch (code.trim().toUpperCase(Locale.ROOT)) {
            case "KR" -> Optional.of(KR);
            case "US" -> Optional.of(US);
            case "BOTH" -> Optional.of(BOTH);
            default -> Optional.empty();
        };
    }
}
