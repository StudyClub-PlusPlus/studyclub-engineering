import { describe, expect, it } from 'vitest';

import { canUseMemberFeatures, memberEntryPath, needsProfile } from './access';
import type { SessionUser } from '@/features/auth/auth';

const base = { id: 1, email: 'a@example.com', nickname: '테스트', picture: null, role: 'MEMBER' } as SessionUser;
const complete = { ...base, onboardingCompletedAt: '2026-01-01T00:00:00Z', profileCompleted: true } as SessionUser;
const incomplete = { ...complete, profileCompleted: false } as SessionUser;
const stale = { ...complete, profileCompleted: undefined } as SessionUser;
const fresh = { ...base, onboardingCompletedAt: null } as SessionUser;

describe('memberEntryPath', () => {
  it('로그인 → 온보딩 → 보충 입력 순서로 막는다', () => {
    expect(memberEntryPath(null, 'ko', '/ko/studies/1')).toBe('/ko/login?next=%2Fko%2Fstudies%2F1');
    expect(memberEntryPath(fresh, 'ko', '/ko/studies/1')).toBe('/ko/onboarding?next=%2Fko%2Fstudies%2F1');
    expect(memberEntryPath(incomplete, 'ko', '/ko/studies/1')).toBe(
      '/ko/onboarding?step=profile&next=%2Fko%2Fstudies%2F1',
    );
    expect(memberEntryPath(complete, 'ko', '/ko/studies/1')).toBeNull();
  });

  it('온보딩 전 회원은 보충 입력이 아니라 온보딩으로 간다', () => {
    expect(memberEntryPath({ ...fresh, profileCompleted: false } as SessionUser, 'ko', '/ko/my')).toContain('/onboarding?next=');
  });

  it('프로필 완성 여부를 모르는 예전 세션은 막지 않는다 — 서버 403 이 최종 판정이다', () => {
    expect(needsProfile(stale)).toBe(false);
    expect(memberEntryPath(stale, 'ko', '/ko/my/joined/3/schedule')).toBeNull();
  });

  it.each([
    '/ko/my',
    '/ko/my/leave',
    '/ko/my/joined',
    '/ko/my/joined/3',
    '/ko/my/joined/3/schedule',
    '/ko/my/feedbacks',
    '/ko/my/feedbacks/abc',
    '/ko/events/7',
  ])('보충 입력 전에도 열려 있다: %s', (path) => {
    expect(memberEntryPath(incomplete, 'ko', path)).toBeNull();
  });

  it.each([
    '/ko/events/7?apply=1',
    '/ko/my/feedbacks?write=1',
    '/ko/my/joined?feedback=idea',
    '/ko/studies/3?apply=1',
    '/ko/my/notifications-settings',
  ])('보충 입력 전에는 막힌다, 쿼리·해시를 next 에 담는다: %s', (path) => {
    expect(memberEntryPath(incomplete, 'ko', path)).toBe(`/ko/onboarding?step=profile&next=${encodeURIComponent(path)}`);
  });

  it('탈퇴 화면은 로그인한 누구에게나 열려 있다', () => {
    expect(memberEntryPath(fresh, 'ko', '/ko/my/leave')).toBeNull();
    expect(memberEntryPath(incomplete, 'ko', '/ko/my/leave?x=1')).toBeNull();
  });
});

describe('canUseMemberFeatures', () => {
  it('온보딩과 프로필이 모두 끝나야 true', () => {
    expect(canUseMemberFeatures(complete)).toBe(true);
    expect(canUseMemberFeatures(incomplete)).toBe(false);
    expect(canUseMemberFeatures(fresh)).toBe(false);
    expect(canUseMemberFeatures(null)).toBe(false);
  });
});
