package com.studyclub.domain.account;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class AccountTest {

    private static Account newAccount() {
        return new Account("account@example.com", "닉네임", null, SystemRole.MEMBER);
    }

    /** 개편 전 가입자: 온보딩은 했지만 이름 · 직군 · 지역이 비어 있다. 온보딩 완료 시각만 스펙의 마이그레이션 상태를 흉내 낸다. */
    private static Account legacyOnboarded() {
        Account account = newAccount();
        account.completeOnboarding(
                "홍길동", "gildong", "BE", "KR", "Seoul", "Asia/Seoul", Instant.now());
        clear(account, "realName");
        clear(account, "jobTitle");
        clear(account, "countryCode");
        clear(account, "city");
        return account;
    }

    private static void clear(Account account, String field) {
        try {
            var f = Account.class.getDeclaredField(field);
            f.setAccessible(true);
            f.set(account, null);
        } catch (ReflectiveOperationException e) {
            throw new IllegalStateException(e);
        }
    }

    private static Account onboarded() {
        Account account = newAccount();
        account.completeOnboarding(
                "홍길동", "gildong", "BE", "KR", "Seoul", "Asia/Seoul", Instant.now());
        return account;
    }

    @Test
    @DisplayName("디스코드 ID 가 있어야 연동된 계정이다 — 없거나 공백이면 미연동")
    void isDiscordLinkedOnlyWithDiscordId() {
        Account account = newAccount();

        assertThat(account.isDiscordLinked()).isFalse();
        account.linkDiscord("  ", "handle");
        assertThat(account.isDiscordLinked()).isFalse();
        account.linkDiscord("123456789012345678", "handle");
        assertThat(account.isDiscordLinked()).isTrue();
    }

    @Test
    @DisplayName("온보딩을 마치면 네 값이 저장되고 서버 별명이 이름/직군/지역 으로 만들어진다")
    void onboardingWritesProfileAndNickname() {
        Account account = onboarded();

        assertThat(account.getRealName()).isEqualTo("홍길동");
        assertThat(account.getJobTitle()).isEqualTo("BE");
        assertThat(account.getCountryCode()).isEqualTo("KR");
        assertThat(account.getCity()).isEqualTo("Seoul");
        assertThat(account.getDiscordNickname()).isEqualTo("홍길동/BE/서울");
        assertThat(account.isProfileCompleted()).isTrue();
    }

    @Test
    @DisplayName("프로필 완성은 온보딩 완료 + 네 값이 모두 있어야 한다 — 하나라도 비면 미완성")
    void profileCompletedNeedsEverything() {
        Account fresh = newAccount();
        assertThat(fresh.isProfileCompleted()).isFalse();

        // 온보딩만 마친 개편 전 가입자: 네 값이 없다
        Account legacy = legacyOnboarded();
        assertThat(legacy.isProfileCompleted()).isFalse();

        // 네 값만 있고 온보딩은 안 마친 계정
        Account notOnboarded = newAccount();
        notOnboarded.completeProfile("홍길동", "BE", "KR", "Seoul");
        assertThat(notOnboarded.isProfileCompleted()).isFalse();
    }

    @Test
    @DisplayName("보충 입력은 네 값과 별명만 쓰고 닉네임 · 시간대는 건드리지 않는다")
    void completeProfileKeepsNicknameAndTimeZone() {
        Account legacy = legacyOnboarded();

        boolean changed = legacy.completeProfile("김철수", "직접입력직군", "US", "Los Angeles");

        assertThat(changed).isTrue();
        assertThat(legacy.getNickname()).isEqualTo("gildong");
        assertThat(legacy.getTimeZone()).isEqualTo("Asia/Seoul");
        assertThat(legacy.getDiscordNickname()).isEqualTo("김철수/직접입력직군/LA");
    }

    @Test
    @DisplayName("이미 완성된 계정에 보충 입력을 다시 해도 아무것도 바뀌지 않는다")
    void completeProfileIsIdempotent() {
        Account account = onboarded();

        boolean changed = account.completeProfile("김철수", "PM", "US", "Seattle");

        assertThat(changed).isFalse();
        assertThat(account.getRealName()).isEqualTo("홍길동");
        assertThat(account.getDiscordNickname()).isEqualTo("홍길동/BE/서울");
    }

    @Test
    @DisplayName("프로필 수정으로 도시만 바꾸면 별명의 지역만 바뀌고, 닉네임 · 시간대만 바꾸면 별명은 그대로다")
    void updateProfileRecomputesNickname() {
        Account account = onboarded();

        account.updateProfile("gildong", "홍길동", "BE", "US", "San Francisco", "Asia/Seoul");
        assertThat(account.getDiscordNickname()).isEqualTo("홍길동/BE/SF");
        assertThat(account.getTimeZone()).isEqualTo("Asia/Seoul");

        account.updateProfile("renamed", "홍길동", "BE", "US", "San Francisco", "America/Los_Angeles");
        assertThat(account.getDiscordNickname()).isEqualTo("홍길동/BE/SF");
    }

    @Test
    @DisplayName("사용자 사이트에는 연동한 회원의 별명만 내려간다 — 미연동이면 null, 본인 칸은 그대로")
    void visibleDiscordNicknameNeedsLink() {
        Account account = onboarded();

        assertThat(account.visibleDiscordNickname()).isNull();
        assertThat(account.getDiscordNickname()).isEqualTo("홍길동/BE/서울");

        account.linkDiscord("123456789012345678", "handle");
        assertThat(account.visibleDiscordNickname()).isEqualTo("홍길동/BE/서울");

        account.unlinkDiscord();
        assertThat(account.visibleDiscordNickname()).isNull();
    }
}
