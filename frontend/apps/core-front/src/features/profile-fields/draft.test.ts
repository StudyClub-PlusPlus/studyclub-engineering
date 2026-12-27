import { afterEach, describe, expect, it } from 'vitest';

import {
  clearAllProfileDrafts,
  clearProfileDraft,
  readProfileDraft,
  saveProfileDraft,
  type ProfileDraft,
} from './draft';

const draft: ProfileDraft = {
  realName: '홍길동',
  jobSelection: 'BACKEND',
  jobCustom: '',
  countryCode: 'KR',
  city: 'Seoul',
};

afterEach(() => window.sessionStorage.clear());

describe('보충 입력 초안', () => {
  it('저장한 회원의 초안만 읽힌다 — 같은 탭의 다른 회원에게는 보이지 않는다', () => {
    saveProfileDraft(1, draft);
    expect(readProfileDraft(1)).toEqual(draft);
    expect(readProfileDraft(2)).toBeNull();
  });

  it('한 회원의 초안을 지워도 다른 회원 것은 남는다', () => {
    saveProfileDraft(1, draft);
    saveProfileDraft(2, { ...draft, realName: '김철수' });
    clearProfileDraft(1);
    expect(readProfileDraft(1)).toBeNull();
    expect(readProfileDraft(2)?.realName).toBe('김철수');
  });

  it('로그아웃하면 모든 회원의 초안을 지우되 다른 키는 건드리지 않는다', () => {
    saveProfileDraft(1, draft);
    saveProfileDraft(2, draft);
    window.sessionStorage.setItem('sc_onboarding_draft_1', 'keep');
    clearAllProfileDrafts();
    expect(readProfileDraft(1)).toBeNull();
    expect(readProfileDraft(2)).toBeNull();
    expect(window.sessionStorage.getItem('sc_onboarding_draft_1')).toBe('keep');
  });

  it('형식이 깨진 초안은 무시한다', () => {
    window.sessionStorage.setItem('sc_profile_completion_draft_1', '{"realName":1}');
    expect(readProfileDraft(1)).toBeNull();
  });
});
