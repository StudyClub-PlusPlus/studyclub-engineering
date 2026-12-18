import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { eventKeys } from './queries';
import { fetchEventDetail, type ApiEventDetail } from './repository';
import { eventSchedule, viewerSchedule } from './schedule.fixture';
import EventDetailPage from '@/app/[locale]/events/[id]/page';
import { NotificationList } from '@/features/notifications/components/NotificationList';
import { EVENT_SUBJECT, item } from '@/features/notifications/test-fixtures';

const nav = vi.hoisted(() => ({ search: '', replace: vi.fn(), read: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: nav.replace }),
  usePathname: () => '/ko/events/7',
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock('@/features/notifications/use-notification-account', () => ({ useNotificationAccount: () => 7 }));
vi.mock('@/features/notifications/queries', () => ({ useMarkNotificationRead: () => ({ mutate: nav.read }) }));
vi.mock('@/features/profile/use-display-timezone', () => ({ useViewerKey: () => 'viewer' }));
vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));
vi.mock('./server', () => ({ fetchEventDetailServer: () => initial }));
vi.mock('./repository', () => ({ fetchEventDetail: vi.fn() }));

const initial: ApiEventDetail = {
  eventId: 7, title: '밋업', summary: '소개', description: '본문', timeZone: 'Europe/London',
  viewerSchedule, eventSchedule, startsAt: '2027-01-15T19:00:00Z', endsAt: null,
  effectiveEndsAt: '2027-01-16T00:00:00Z', deadlineAt: '2027-01-14T19:00:00Z',
  format: 'ONLINE', offline: null, online: {}, confirmation: 'AUTO', displayStatus: 'RECRUITING',
  seats: [{ channel: 'ONLINE', capacity: 10, remaining: 9 }], questions: [], questionVersion: '1',
  canApply: false, applyBlockedReason: 'LOGIN_REQUIRED', myRegistration: null,
};
const confirmed: ApiEventDetail = {
  ...initial, applyBlockedReason: 'ALREADY_REGISTERED',
  myRegistration: {
    registrationId: 3, status: 'CONFIRMED', channel: 'ONLINE', createdAt: '2026-11-28T12:00:00Z',
    canAddToCalendar: false, canCancel: true, cancelBlockedReason: null, onlineLinkVisible: false, onlineUrl: null,
  },
};

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it.each([
  ['EVENT_REGISTRATION_PENDING', { registrationId: 3 }],
  ['EVENT_REGISTRATION_CONFIRMED', { registrationId: 3, channel: 'ONLINE' }],
  ['EVENT_REGISTRATION_DECLINED', { registrationId: 3, cause: 'ADMIN' }],
  ['EVENT_REGISTRATION_CANCELLED', { registrationId: 3, cause: 'ADMIN' }],
  ['EVENT_DETAILS_CHANGED', { changedFields: ['TIME'] }],
  ['EVENT_CANCELLED', {}],
] as const)('%s 링크는 내 신청 내역이 필요한 경우만 표시한다', (type, payload) => {
  const action = { type: 'NAVIGATE', destination: 'EVENT_DETAIL', target: { eventId: 7 } };
  const row = item({ id: 42, type, payload, category: 'EVENT', subject: EVENT_SUBJECT, action });
  render(<NotificationList items={[row]} locale='ko' onOpenContent={vi.fn()} />);
  const expected = 'registrationId' in payload ? '&registration=1' : '';
  expect(screen.getByRole('link')).toHaveAttribute('href', '/ko/events/7?notification=42' + expected);
});

const key = [...eventKeys.detail(7), 'viewer'];
async function open(search: string, cached?: ApiEventDetail) {
  nav.search = search;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  if (cached) client.setQueryData(key, cached);
  const view = async () => {
    const page = await EventDetailPage({
      params: Promise.resolve({ locale: 'ko', id: '7' }),
      searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(nav.search))),
    });
    return <QueryClientProvider client={client}>{page}</QueryClientProvider>;
  };
  const { rerender } = render(await view());
  return { client, refresh: async () => rerender(await view()) };
}

it('공개 행사 정보만 조회되고 내 신청 정보가 없으면 신청 결과를 읽지 않는다', async () => {
  vi.mocked(fetchEventDetail).mockResolvedValue(initial);
  const { client } = await open('notification=42&registration=1');
  await waitFor(() => expect(client.getQueryState(key)?.status).toBe('success'));
  expect(screen.getByText('밋업')).toBeInTheDocument();
  expect(nav.read).not.toHaveBeenCalled();
  expect(nav.replace).not.toHaveBeenCalled();
});

it('이전 신청 정보가 캐시에 남아도 새 조회에 실패하면 읽지 않는다', async () => {
  vi.mocked(fetchEventDetail).mockRejectedValue(new Error('조회 실패'));
  const { client } = await open('notification=42&registration=1', confirmed);
  await waitFor(() => expect(client.getQueryState(key)?.status).toBe('error'));
  expect(nav.read).not.toHaveBeenCalled();
});

it('신청 결과와 링크 준비 중 안내가 보이면 읽고 알림용 쿼리만 지운다', async () => {
  let resolve!: (value: ApiEventDetail) => void;
  vi.mocked(fetchEventDetail).mockReturnValue(new Promise((done) => { resolve = done; }));
  await open('notification=42&registration=1&source=home');
  expect(nav.read).not.toHaveBeenCalled();
  resolve(confirmed);
  await waitFor(() => expect(nav.read).toHaveBeenCalledWith(42));
  expect(screen.getAllByText('참여 링크는 운영진이 추후 안내해 드려요.')).toHaveLength(2);
  expect(nav.replace).toHaveBeenCalledWith('/ko/events/7?source=home', { scroll: false });
});

it('이미 열려 있던 행사라도 알림마다 새로 조회하며 일반 변경 안내는 내 신청 내역 없이도 읽는다', async () => {
  vi.mocked(fetchEventDetail).mockResolvedValueOnce(confirmed).mockResolvedValueOnce(initial);
  const { refresh } = await open('');
  await screen.findAllByText('참여 링크는 운영진이 추후 안내해 드려요.');
  nav.search = 'notification=42';
  await refresh();
  await waitFor(() => expect(fetchEventDetail).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(nav.read).toHaveBeenCalledWith(42));
  expect(nav.read).toHaveBeenCalledTimes(1);
});
