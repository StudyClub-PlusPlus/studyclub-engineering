import type { PropsWithChildren } from 'react';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useEventDetail, useEventList } from './queries';
import { fetchEventDetail, fetchEventList, type ApiEventDetail, type ApiEventListItem } from './repository';
import { viewerSchedule, eventSchedule } from './schedule.fixture';

vi.mock('./repository', () => ({
  fetchEventDetail: vi.fn(), fetchEventList: vi.fn(),
  cancelMyEventRegistration: vi.fn(), fetchMyEventRegistration: vi.fn(), fetchMyEvents: vi.fn(), submitEventRegistration: vi.fn(),
}));

afterEach(() => vi.clearAllMocks());

function queryWrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return function Wrapper({ children }: PropsWithChildren) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

const anonymous: ApiEventDetail = {
  eventId: 1, title: '온라인 밋업', summary: '소개', description: '본문', timeZone: 'Europe/London', viewerSchedule, eventSchedule,
  startsAt: '2027-01-15T19:00:00Z', endsAt: null, effectiveEndsAt: '2027-01-16T00:00:00Z', deadlineAt: '2027-01-14T19:00:00Z',
  format: 'ONLINE', offline: null, online: {}, confirmation: 'AUTO', displayStatus: 'RECRUITING',
  seats: [{ channel: 'ONLINE', capacity: 10, remaining: 9 }], questions: [], questionVersion: '1',
  canApply: false, applyBlockedReason: 'LOGIN_REQUIRED', myRegistration: null,
};

describe('행사 첫 진입의 로그인 정보', () => {
  it('비로그인 서버 상세를 받았어도 즉시 다시 조회하여 내 신청과 온라인 링크를 표시한다', async () => {
    const authenticated: ApiEventDetail = {
      ...anonymous, applyBlockedReason: 'ALREADY_REGISTERED',
      myRegistration: { registrationId: 3, status: 'CONFIRMED', channel: 'ONLINE', createdAt: '2026-11-28T12:00:00Z',
        canCancel: true, cancelBlockedReason: null, canAddToCalendar: false, onlineLinkVisible: true, onlineUrl: 'https://example.com/event' },
    };
    vi.mocked(fetchEventDetail).mockResolvedValue(authenticated);
    const { result } = renderHook(() => useEventDetail(1, anonymous), { wrapper: queryWrapper() });
    await waitFor(() => expect(result.current.data).toEqual(authenticated));
    expect(fetchEventDetail).toHaveBeenCalledWith(1, Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  it('목록도 서버의 초기 응답을 받은 직후 로그인 기준으로 다시 조회한다', async () => {
    const authenticated: ApiEventListItem[] = [{ ...anonymous, listGroup: 'UPCOMING', myRegistration: { status: 'CONFIRMED', channel: 'ONLINE' } }];
    vi.mocked(fetchEventList).mockResolvedValue(authenticated);
    const { result } = renderHook(() => useEventList([]), { wrapper: queryWrapper() });
    await waitFor(() => expect(result.current.data).toEqual(authenticated));
    expect(fetchEventList).toHaveBeenCalledTimes(1);
  });
});
