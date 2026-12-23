// @vitest-environment jsdom
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import LoginPage from './page';

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  exchange: vi.fn(),
  search: new URLSearchParams(),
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
  getUser: () => null,
  setUser: vi.fn(),
}));
vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));
vi.mock('@/lib/analytics-privacy-state', () => ({ afterAnalyticsReady: vi.fn() }));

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
});
