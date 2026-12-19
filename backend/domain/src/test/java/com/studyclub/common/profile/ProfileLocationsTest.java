package com.studyclub.common.profile;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class ProfileLocationsTest {

    @Test
    @DisplayName("지역 표: 국가 247개 · 도시 449개 · 국가별 추가 시간대 238행 (2026-12-18 beta)")
    void tableSizes() {
        Set<String> countries =
                ProfileLocations.cities().stream()
                        .map(ProfileLocations.City::countryCode)
                        .collect(Collectors.toSet());

        assertThat(countries).hasSize(247);
        assertThat(ProfileLocations.cities()).hasSize(449);
        assertThat(ProfileLocations.countryZones()).hasSize(238);
        assertThat(ProfileLocations.countryZones())
                .extracting(ProfileLocations.CountryZone::kind)
                .contains(
                        ProfileLocations.CountryZone.Kind.OTHER,
                        ProfileLocations.CountryZone.Kind.ALIAS);
    }

    @Test
    @DisplayName("모든 도시의 서버 별명 지역 표기는 8자 이하다 (전수) — 이름 12 + 직군 10 + 구분자 2 + 8 = 32")
    void everyNicknameCityFitsEight() {
        List<String> tooLong =
                ProfileLocations.cities().stream()
                        .filter(
                                c ->
                                        c.nicknameCity()
                                                        .codePointCount(
                                                                0, c.nicknameCity().length())
                                                > 8)
                        .map(c -> c.countryCode() + ":" + c.cityEn())
                        .toList();

        assertThat(tooLong).isEmpty();
    }

    @Test
    @DisplayName("약칭 매핑은 코테 · SF · LA · DC 뿐이고 나머지는 한국어 도시명이다")
    void nicknameCityOverrides() {
        List<ProfileLocations.City> overridden =
                ProfileLocations.cities().stream()
                        .filter(c -> !c.nicknameCity().equals(c.cityKo()))
                        .toList();

        assertThat(overridden)
                .extracting(c -> c.countryCode() + ":" + c.cityEn() + "=" + c.nicknameCity())
                .containsExactlyInAnyOrder(
                        "LK:Sri Jayawardenepura Kotte=코테",
                        "US:San Francisco=SF",
                        "US:Los Angeles=LA",
                        "US:Washington, D.C.=DC");
    }

    @Test
    @DisplayName("도시는 (국가 코드, 영문 이름) 으로 찾는다 — 같은 영문 이름의 다른 나라 도시를 구분한다")
    void keyIsCountryAndCity() {
        List<String> duplicatedNames =
                ProfileLocations.cities().stream()
                        .collect(Collectors.groupingBy(ProfileLocations.City::cityEn))
                        .entrySet()
                        .stream()
                        .filter(e -> e.getValue().size() > 1)
                        .map(java.util.Map.Entry::getKey)
                        .toList();

        assertThat(duplicatedNames).isNotEmpty();
        for (String name : duplicatedNames) {
            for (ProfileLocations.City city :
                    ProfileLocations.cities().stream()
                            .filter(c -> c.cityEn().equals(name))
                            .toList()) {
                assertThat(ProfileLocations.find(city.countryCode(), name)).contains(city);
            }
        }
        assertThat(ProfileLocations.find("KR", "Seattle")).isEmpty();
    }

    @Test
    @DisplayName("도시는 같은 국가 안에서 중복되지 않는다")
    void noDuplicateWithinCountry() {
        long distinct =
                ProfileLocations.cities().stream()
                        .map(c -> c.countryCode() + ":" + c.cityEn())
                        .distinct()
                        .count();

        assertThat(distinct).isEqualTo(ProfileLocations.cities().size());
    }
}
