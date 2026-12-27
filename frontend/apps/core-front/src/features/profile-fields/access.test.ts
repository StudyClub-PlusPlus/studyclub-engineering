import { describe, expect, it } from 'vitest';

import {
  canUseMemberFeatures,
  leaveExitPath,
  loginReturnTarget,
  memberEntryPath,
  needsProfile,
  needsProfileLookup,
  profileStepTarget,
} from './access';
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

describe('needsProfileLookup — 완성 여부를 모르는 옛 세션 (리뷰 6)', () => {
  it('보충 전에는 막히는 화면에서는 서버에 한 번 확인한다', () => {
    expect(needsProfileLookup(stale, 'ko', '/ko/my/saved')).toBe(true);
    expect(needsProfileLookup(stale, 'ko', '/ko/studies/3?apply=1')).toBe(true);
  });

  it('보충 전에도 열려 있는 화면(기존 일정 · 내 행사 · 문의 목록 · 탈퇴)은 묻지 않고 연다', () => {
    expect(needsProfileLookup(stale, 'ko', '/ko/my/joined/3/schedule')).toBe(false);
    expect(needsProfileLookup(stale, 'ko', '/ko/my/feedbacks')).toBe(false);
    expect(needsProfileLookup(stale, 'ko', '/ko/my/leave?next=%2Fko%2Fmy')).toBe(false);
  });

  it('값을 이미 아는 세션 · 온보딩 전 · 비로그인은 묻지 않는다', () => {
    expect(needsProfileLookup(complete, 'ko', '/ko/my/saved')).toBe(false);
    expect(needsProfileLookup(incomplete, 'ko', '/ko/my/saved')).toBe(false);
    expect(needsProfileLookup(fresh, 'ko', '/ko/my/saved')).toBe(false);
    expect(needsProfileLookup(null, 'ko', '/ko/my/saved')).toBe(false);
  });
});

describe('보충 입력 전용 주소 판정 (리뷰 11)', () => {
  const profileStep = (next: string) => `/ko/onboarding?step=profile&next=${encodeURIComponent(next)}`;

  it('보충 입력 전용 주소는 안쪽 원래 목적지를 쿼리 · 해시까지 보존해 돌려준다', () => {
    expect(profileStepTarget(profileStep('/ko/studies/3?apply=1#form'), 'ko')).toBe('/ko/studies/3?apply=1#form');
    expect(loginReturnTarget(profileStep('/ko/events/9?apply=1'), 'ko')).toBe('/ko/events/9?apply=1');
  });

  it('일반 주소는 기존 returnPath 그대로 — 온보딩 · 로그인 주소는 /my 로 떨어진다', () => {
    expect(loginReturnTarget('/ko/studies/3', 'ko')).toBe('/ko/studies/3');
    expect(loginReturnTarget('/ko/onboarding?next=%2Fko%2Fmy', 'ko')).toBe('/ko/my');
    expect(loginReturnTarget('/ko/login', 'ko')).toBe('/ko/my');
    expect(loginReturnTarget(null, 'en')).toBe('/en/my');
  });

  it('바깥 주소 · 안쪽 next 가 온보딩 · 바깥인 경우는 거절하고 /my 로 간다', () => {
    expect(profileStepTarget('https://evil.example/ko/onboarding?step=profile&next=%2Fko%2Fmy', 'ko')).toBeNull();
    expect(profileStepTarget('//evil.example', 'ko')).toBeNull();
    expect(loginReturnTarget(profileStep('https://evil.example'), 'ko')).toBe('/ko/my');
    expect(loginReturnTarget(profileStep('/ko/onboarding?step=profile'), 'ko')).toBe('/ko/my');
    expect(profileStepTarget('/ko/onboarding?step=discord&next=%2Fko%2Fmy', 'ko')).toBeNull();
  });
});

describe('leaveExitPath — 탈퇴 화면 나가기 (리뷰 12)', () => {
  it('보충 입력에서 next 를 달고 왔으면 작성 중이던 보충 입력으로 돌아간다', () => {
    expect(leaveExitPath('ko', '/ko/studies/3?apply=1')).toBe(
      `/ko/onboarding?step=profile&next=${encodeURIComponent('/ko/studies/3?apply=1')}`,
    );
  });

  it('마이페이지에서 들어왔으면(next 없음) 지금처럼 마이페이지다', () => {
    expect(leaveExitPath('ko', null)).toBe('/ko/my');
    expect(leaveExitPath('en', '')).toBe('/en/my');
  });

  it('바깥 주소 next 는 /my 로 정리해 보충 입력으로 보낸다', () => {
    expect(leaveExitPath('ko', 'https://evil.example')).toBe(`/ko/onboarding?step=profile&next=${encodeURIComponent('/ko/my')}`);
  });
});
