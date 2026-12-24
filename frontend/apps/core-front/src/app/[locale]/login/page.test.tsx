// @vitest-environment jsdom
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import LoginPage from './page';
import { allowAnalytics, analyticsAllowed, suspendAnalytics } from '@/lib/analytics-privacy-state';

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  exchange: vi.fn(),
  search: new URLSearchParams(),
  currentUser: null as { id: number } | null,
  trackSent: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useParams: () => ({ locale: 'ko' }),
  useRouter: () => ({ replace: mocks.replace, push: vi.fn() }),
  useSearchParams: () => mocks.search,
}));
vi.mock('@/features/auth/repository', () => ({ exchangeSocialLogin: mocks.exchange }));
vi.mock('@/features/auth/auth', () => ({
  appleRedirectUri: () => '',
  buildAppleAuthUrl: () => '',
  buildGoogleAuthUrl: () => '',
  isConfigured: () => true,
  setLoginMethod: vi.fn(),
  setSuggestedNickname: vi.fn(),
  getUser: () => mocks.currentUser,
  // 실제 setUser 처럼 세션을 바꾸고 분석 전송을 잠시 멈춘다
  setUser: (user: { id: number }) => {
    mocks.currentUser = user;
    suspendAnalytics();
  },
}));
// 실제 track 처럼 전송이 허용돼 있을 때만 나간다
vi.mock('@/lib/analytics', () => ({
  track: (event: { name: string }) => {
    if (analyticsAllowed()) mocks.trackSent(event);
  },
}));

const account = {
  id: 7,
  email: 'member@example.com',
  nickname: '크루',
  picture: null,
  role: 'MEMBER',
  timeZone: 'Asia/Seoul',
  onboardingCompletedAt: '2026-01-01T00:00:00Z',
};

/** 보충 입력 중 세션이 만료돼 로그인으로 보낼 때 만드는 주소 모양 */
const profileStep = (next: string) => `/ko/onboarding?step=profile&next=${encodeURIComponent(next)}`;

async function loginWith(rawNext: string, profileCompleted: boolean) {
  mocks.search = new URLSearchParams({ next: rawNext });
  mocks.exchange.mockResolvedValue({ ok: true, data: { account: { ...account, profileCompleted } } });
  render(<LoginPage />);
  window.dispatchEvent(
    new MessageEvent('message', { data: { source: 'studyclub-oauth', provider: 'google', code: 'code' } }),
  );
  await waitFor(() => expect(mocks.replace).toHaveBeenCalled());
  return mocks.replace.mock.calls[0]![0] as string;
}

describe('로그인 — 보충 입력 중 세션이 만료된 뒤 돌아오는 곳 (리뷰 11)', () => {
  beforeEach(() => {
    mocks.replace.mockClear();
    mocks.exchange.mockReset();
    mocks.trackSent.mockClear();
    mocks.currentUser = null;
    allowAnalytics('7');
  });
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it('같은 회원이 다시 로그인하면 /my 가 아니라 보충 입력으로 돌아가고, 원래 하던 일 주소를 그대로 이어 간다', async () => {
    const target = await loginWith(profileStep('/ko/studies/3?apply=1#form'), false);

    expect(target).toBe(profileStep('/ko/studies/3?apply=1#form'));
  });

  it('그 사이 프로필이 이미 완성됐다면(다른 기기 등) 원래 하던 일 화면으로 간다', async () => {
    const target = await loginWith(profileStep('/ko/events/9?apply=1'), true);

    expect(target).toBe('/ko/events/9?apply=1');
  });

  it('보충 입력 전용이 아닌 온보딩 주소는 그대로 거절한다 — /my 로 간다', async () => {
    const target = await loginWith('/ko/onboarding?next=%2Fko%2Fstudies%2F3', true);

    expect(target).toBe('/ko/my');
  });

  it('보충으로 보내는 로그인 직후 「보충 이동」 이벤트는 허용 확인 뒤 같은 계정일 때 한 번 나간다 (리뷰 16)', async () => {
    await loginWith('/ko/studies/3?apply=1', false);
    const redirected = () =>
      mocks.trackSent.mock.calls.filter(([event]) => (event as { name: string }).name === 'Profile Backfill Redirected');

    // setUser 로 전송이 멈춘 직후 — 바로 보내려던 이벤트는 아직 나가지 않았다
    expect(redirected()).toHaveLength(0);

    allowAnalytics('7');
    await waitFor(() => expect(redirected()).toHaveLength(1));
    expect(redirected()[0]![0]).toEqual({ name: 'Profile Backfill Redirected', props: { source: 'login' } });
  });

  it('허용 확인 전에 다른 계정이 되면 보충 이동 이벤트는 버린다', async () => {
    await loginWith('/ko/studies/3?apply=1', false);

    mocks.currentUser = { id: 9 };
    allowAnalytics('9');
    await new Promise((resolve) => setTimeout(resolve, 20));

    const names = mocks.trackSent.mock.calls.map(([event]) => (event as { name: string }).name);
    expect(names).not.toContain('Profile Backfill Redirected');
  });
});
