import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useMemberNotificationRead } from './member-read';

const nav = vi.hoisted(() => ({ search: '', replace: vi.fn() }));

vi.mock('next/navigation', () => ({
  usePathname: () => '/studies/9',
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

function stubRead(status: number) {
  type FetchLike = (input: string, init?: RequestInit) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;
  const fetch = vi.fn<FetchLike>(async () => ({
    ok: status >= 200 && status < 300,
    status,
    text: async () =>
      JSON.stringify(
        status === 200
          ? { notificationId: 31, readAt: '2026-12-05T10:00:00Z', unreadCount: 0 }
          : { errorCode: 'NOTIFICATION_NOT_FOUND', errorMessage: '없음' },
      ),
  }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

beforeEach(() => {
  nav.search = 'tab=crew&notification=31';
  nav.replace.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('신청자 탭 알림 읽음 (N24)', () => {
  it('신청자 목록을 불러오기 전에는 부르지 않는다', async () => {
    const fetch = stubRead(200);
    renderHook(() => useMemberNotificationRead(false));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetch).not.toHaveBeenCalled();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it('목록을 불러온 뒤 한 번 읽음을 부르고 notification 만 지운다', async () => {
    const fetch = stubRead(200);
    const { rerender } = renderHook(({ loaded }) => useMemberNotificationRead(loaded), { initialProps: { loaded: true } });
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/studies/9?tab=crew', { scroll: false }));
    rerender({ loaded: true });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(String(fetch.mock.calls[0][0])).toContain('/api/me/notifications/31/read');
    expect(fetch.mock.calls[0][1]?.method).toBe('PUT');
  });

  it('읽음이 실패(404)해도 화면에 알리지 않고 쿼리는 지운다', async () => {
    stubRead(404);
    renderHook(() => useMemberNotificationRead(true));
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/studies/9?tab=crew', { scroll: false }));
  });

  it('알림에서 온 길이 아니면 아무것도 하지 않는다', async () => {
    nav.search = 'tab=crew';
    const fetch = stubRead(200);
    renderHook(() => useMemberNotificationRead(true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetch).not.toHaveBeenCalled();
  });
});
