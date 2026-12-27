package com.studyclub.domain.account;

/**
 * 약관 종류. 현재 게시 버전을 코드로 들고 있다 — 별도 CMS/테이블 없이 문안·버전을 같은 PR 에서 함께 바꾸는 게 온보딩
 * 스펙(specs/user-onboarding/spec.md)의 결정이다.
 *
 * <p>약관 문안을 개정하면 그 PR 에서 이 버전 문자열을 새로 올린다. 개정 뒤 기존 회원 재동의는 종류마다 따로 받는다 — 개인정보 수집·이용은 신규 가입자에게만
 * {@link #PRIVACY_POLICY}, 기존 회원 보충 입력에는 {@link #PRIVACY_ADDITIONAL} 을 받는다
 * (specs/profile-fields/spec.md 「동의」).
 */
public enum ConsentType {
    /** 1.1 — 제6조(회원정보의 변경)가 이름·직군 변경을 담도록 개정됐다. 신규 가입자만 1.1 을 받고 기존 회원은 다시 받지 않는다. */
    TERMS_OF_SERVICE("1.1"),
    PRIVACY_POLICY("2.0"),
    /** 기존 회원 보충 입력에서만 받는 개인정보 추가 수집·이용 동의. 신규 가입자는 {@code PRIVACY_POLICY} 2.0 이 같은 항목을 담는다. */
    PRIVACY_ADDITIONAL("1.0"),
    /** 디스코드 연결 직전에 받는 개인정보 제3자 제공 및 국외 이전 동의. */
    THIRD_PARTY_TRANSFER("1.0"),
    MARKETING("1.0");

    private final String currentVersion;

    ConsentType(String currentVersion) {
        this.currentVersion = currentVersion;
    }

    public String currentVersion() {
        return currentVersion;
    }
}
