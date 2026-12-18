import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import MyJoinedPage from './page';
import { myStudyKeys } from '@/features/my-studies/queries';
import { stubApi } from '@/features/notifications/test-fixtures';

const nav = vi.hoisted(() => ({ search: '', replace: vi.fn() }));

vi.mock('next/navigation', () => ({
  useParams: () => ({ locale: 'ko' }),
  usePathname: () => '/ko/my/joined',
  useRouter: () => nav,
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock('@/features/auth/preview', () => ({
  IS_DEV: true,
  syncPreview: () => ({ id: 7, onboardingCompletedAt: '2026-01-01' }),
}));
vi.mock('@/features/notifications/use-notification-account', () => ({ useNotificationAccount: () => 7 }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  nav.replace.mockReset();
});

describe('완주 알림으로 내 스터디룸 열기', () => {
  it.each([
    ['참여 종료', 'ended', 200, 1],
    ['참여중', 'active', 200, 0],
    ['캐시가 있지만 목록 재조회 실패', 'ended', 500, 0],
  ] as const)('%s 화면에서 읽음 여부를 확인한다', async (_, status, code, expected) => {
    nav.search = 'notification=8&status=' + status;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(myStudyKeys.list(7), []);
    const fetch = stubApi((url) => {
      if (url.pathname === '/api/me/studies') return { status: code, body: { items: [] } };
      if (url.pathname === '/api/me/notifications/8/read') {
        return { status: 200, body: { notificationId: 8, readAt: '2026-12-01T10:00:00Z', unreadCount: 0 } };
      }
    });
    render(<QueryClientProvider client={client}><MyJoinedPage /></QueryClientProvider>);
    if (code === 500) await screen.findByText(/스터디 목록을 불러오지 못했습니다/);
    else await screen.findByRole('heading', { name: '내 스터디룸' });
    await waitFor(() => expect(client.isFetching()).toBe(0));
    await waitFor(() => expect(fetch.mock.calls.filter(([url]) => url.endsWith('/8/read'))).toHaveLength(expected));
    if (expected) expect(nav.replace).toHaveBeenCalledWith('/ko/my/joined?status=ended', { scroll: false });
  });
});
