import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { notificationKeys } from '../queries';
import { page, rawItem, stubApi } from '../test-fixtures';
import { NotificationBell } from './NotificationBell';
import { NotificationInbox } from './NotificationInbox';

const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/ko/my/notifications',
  useParams: () => ({ locale: 'ko' }),
  useRouter: () => nav,
}));

const member = {
  id: 7, role: 'MEMBER', email: 'crew@example.com', nickname: null, picture: null, onboardingCompletedAt: '2026-12-01T10:00:00Z',
};
const markAll = () => screen.getByRole('button', { name: '모두 읽음' });
const filter = () => screen.getByRole('combobox', { name: '알림 종류' });

function session(user: typeof member | null) {
  if (user) localStorage.setItem('sc_user', JSON.stringify(user));
  else localStorage.removeItem('sc_user');
  act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'sc_user' })); });
}

function renderInbox() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><NotificationBell locale='ko' /><NotificationInbox /></QueryClientProvider>);
  return client;
}

beforeEach(() => {
  session(member);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([false, true])('오프라인 클릭은 저장을 예약하지 않고 접수된 실패 건만 같은 키로 재시도한다 (이전 실패 %s)', async (failed) => {
  const keys: string[] = [];
  stubApi((url, init) => {
    if (url.pathname.endsWith('/read-all')) {
      keys.push(new Headers(init?.headers).get('Idempotency-Key')!);
      if (failed && keys.length === 1) return { status: 500, body: { errorCode: 'INTERNAL_ERROR' } };
      return { status: 200, body: { asOf: '2026-12-05T10:05:00Z', updatedCount: 1, unreadCount: 0 } };
    }
    return { status: 200, body: page([rawItem()]) };
  });
  const client = renderInbox();
  await screen.findByText(/3회차 일정/);
  if (failed) {
    fireEvent.click(markAll());
    await screen.findByText(/읽음 상태를 저장하지 못했어요/);
  }

  const isOnline = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  act(() => onlineManager.setOnline(false));
  fireEvent.click(markAll());
  expect(screen.getByRole('alert')).toHaveTextContent('인터넷 연결을 확인한 후 다시 시도해 주세요.');
  expect(client.isMutating()).toBe(0);
  isOnline.mockReturnValue(true);
  await act(async () => { onlineManager.setOnline(true); });
  expect(keys).toHaveLength(failed ? 1 : 0);
  fireEvent.click(markAll());
  await waitFor(() => expect(keys).toHaveLength(failed ? 2 : 1));
  expect(new Set(keys).size).toBe(1);
});

it('같은 권한에서 새 필터를 조회해도 목록의 미읽음 수와 모두 읽음 판정을 종·알림함에 반영한다', async () => {
  stubApi((url) => ({
    status: 200,
    body: url.searchParams.get('category') === 'STUDY' ? page([rawItem()]) : page([], { canMarkAllRead: false }),
  }));
  renderInbox();
  await screen.findByRole('option', { name: '스터디' });
  expect(markAll()).toBeDisabled();
  fireEvent.change(filter(), { target: { value: 'STUDY' } });
  await screen.findByText(/3회차 일정/);
  expect(screen.getByRole('tab', { name: '안 읽음 1' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '알림, 안 읽은 알림 1개' })).toBeInTheDocument();
  expect(markAll()).toBeEnabled();
});

it('다른 탭에서 로그인 계정이 바뀌면 이전 원문과 목록 캐시를 버리고 새 계정으로 이전 원문을 다시 요청하지 않는다', async () => {
  const notice = rawItem({
    id: 5, type: 'STUDY_NOTICE', payload: { noticeId: 77 }, readAt: '2026-12-05T10:00:00Z',
    action: { ...rawItem().action, type: 'POPUP_NOTICE' },
  });
  let switched = false;
  const fetch = stubApi((url) => {
    if (url.pathname.endsWith('/5/content')) return {
      status: 200, body: {
        notificationId: 5, contentType: 'STUDY_NOTICE', sourceId: 77, title: '이번 주 안내', body: '이전 계정의 공지',
        contentFormat: 'TEXT', senderName: '캡틴', senderWithdrawn: false, sentAt: '2026-12-05T08:00:00Z',
        subject: notice.subject, detailAction: rawItem().action,
      },
    };
    return { status: 200, body: page(switched ? [] : [notice], { canMarkAllRead: false }) };
  });
  const client = renderInbox();
  fireEvent.click(await screen.findByRole('button', { name: /새로운 공지가 도착했어요/ }));
  await screen.findByText('이전 계정의 공지');
  switched = true;
  session({ ...member, id: 8 });
  expect(screen.queryByRole('dialog')).toBeNull();
  await screen.findByText('0개의 알림');
  expect(client.getQueriesData({ queryKey: notificationKeys.account(7) })).toEqual([]);
  expect(fetch.mock.calls.filter(([input]) => input.includes('/5/content'))).toHaveLength(1);
  session(null);
  expect(nav.replace).toHaveBeenCalledWith('/ko/login?next=%2Fko%2Fmy%2Fnotifications');
  expect(screen.queryByRole('button', { name: '모두 읽음' })).toBeNull();
});

it.each(['다른 탭', '서버 409'])('%s에서 캡틴 해제를 감지하면 재시도와 펼쳐 둔 필터·스크롤을 초기화한다', async (source) => {
  session({ ...member, role: 'ADMIN' });
  let captain = true;
  const keys: string[] = [];
  stubApi((url, init) => {
    if (url.pathname.endsWith('/read-all')) {
      keys.push(new Headers(init?.headers).get('Idempotency-Key')!);
      if (source === '서버 409') {
        captain = false;
        return { status: 409, body: { errorCode: 'NOTIFICATION_READ_ALL_SCOPE_CHANGED' } };
      }
      return { status: 500, body: { errorCode: 'INTERNAL_ERROR' } };
    }
    const id = url.searchParams.has('cursor') ? 2 : 1;
    const availableCategories = [...page([]).availableCategories, ...(captain ? ['MANAGEMENT'] : [])];
    return { status: 200, body: page([rawItem({ id })], { availableCategories, hasNext: id === 1, nextCursor: id === 1 ? 'next' : null }) };
  });
  const client = renderInbox();
  await screen.findByRole('option', { name: '스터디 운영' });
  fireEvent.change(filter(), { target: { value: 'STUDY' } });
  fireEvent.click(await screen.findByRole('button', { name: '알림 더 보기' }));
  await screen.findAllByText(/3회차 일정/);
  await waitFor(() => expect(screen.getAllByText(/3회차 일정/)).toHaveLength(2));
  vi.mocked(window.scrollTo).mockClear();
  fireEvent.click(markAll());
  if (source === '다른 탭') {
    await screen.findByText(/읽음 상태를 저장하지 못했어요/);
    captain = false;
    session(member);
  }
  await waitFor(() => expect(screen.queryByRole('option', { name: '스터디 운영' })).toBeNull());
  await screen.findByText(/3회차 일정/);
  expect(filter()).toHaveValue('all');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
  expect(client.getQueryData(notificationKeys.inbox(7, false, 'STUDY'))).toBeUndefined();
  fireEvent.click(markAll());
  await waitFor(() => expect(keys).toHaveLength(2));
  expect(keys[1]).not.toBe(keys[0]);
});

it('최초 요청 후 24시간이 지난 재시도는 안내만 하고 한 번 더 눌러야 새 키로 요청한다', async () => {
  const keys: string[] = [];
  stubApi((url, init) => {
    if (url.pathname.endsWith('/read-all')) {
      keys.push(new Headers(init?.headers).get('Idempotency-Key')!);
      return { status: 500, body: { errorCode: 'INTERNAL_ERROR' } };
    }
    return { status: 200, body: page([rawItem()]) };
  });
  renderInbox();
  await screen.findByText(/3회차 일정/);
  fireEvent.click(markAll());
  await screen.findByText(/읽음 상태를 저장하지 못했어요/);
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 24 * 60 * 60 * 1000);
  fireEvent.click(markAll());
  expect(screen.getByRole('alert')).toHaveTextContent('다시 시도할 수 있는 시간이 지났어요.');
  expect(keys).toHaveLength(1);
  fireEvent.click(markAll());
  await waitFor(() => expect(keys).toHaveLength(2));
  expect(keys[1]).not.toBe(keys[0]);
});

it('저장 중 다른 탭에서 계정을 바꾸면 이전 모두 읽음 요청을 취소한다', async () => {
  let signal: AbortSignal | null | undefined;
  const fetch = stubApi((url, init) => {
    if (url.pathname.endsWith('/read-all')) {
      signal = init?.signal;
      return { status: 500, body: { errorCode: 'INTERNAL_ERROR' } };
    }
    return { status: 200, body: page([rawItem()]) };
  });
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  const original = fetch.getMockImplementation()!;
  fetch.mockImplementation(async (path, init) => {
    const response = original(path, init);
    if (path.endsWith('/read-all')) await pending;
    return response;
  });
  const client = renderInbox();
  await screen.findByText(/3회차 일정/);
  fireEvent.click(markAll());
  await screen.findByText('읽음 처리 중이에요.');
  session({ ...member, id: 8 });
  await act(async () => release());
  await waitFor(() => expect(client.isMutating()).toBe(0));
  expect(signal?.aborted).toBe(true);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('다른 탭에서 계정을 바꾼 직후 저장소 이벤트보다 먼저 클릭해도 새 계정으로 모두 읽음을 보내지 않는다', async () => {
  const fetch = stubApi(() => ({ status: 200, body: page([rawItem()]) }));
  renderInbox();
  await screen.findByText(/3회차 일정/);
  localStorage.setItem('sc_user', JSON.stringify({ ...member, id: 8 }));
  await act(async () => { fireEvent.click(markAll()); });
  expect(fetch.mock.calls.some(([url]) => url.endsWith('/read-all'))).toBe(false);
});

it('목록이 먼저 갱신돼도 개수 조회에서 받은 권한 해제는 반영하고 이전 원문 캐시도 비운다', async () => {
  const captainCategories = [...page([]).availableCategories, 'MANAGEMENT'];
  let changed = false;
  let stalePage = false;
  const fetch = stubApi((url) => {
    if (!changed || (!url.pathname.endsWith('/unread-count') && stalePage)) {
      stalePage = false;
      return { status: 200, body: page([rawItem()], { availableCategories: captainCategories, unreadCount: changed ? 2 : 1 }) };
    }
    return { status: 200, body: page([rawItem()]) };
  });
  const client = renderInbox();
  await screen.findByRole('option', { name: '스터디 운영' });
  client.setQueryData(notificationKeys.content(7, 45), { title: '기존 공지' });
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  const original = fetch.getMockImplementation()!;
  fetch.mockImplementation(async (path, init) => {
    const response = original(path, init);
    if (path.endsWith('/unread-count')) await pending;
    return response;
  });
  stalePage = changed = true;
  act(() => { void client.invalidateQueries({ queryKey: notificationKeys.account(7) }); });
  await screen.findByRole('tab', { name: '안 읽음 2' });
  await act(async () => release());
  await waitFor(() => expect(screen.queryByRole('option', { name: '스터디 운영' })).toBeNull());
  expect(client.getQueryData(notificationKeys.content(7, 45))).toBeUndefined();
});
