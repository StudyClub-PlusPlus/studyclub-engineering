import type { Study } from '@studyclub/types';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApplyButton } from '@/features/applications/ApplyButton';

const push = vi.hoisted(() => vi.fn());
const router = vi.hoisted(() => ({ push, replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/ko/studies/study-1' }));
const session = vi.hoisted(() => ({ user: null as Record<string, unknown> | null }));
vi.mock('@/features/auth/auth', () => ({
  getUser: () => session.user,
  setUser: vi.fn(),
  clearSession: () => {
    session.user = null;
  },
  USER_CHANGED_EVENT: 'user-changed',
}));
vi.mock('@/features/profile/discord', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/profile/discord')>()),
  fetchDiscordLinkState: vi.fn(async () => 'linked'),
  syncDiscordNickname: vi.fn(async () => '홍길동/SWE/서울/백엔드'),
}));
vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));

const member = { id: 7, onboardingCompletedAt: '2026-01-01T00:00:00Z', profileCompleted: true };
const study = {
  id: 'study-1',
  study_id: 1,
  title: { ko: '알고리즘 스터디', en: 'Algorithms' },
  summary: { ko: '함께 풉니다', en: 'Solve together' },
  status: 'recruiting',
  category: 'SOFTWARE',
} as unknown as Study;
const form = {
  studyId: 1,
  title: '알고리즘 스터디 신청',
  description: null,
  schedule: null,
  recruitDeadline: null,
  category: 'SOFTWARE',
  summary: '함께 풉니다',
  detail: null,
  askAvailableDays: false,
  questions: [{ id: 'reason', label: '지원 사유', type: 'TEXT', required: true, options: null, allowOther: null }],
  questionVersion: 'v1',
};
const RETURN_PATH = '/ko/studies/study-1?apply=1';

function mount({ applied = false } = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === 'POST') return Promise.resolve(new Response(null, { status: 401 }));
      if (url.includes('/application-form')) return Promise.resolve(new Response(JSON.stringify(form)));
      if (url.includes('/applications/me'))
        return Promise.resolve(
          new Response(JSON.stringify({ applied, applicationId: null, submittedAt: null, withdrawn: false })),
        );
      return Promise.resolve(new Response('{}', { status: 404 }));
    }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ApplyButton study={study} locale='ko' />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  push.mockClear();
  window.sessionStorage.clear();
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('신청 버튼 — 제출 중 세션 끊김 뒤 복귀', () => {
  it('로그인하고 신청 흐름으로 돌아오면 창이 다시 열리고 쓰던 답이 남아 있다', async () => {
    session.user = member;
    const first = mount();
    await userEvent.click(screen.getByRole('button', { name: /신청|모집/ }));
    await userEvent.type(await screen.findByRole('textbox', { name: /지원 사유/ }), '함께해요');
    await userEvent.click(screen.getByRole('button', { name: '신청' }));
    await userEvent.click(await screen.findByRole('button', { name: '로그인' }));
    expect(push).toHaveBeenCalledWith(`/ko/login?next=${encodeURIComponent(RETURN_PATH)}`);
    first.unmount();

    session.user = member;
    window.history.replaceState(null, '', RETURN_PATH);
    mount();
    expect(await screen.findByRole('textbox', { name: /지원 사유/ })).toHaveValue('함께해요');
  });

  it('돌아왔을 때 이미 신청했으면 창을 열지 않고 보관한 답을 지운다', async () => {
    session.user = member;
    window.sessionStorage.setItem('sc_apply_draft_7_1', JSON.stringify({ days: [] }));
    window.history.replaceState(null, '', RETURN_PATH);
    mount({ applied: true });

    await waitFor(() => expect(window.sessionStorage.length).toBe(0));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
