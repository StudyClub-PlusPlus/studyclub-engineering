// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { initialDraft, ONBOARDING_CONSENT_VERSION, saveDraft } from './model';

const KEY = 'sc_onboarding_draft_7';
const base = {
  realName: '홍길동',
  nickname: 'crew_7',
  jobSelection: 'BE',
  jobCustom: '',
  countryCode: 'KR',
  city: 'Seoul',
  timeZone: 'Asia/Seoul',
  termsOfServiceAgreed: true,
  privacyPolicyAgreed: true,
  marketingAgreed: true,
};

describe('가입 초안 복원 — 동의 문안 버전', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  it('버전이 없는 옛 초안은 입력값을 살리고 필수 동의 체크만 푼다', () => {
    sessionStorage.setItem(KEY, JSON.stringify(base));

    const draft = initialDraft(7, null);

    expect(draft.realName).toBe('홍길동');
    expect(draft.city).toBe('Seoul');
    expect(draft.termsOfServiceAgreed).toBe(false);
    expect(draft.privacyPolicyAgreed).toBe(false);
    expect(draft.marketingAgreed).toBe(true);
  });

  it('현재와 다른 버전의 초안도 필수 동의 체크를 푼다', () => {
    sessionStorage.setItem(KEY, JSON.stringify({ ...base, consentVersion: '2026-10-privacy-1.0' }));

    const draft = initialDraft(7, null);

    expect(draft.termsOfServiceAgreed).toBe(false);
    expect(draft.privacyPolicyAgreed).toBe(false);
    expect(draft.nickname).toBe('crew_7');
  });

  it('이용약관 1.1 전에 개인정보 2.0 만 반영한 초안도 필수 동의 체크를 푼다 (리뷰 13)', () => {
    sessionStorage.setItem(KEY, JSON.stringify({ ...base, consentVersion: '2026-12-privacy-2.0' }));

    const draft = initialDraft(7, null);

    expect(draft.termsOfServiceAgreed).toBe(false);
    expect(draft.privacyPolicyAgreed).toBe(false);
    expect(draft.realName).toBe('홍길동');
  });

  it('현재 버전으로 저장한 초안은 동의 체크를 그대로 복원한다', () => {
    saveDraft(7, base);

    const stored = JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as { consentVersion?: string };
    expect(stored.consentVersion).toBe(ONBOARDING_CONSENT_VERSION);
    const draft = initialDraft(7, null);

    expect(draft.termsOfServiceAgreed).toBe(true);
    expect(draft.privacyPolicyAgreed).toBe(true);
  });

  it('옛 초안을 복원한 뒤 다시 저장하면 현재 버전으로 기록되고 체크는 풀린 채 유지된다', () => {
    sessionStorage.setItem(KEY, JSON.stringify(base));

    saveDraft(7, initialDraft(7, null));

    const again = initialDraft(7, null);
    expect(again.termsOfServiceAgreed).toBe(false);
    expect(again.privacyPolicyAgreed).toBe(false);
  });
});
