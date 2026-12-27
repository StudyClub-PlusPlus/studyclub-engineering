import { afterEach, describe, expect, it } from 'vitest';

import { clearAllApplyDrafts, saveApplyDraft, takeApplyDraft, type ApplyDraft } from './draft';

const draft: ApplyDraft = {
  agreed: true,
  days: ['MON'],
  discordNickname: '크루',
  answers: { q1: '동기' },
  otherSelected: {},
  otherTexts: {},
};

afterEach(() => window.sessionStorage.clear());

describe('스터디 신청서 초안', () => {
  it('저장한 회원만 복원하고, 읽으면 지운다', () => {
    saveApplyDraft(1, 10, draft);
    expect(takeApplyDraft(1, 10)?.answers).toEqual({ q1: '동기' });
    expect(takeApplyDraft(1, 10)).toBeNull();
  });

  it('같은 스터디라도 다른 회원에게는 복원되지 않는다', () => {
    saveApplyDraft(1, 10, draft);
    expect(takeApplyDraft(2, 10)).toBeNull();
    expect(takeApplyDraft(1, 10)).not.toBeNull();
  });

  it('로그아웃하면 모든 회원의 초안을 지우되 다른 키는 건드리지 않는다', () => {
    saveApplyDraft(1, 10, draft);
    saveApplyDraft(2, 11, draft);
    window.sessionStorage.setItem('sc_profile_completion_draft_1', 'keep');
    clearAllApplyDrafts();
    expect(takeApplyDraft(1, 10)).toBeNull();
    expect(takeApplyDraft(2, 11)).toBeNull();
    expect(window.sessionStorage.getItem('sc_profile_completion_draft_1')).toBe('keep');
  });

  it('디스코드 별명은 초안에 저장하지 않는다 — 이름·직군·도시가 들어 있다 (리뷰 5)', () => {
    saveApplyDraft(1, 10, draft);

    const stored = window.sessionStorage.getItem('sc_apply_draft_1_10') ?? '';
    expect(stored).not.toContain('크루');
    expect(takeApplyDraft(1, 10)?.discordNickname).toBe('');
  });
});
