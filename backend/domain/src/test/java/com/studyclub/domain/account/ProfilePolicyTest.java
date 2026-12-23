package com.studyclub.domain.account;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class ProfilePolicyTest {

    @Test
    @DisplayName("제어 문자는 trim 전 원문에서 본다 — 앞뒤 줄바꿈 · 탭도 거절하고, 공백 · 정상 값은 통과한다")
    void controlCharIsCheckedOnRawValue() {
        assertThat(ProfilePolicy.controlCharViolation("홍길동\n")).isNotNull();
        assertThat(ProfilePolicy.controlCharViolation("\t백엔드")).isNotNull();
        assertThat(ProfilePolicy.controlCharViolation("홍\n길동")).isNotNull();
        assertThat(ProfilePolicy.controlCharViolation(" 홍길동 ")).isNull();
        assertThat(ProfilePolicy.controlCharViolation("홍길동")).isNull();
        assertThat(ProfilePolicy.controlCharViolation(null)).isNull();
        // trim 한 값만 보면 앞뒤 줄바꿈이 사라져 통과한다 — 원문 검사가 따로 필요한 이유
        assertThat(ProfilePolicy.realNameViolation(ProfilePolicy.normalize("홍길동\n"))).isNull();
    }

    @Test
    @DisplayName("이름: 12자까지, 13자 · '/' · 줄바꿈 · 이모지 · 공백만은 거절한다")
    void realName() {
        assertThat(ProfilePolicy.realNameViolation("가".repeat(12))).isNull();
        assertThat(ProfilePolicy.realNameViolation("가".repeat(13))).isNotNull();
        assertThat(ProfilePolicy.realNameViolation("홍/길동")).isNotNull();
        assertThat(ProfilePolicy.realNameViolation("홍\n길동")).isNotNull();
        assertThat(ProfilePolicy.realNameViolation("홍길동😀")).isNotNull();
        assertThat(ProfilePolicy.realNameViolation(ProfilePolicy.normalize("   "))).isNotNull();
    }

    @Test
    @DisplayName("이름 길이는 코드 포인트 기준이다 — 12자 이모지 없는 보조 평면 글자도 12자로 센다")
    void realNameCountsCodePoints() {
        assertThat(ProfilePolicy.realNameViolation("𠮷".repeat(12))).isNull();
        assertThat(ProfilePolicy.realNameViolation("𠮷".repeat(13))).isNotNull();
    }

    @Test
    @DisplayName("저장값은 앞뒤 공백을 지운 값이다")
    void normalizeStrips() {
        assertThat(ProfilePolicy.normalize("  홍길동 ")).isEqualTo("홍길동");
    }

    @Test
    @DisplayName("저장값의 앞뒤 공백은 화면의 JS trim() 과 같은 기준이다 — NBSP · U+202F · BOM 만 있는 값은 빈 값이다")
    void normalizeMatchesJsTrim() {
        assertThat(ProfilePolicy.normalize("\u00A0홍길동\u202F\uFEFF")).isEqualTo("홍길동");
        assertThat(ProfilePolicy.normalize("\u3000홍길동\u2028")).isEqualTo("홍길동");
        assertThat(ProfilePolicy.realNameViolation(ProfilePolicy.normalize("\u00A0\u202F\uFEFF")))
                .isEqualTo("이름은 필수입니다");
        assertThat(ProfilePolicy.jobTitleViolation(ProfilePolicy.normalize("\u00A0")))
                .isEqualTo("직군은 필수입니다");
    }

    @Test
    @DisplayName("직군: 프리셋 코드 · 직접 입력 10자는 통과, 11자 · '/' 는 거절")
    void jobTitle() {
        assertThat(ProfilePolicy.jobTitleViolation("BE")).isNull();
        assertThat(ProfilePolicy.jobTitleViolation("백엔드")).isNull();
        assertThat(ProfilePolicy.jobTitleViolation("가".repeat(10))).isNull();
        assertThat(ProfilePolicy.jobTitleViolation("가".repeat(11))).isNotNull();
        assertThat(ProfilePolicy.jobTitleViolation("백/엔드")).isNotNull();
        assertThat(ProfilePolicy.jobTitleViolation("DevOps")).isNull();
    }

    @Test
    @DisplayName("국가는 대문자만 받는다: US 통과, us · ZZ 거절")
    void countryCode() {
        assertThat(ProfilePolicy.countryCodeViolation("US")).isNull();
        assertThat(ProfilePolicy.countryCodeViolation("us")).isNotNull();
        assertThat(ProfilePolicy.countryCodeViolation("ZZ")).isNotNull();
    }

    @Test
    @DisplayName("도시는 그 국가의 표준 영문 이름만: KR+Seattle · US+시애틀 · US+LA 거절, US+Washington, D.C. 통과")
    void city() {
        assertThat(ProfilePolicy.cityViolation("KR", "Seattle")).isNotNull();
        assertThat(ProfilePolicy.cityViolation("US", "시애틀")).isNotNull();
        assertThat(ProfilePolicy.cityViolation("US", "LA")).isNotNull();
        assertThat(ProfilePolicy.cityViolation("US", "Washington, D.C.")).isNull();
        assertThat(ProfilePolicy.cityViolation("US", "Seattle")).isNull();
    }

    @Test
    @DisplayName("서버 별명: 이름 12 · 직군 10 · AR+Buenos Aires 는 32자 상한에 맞는다")
    void nicknameMaxLength() {
        String nickname =
                ProfilePolicy.serverNickname("가".repeat(12), "나".repeat(10), "AR", "Buenos Aires");

        assertThat(nickname).isEqualTo("가".repeat(12) + "/" + "나".repeat(10) + "/부에노스아이레스");
        assertThat(nickname.codePointCount(0, nickname.length()))
                .isEqualTo(ProfilePolicy.DISCORD_NICKNAME_MAX);
    }

    @Test
    @DisplayName("서버 별명 지역 약칭: 코테 · SF · LA · DC")
    void nicknameRegionAbbreviations() {
        assertThat(ProfilePolicy.serverNickname("홍", "BE", "LK", "Sri Jayawardenepura Kotte"))
                .isEqualTo("홍/BE/코테");
        assertThat(ProfilePolicy.serverNickname("홍", "BE", "US", "San Francisco"))
                .isEqualTo("홍/BE/SF");
        assertThat(ProfilePolicy.serverNickname("홍", "BE", "US", "Los Angeles"))
                .isEqualTo("홍/BE/LA");
        assertThat(ProfilePolicy.serverNickname("홍", "BE", "US", "Washington, D.C."))
                .isEqualTo("홍/BE/DC");
    }
}
