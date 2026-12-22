import type { ReactNode } from 'react';

import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { notificationKeys } from '../queries';
import { EVENT_SUBJECT, page, rawItem, stubApi } from '../test-fixtures';
import { NotificationBell } from './NotificationBell';
import { NotificationContentModal } from './NotificationContentModal';
import { NotificationInbox } from './NotificationInbox';

const account = vi.hoisted(() => ({ id: 7 as number | null }));

const nav = vi.hoisted(() => ({ search: '', replace: vi.fn() }));

vi.mock('next/navigation', () => ({
  usePathname: () => '/ko/events/7',
  useParams: () => ({ locale: 'ko' }),
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock('../use-notification-account', () => ({
  useNotificationAccount: () => account.id,
  useNotificationSession: () => account.id === null ? null : { id: account.id, role: 'MEMBER' },
  useNotificationInboxAccount: () => account.id === null ? null : { id: account.id, role: 'MEMBER', isCurrent: () => true },
}));

function renderWithClient(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
  return { client, ...render(ui, { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> }) };
}

function delayResponse(fetch: ReturnType<typeof stubApi>, path: string) {
  let release!: () => void;
  const pending = new Promise<void>((done) => { release = done; });
  const original = fetch.getMockImplementation()!;
  fetch.mockImplementation(async (url, init) => {
    const response = original(url, init);
    if (url.includes(path)) await pending;
    return response;
  });
  return release;
}

function returnToTab() {
  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
}

const COUNT = (unreadCount: number, availableCategories = ['STUDY', 'EVENT', 'FEEDBACK', 'ACCOUNT']) => ({
  status: 200,
  body: { unreadCount, canMarkAllRead: unreadCount > 0, availableCategories },
});

beforeEach(() => {
  account.id = 7;
  nav.search = '';
  nav.replace.mockReset();
  window.sessionStorage.clear();
  vi.stubGlobal('IntersectionObserver', undefined);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  focusManager.setFocused(undefined);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('헤더 알림 버튼', () => {
  it('온보딩을 마친 회원이 아니면 그리지 않는다', () => {
    account.id = null;
    stubApi(() => undefined);
    const { container } = renderWithClient(<NotificationBell locale='ko' />);
    expect(container).toBeEmptyDOMElement();
  });

  it.each([
    [0, null],
    [7, '7'],
    [99, '99'],
    [100, '99+'],
    [128, '99+'],
  ])('미읽음 %i → 배지 %s', async (count, badge) => {
    stubApi((url) => (url.pathname.endsWith('/unread-count') ? COUNT(count) : undefined));
    renderWithClient(<NotificationBell locale='ko' />);
    if (badge === null) {
      await waitFor(() => expect(screen.getAllByLabelText('알림')).not.toHaveLength(0));
      expect(screen.queryByTestId('notification-badge')).toBeNull();
    } else {
      await waitFor(() => expect(screen.getAllByTestId('notification-badge')[0]).toHaveTextContent(badge));
      // 스크린리더에는 실제 숫자를 알린다
      expect(screen.getAllByLabelText(`알림, 안 읽은 알림 ${count}개`)).not.toHaveLength(0);
    }
  });

  it('패널을 열면 최근 20건을 읽어 그리고 Escape 로 닫힌다', async () => {
    const fetch = stubApi((url) => {
      if (url.pathname.endsWith('/unread-count')) return COUNT(1);
      if (url.pathname.endsWith('/api/me/notifications')) return { status: 200, body: page([rawItem()]) };
      return undefined;
    });
    renderWithClient(<NotificationBell locale='ko' />);
    const trigger = await screen.findByRole('button', { name: /알림/ });
    fireEvent.click(trigger);
    const panel = await screen.findByRole('region', { name: '최근 알림' });
    expect(await within(panel).findByText('3회차 일정이 변경되었어요. 변경된 일시를 확인해 주세요.')).toBeInTheDocument();
    const listCall = fetch.mock.calls.find(([input]) => String(input).includes('/api/me/notifications?'));
    expect(String(listCall?.[0])).toContain('limit=20');
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('region', { name: '최근 알림' })).toBeNull());
  });
});

describe('내 알림함', () => {
  it('종류 필터는 서버가 준 종류만 그리고, 운영 필터가 사라지면 「전체 종류」로 돌아간다', async () => {
    let categories = ['STUDY', 'EVENT', 'FEEDBACK', 'ACCOUNT', 'MANAGEMENT'];
    const fetch = stubApi((url) => {
      if (url.pathname.endsWith('/unread-count')) return COUNT(1, categories);
      if (url.pathname.endsWith('/api/me/notifications')) {
        if (url.searchParams.get('category') === 'MANAGEMENT' && !categories.includes('MANAGEMENT')) {
          return { status: 403, body: { errorCode: 'NOTIFICATION_CATEGORY_NOT_ALLOWED', errorMessage: '권한 없음' } };
        }
        return { status: 200, body: page([rawItem()], { availableCategories: categories }) };
      }
      return undefined;
    });
    renderWithClient(<NotificationInbox />);
    const select = await screen.findByRole('combobox', { name: '알림 종류' });
    await waitFor(() => expect(within(select).getByRole('option', { name: '스터디 운영' })).toBeInTheDocument());

    fireEvent.change(select, { target: { value: 'MANAGEMENT' } });
    await waitFor(() =>
      expect(fetch.mock.calls.some(([input]) => String(input).includes('category=MANAGEMENT'))).toBe(true),
    );

    // 캡틴 권한이 풀린 뒤 다시 읽으면(여기서는 읽음 필터를 바꿈) 서버가 403 으로 거절한다
    categories = ['STUDY', 'EVENT', 'FEEDBACK', 'ACCOUNT'];
    fireEvent.click(screen.getByRole('tab', { name: /안 읽음/ }));
    await waitFor(() => expect((screen.getByRole('combobox', { name: '알림 종류' }) as HTMLSelectElement).value).toBe('all'));
    expect(within(screen.getByRole('combobox', { name: '알림 종류' })).queryByRole('option', { name: '스터디 운영' })).toBeNull();
  });

  it('20건 다음은 커서 하나로 이어 읽고, 전체 건수는 첫 페이지 값을 쓴다', async () => {
    const fetch = stubApi((url) => {
      if (url.pathname.endsWith('/unread-count')) return COUNT(2);
      if (url.pathname.endsWith('/api/me/notifications')) {
        const cursor = url.searchParams.get('cursor');
        return cursor === 'next-1'
          ? { status: 200, body: page([rawItem({ id: 2, payload: { count: 1, meetings: [{ meetingId: 2, meetingKind: 'REGULAR', meetingNumber: 5 }] } })], { totalCount: 21 }) }
          : { status: 200, body: page([rawItem({ id: 1 })], { totalCount: 21, hasNext: true, nextCursor: 'next-1' }) };
      }
      return undefined;
    });
    renderWithClient(<NotificationInbox />);
    expect(await screen.findByText('21개의 알림')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: '알림 더 보기' }));
    expect(await screen.findByText('5회차 일정이 변경되었어요. 변경된 일시를 확인해 주세요.')).toBeInTheDocument();
    const next = fetch.mock.calls.map(([input]) => String(input)).find((input) => input.includes('cursor='));
    expect(next).toContain('cursor=next-1');
    expect(screen.queryByRole('button', { name: '알림 더 보기' })).toBeNull();
  });

  it('모두 읽음 실패 뒤 다시 누르면 같은 키로 재시도하고, 성공하면 키를 버린다', async () => {
    const keys: string[] = [];
    let fail = true;
    stubApi((url, init) => {
      if (url.pathname.endsWith('/unread-count')) return COUNT(3);
      if (url.pathname.endsWith('/read-all')) {
        keys.push(new Headers(init?.headers).get('Idempotency-Key') ?? '');
        if (fail) return { status: 500, body: { errorCode: 'INTERNAL_ERROR', errorMessage: '서버 오류' } };
        return { status: 200, body: { asOf: '2026-12-05T10:05:00Z', updatedCount: 3, unreadCount: 0 } };
      }
      if (url.pathname.endsWith('/api/me/notifications')) return { status: 200, body: page([rawItem()]) };
      return undefined;
    });
    renderWithClient(<NotificationInbox />);
    const button = await screen.findByRole('button', { name: '모두 읽음' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    expect(await screen.findByText('읽음 상태를 저장하지 못했어요. 다시 시도해 주세요.')).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: '모두 읽음' }));
    await waitFor(() => expect(keys).toHaveLength(2));
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(keys[1]).toBe(keys[0]);
  });

  it('권한 범위가 바뀌어 409 면 키를 버리고 다음 시도는 새 키다', async () => {
    const keys: string[] = [];
    stubApi((url, init) => {
      if (url.pathname.endsWith('/unread-count')) return COUNT(3);
      if (url.pathname.endsWith('/read-all')) {
        keys.push(new Headers(init?.headers).get('Idempotency-Key') ?? '');
        return keys.length === 1
          ? { status: 409, body: { errorCode: 'NOTIFICATION_READ_ALL_SCOPE_CHANGED', errorMessage: '범위 바뀜' } }
          : { status: 200, body: { asOf: '2026-12-05T10:05:00Z', updatedCount: 3, unreadCount: 0 } };
      }
      if (url.pathname.endsWith('/api/me/notifications')) return { status: 200, body: page([rawItem()]) };
      return undefined;
    });
    renderWithClient(<NotificationInbox />);
    const button = await screen.findByRole('button', { name: '모두 읽음' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(keys).toHaveLength(1));
    await waitFor(() => expect(screen.getByRole('button', { name: '모두 읽음' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '모두 읽음' }));
    await waitFor(() => expect(keys).toHaveLength(2));
    expect(keys[1]).not.toBe(keys[0]);
    expect(screen.queryByText('읽음 상태를 저장하지 못했어요. 다시 시도해 주세요.')).toBeNull();
  });

  it('안 읽음 필터에서 팝업으로 읽은 줄은 팝업을 닫을 때 빠진다', async () => {
    const notice = rawItem({
      id: 5,
      type: 'STUDY_NOTICE',
      payload: { noticeId: 77 },
      action: { type: 'POPUP_NOTICE', destination: 'STUDY_SCHEDULE', target: { studyId: 42, studyGroupId: 7, meetingId: null, eventId: null, feedbackId: null } },
    });
    stubApi((url) => {
      if (url.pathname.endsWith('/unread-count')) return COUNT(1);
      if (url.pathname.endsWith('/5/content'))
        return {
          status: 200,
          body: {
            notificationId: 5, contentType: 'STUDY_NOTICE', sourceId: 77, title: '이번 주 안내', body: '본문',
            contentFormat: 'TEXT', senderName: '네비게이터', senderWithdrawn: false, sentAt: '2026-12-05T08:00:00Z',
            subject: notice.subject, detailAction: { ...notice.action, type: 'NAVIGATE' },
          },
        };
      if (url.pathname.endsWith('/5/read')) return { status: 200, body: { notificationId: 5, readAt: '2026-12-05T10:00:00Z', unreadCount: 0 } };
      if (url.pathname.endsWith('/api/me/notifications')) return { status: 200, body: page([notice]) };
      return undefined;
    });
    renderWithClient(<NotificationInbox />);
    fireEvent.click(await screen.findByRole('tab', { name: /안 읽음/ }));
    fireEvent.click(await screen.findByRole('button', { name: /새로운 공지가 도착했어요/ }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: /새로운 공지가 도착했어요/ })).toBeInTheDocument());
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('button', { name: /새로운 공지가 도착했어요/ })).toBeNull());
    // 마지막 안 읽은 알림을 읽었으면 「N개의 알림」도 줄어 빈 목록과 어긋나지 않는다
    expect(screen.getByText('0개의 알림')).toBeInTheDocument();
    expect(screen.getByText('조건에 맞는 알림이 없어요.')).toBeInTheDocument();
  });
});

describe('원문 팝업', () => {
  const mail = rawItem({
    id: 8,
    type: 'EVENT_ANNOUNCEMENT',
    category: 'EVENT',
    subject: EVENT_SUBJECT,
    payload: { eventMailId: 31 },
    action: { type: 'POPUP_EVENT_MAIL', destination: 'EVENT_DETAIL', target: { studyId: null, studyGroupId: null, meetingId: null, eventId: 7, feedbackId: null } },
  });

  it('HTML 메일은 스크립트 · 같은 출처 권한 없이 격리하고, iframe 이 읽힌 뒤 읽음을 한 번 부른다', async () => {
    const reads: string[] = [];
    stubApi((url) => {
      if (url.pathname.endsWith('/8/content'))
        return {
          status: 200,
          body: {
            notificationId: 8, contentType: 'EVENT_MAIL', sourceId: 31, title: '행사 안내', body: '<p>안내</p><script>alert(1)</script>',
            contentFormat: 'HTML', senderName: 'STUDYCLUB_TEAM', senderWithdrawn: false, sentAt: '2026-12-05T08:00:00Z',
            subject: EVENT_SUBJECT, detailAction: { ...mail.action, type: 'NAVIGATE' },
          },
        };
      if (url.pathname.endsWith('/8/read')) {
        reads.push(url.pathname);
        return { status: 200, body: { notificationId: 8, readAt: '2026-12-05T10:00:00Z', unreadCount: 0 } };
      }
      return undefined;
    });
    renderWithClient(<NotificationContentModal accountId={7} item={mail as never} locale='ko' onClose={() => {}} />);
    const frame = (await screen.findByTitle('행사 안내')) as HTMLIFrameElement;
    expect(frame.getAttribute('sandbox')).toBe('allow-popups allow-popups-to-escape-sandbox');
    expect(frame.getAttribute('srcdoc')).toMatch(/^<base target="_blank">/);
    expect(screen.getByText(/스터디클럽 운영진/)).toBeInTheDocument();
    // jsdom 은 srcdoc 을 넣으면 스스로 load 를 낸다. 한 번 더 load 가 와도 읽음은 한 번만
    fireEvent.load(frame);
    await waitFor(() => expect(reads).toHaveLength(1));
    fireEvent.load(frame);
    // 팝업 아래 상세 버튼은 원문을 본 것이 아니라 읽음 쿼리를 붙이지 않는다
    expect(screen.getByRole('link', { name: '행사 상세 보기' })).toHaveAttribute('href', '/ko/events/7');
  });

  it('원문이 없으면 안내만 보이고 읽음을 부르지 않는다', async () => {
    const reads: string[] = [];
    stubApi((url) => {
      if (url.pathname.endsWith('/8/content'))
        return { status: 404, body: { errorCode: 'NOTIFICATION_CONTENT_UNAVAILABLE', errorMessage: '없음' } };
      if (url.pathname.endsWith('/8/read')) reads.push(url.pathname);
      return undefined;
    });
    renderWithClient(<NotificationContentModal accountId={7} item={mail as never} locale='ko' onClose={() => {}} />);
    expect(
      await screen.findByText('안내 메일을 불러올 수 없어요. 행사 상세에서 현재 안내를 확인해 주세요.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '행사 상세 보기' })).toBeInTheDocument();
    expect(reads).toHaveLength(0);
  });
});

// ── PR #606 리뷰 반영 ─────────────────────────────────────────────────────

const NOTICE_ACTION = {
  type: 'POPUP_NOTICE',
  destination: 'STUDY_SCHEDULE',
  target: { studyId: 42, studyGroupId: 7, meetingId: null, eventId: null, feedbackId: null },
};

function noticeContent(over: Record<string, unknown> = {}) {
  return {
    notificationId: 5, contentType: 'STUDY_NOTICE', sourceId: 77, title: '이번 주 안내', body: '읽을 논문\nhttps://arxiv.org/abs/1706.03762',
    contentFormat: 'TEXT', senderName: '탈퇴한 회원', senderWithdrawn: true, sentAt: '2026-12-05T08:00:00Z',
    subject: rawItem().subject, detailAction: { ...NOTICE_ACTION, type: 'NAVIGATE' },
    ...over,
  };
}

/** 화면에 보이면 곧바로 교차했다고 알리는 IntersectionObserver — 끝까지 내려 둔 상태를 흉내 낸다. */
class InstantObserver {
  constructor(private callback: (entries: { isIntersecting: boolean }[]) => void) {}
  observe() {
    this.callback([{ isIntersecting: true }]);
  }
  disconnect() {}
  unobserve() {}
}

describe('원문 팝업 — 리뷰 반영', () => {
  const notice = rawItem({ id: 5, type: 'STUDY_NOTICE', payload: { noticeId: 77 }, action: NOTICE_ACTION });

  it('헤더 밖 body 로 옮겨 그리고, 제목까지 Clarity 마스킹 안에 있다', async () => {
    stubApi((url) => (url.pathname.endsWith('/5/content') ? { status: 200, body: noticeContent() } : undefined));
    const { container } = renderWithClient(
      <NotificationContentModal accountId={7} item={notice as never} locale='ko' onClose={() => {}} />,
    );
    const dialog = await screen.findByRole('dialog');
    expect(container.contains(dialog)).toBe(false);
    expect(dialog.closest('[data-clarity-mask="true"]')).not.toBeNull();
  });

  it('공지는 메일 양식으로 그리고, 본문 링크 · 「내 스터디 보러 가기」는 새 탭(읽음 쿼리 없음), 탈퇴한 작성자는 「탈퇴한 회원」', async () => {
    stubApi((url) => {
      if (url.pathname.endsWith('/5/content')) return { status: 200, body: noticeContent() };
      if (url.pathname.endsWith('/5/read')) return { status: 200, body: { notificationId: 5, readAt: '2026-12-05T10:00:00Z', unreadCount: 0 } };
      return undefined;
    });
    renderWithClient(<NotificationContentModal accountId={7} item={notice as never} locale='en' onClose={() => {}} />);
    const study = await screen.findByRole('link', { name: 'Go to my study' });
    expect(study).toHaveAttribute('href', '/en/my/joined/42/schedule');
    expect(study).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('link', { name: 'https://arxiv.org/abs/1706.03762' })).toHaveAttribute('target', '_blank');
    expect(screen.getByText(/Sent by Withdrawn member\./)).toBeInTheDocument();
  });

  it('저장된 원문이 만료되고 재조회가 404이면 이전 공지를 보여주거나 읽지 않는다', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(notificationKeys.content(7, 5), noticeContent(), { updatedAt: Date.now() - 90_000 });
    const fetch = stubApi(() => ({ status: 404, body: { errorCode: 'NOTIFICATION_CONTENT_UNAVAILABLE' } }));
    render(
      <QueryClientProvider client={client}>
        <NotificationContentModal accountId={7} item={notice as never} locale='ko' onClose={() => {}} />
      </QueryClientProvider>,
    );
    await screen.findByText('공지를 불러올 수 없어요.');
    expect(screen.queryByText(/읽을 논문/)).toBeNull();
    expect(fetch.mock.calls.some(([url]) => url.endsWith('/5/read'))).toBe(false);
  });

  it('읽음 요청이 실패하면 다시 열 때 다시 보낸다', async () => {
    let reads = 0;
    stubApi((url) => {
      if (url.pathname.endsWith('/5/content')) return { status: 200, body: noticeContent() };
      if (url.pathname.endsWith('/5/read')) {
        reads += 1;
        return reads === 1
          ? { status: 500, body: { errorCode: 'INTERNAL_ERROR', errorMessage: '서버 오류' } }
          : { status: 200, body: { notificationId: 5, readAt: '2026-12-05T10:00:00Z', unreadCount: 0 } };
      }
      return undefined;
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = (item: unknown) => (
      <QueryClientProvider client={client}>
        <NotificationContentModal accountId={7} item={item as never} locale='ko' onClose={() => {}} />
      </QueryClientProvider>
    );
    const { rerender } = render(view(notice));
    await waitFor(() => expect(reads).toBe(1));
    rerender(view(null));
    rerender(view(notice));
    await waitFor(() => expect(reads).toBe(2));
  });
});

const memberCategories = ['STUDY', 'EVENT', 'FEEDBACK', 'ACCOUNT'];
const captainCategories = [...memberCategories, 'MANAGEMENT'];
const n24 = rawItem({
  id: 31,
  type: 'STUDY_APPLICATION_RECEIVED',
  category: 'MANAGEMENT',
  payload: { applicationId: 502 },
  action: { type: 'ADMIN_TAB', destination: 'ADMIN_STUDY_APPLICANTS', target: { studyId: 9, studyGroupId: null, meetingId: null, eventId: null, feedbackId: null } },
});

describe('헤더 패널 — 리뷰 반영', () => {
  it.each(['목록', '읽음 저장'])('%s 응답이 먼저 와도 공지 팝업을 유지하고 읽은 상태를 되돌리지 않는다', async (first) => {
    const notice = rawItem({ id: 5, type: 'STUDY_NOTICE', payload: { noticeId: 77 }, action: NOTICE_ACTION });
    const readAt = '2026-12-05T10:00:00Z';
    const fetch = stubApi((url) => {
      if (url.pathname.endsWith('/unread-count')) return COUNT(1);
      if (url.pathname.endsWith('/5/content')) return { status: 200, body: noticeContent() };
      if (url.pathname.endsWith('/5/read')) return { status: 200, body: { notificationId: 5, readAt, unreadCount: 0 } };
      if (url.pathname.endsWith('/api/me/notifications')) return { status: 200, body: page([notice]) };
    });
    const releaseList = delayResponse(fetch, '/notifications?');
    const releaseRead = delayResponse(fetch, '/5/read');
    const { client } = renderWithClient(<NotificationBell locale='ko' />);
    const trigger = await screen.findByRole('button', { name: '알림, 안 읽은 알림 1개' });
    const recent = notificationKeys.recent(7);
    client.setQueryData(recent, page([notice]));
    fireEvent.click(trigger);
    fireEvent.click(await screen.findByRole('button', { name: /새로운 공지가 도착했어요/ }));
    await screen.findByText(/읽을 논문/);
    await waitFor(() => expect(client.isMutating()).toBe(1));
    expect(client.isFetching({ queryKey: recent })).toBe(1);

    if (first === '목록') {
      await act(async () => releaseList());
      await waitFor(() => expect(client.isFetching({ queryKey: recent })).toBe(0));
      await act(async () => releaseRead());
    } else {
      await act(async () => releaseRead());
      await waitFor(() => expect(client.isMutating()).toBe(0));
      await act(async () => releaseList());
    }
    await waitFor(() => {
      expect(client.isFetching() + client.isMutating()).toBe(0);
      expect(client.getQueryData(recent)).toMatchObject({ items: [{ id: 5, readAt }] });
      expect(screen.queryAllByTestId('notification-badge')).toHaveLength(0);
    });
    expect(screen.getByRole('dialog')).toHaveTextContent(/읽을 논문/);
  });

  it('원문 알림을 누르면 패널을 먼저 닫고 팝업만 연다 — Escape 는 팝업만 닫는다', async () => {
    const notice = rawItem({ id: 5, type: 'STUDY_NOTICE', payload: { noticeId: 77 }, action: NOTICE_ACTION });
    stubApi((url) => {
      if (url.pathname.endsWith('/unread-count')) return COUNT(1);
      if (url.pathname.endsWith('/5/content')) return { status: 200, body: noticeContent() };
      if (url.pathname.endsWith('/5/read')) return { status: 200, body: { notificationId: 5, readAt: '2026-12-05T10:00:00Z', unreadCount: 0 } };
      if (url.pathname.endsWith('/api/me/notifications')) return { status: 200, body: page([notice]) };
      return undefined;
    });
    renderWithClient(<NotificationBell locale='ko' />);
    fireEvent.click(await screen.findByRole('button', { name: /알림/ }));
    fireEvent.click(await screen.findByRole('button', { name: /새로운 공지가 도착했어요/ }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '최근 알림' })).toBeNull();
  });

  it('종 패널에서 공지를 읽던 중 계정이 바뀌면 새 계정으로 같은 공지를 조회하지 않는다', async () => {
    const notice = rawItem({ id: 5, type: 'STUDY_NOTICE', payload: { noticeId: 77 }, action: NOTICE_ACTION });
    let requests = 0;
    stubApi((url) => {
      if (url.pathname.endsWith('/unread-count')) return COUNT(1);
      if (url.pathname.endsWith('/5/content')) {
        requests++;
        return { status: 200, body: noticeContent() };
      }
      if (url.pathname.endsWith('/api/me/notifications')) return { status: 200, body: page([notice]) };
    });
    const { rerender } = renderWithClient(<NotificationBell locale='ko' />);
    fireEvent.click(await screen.findByRole('button', { name: /알림/ }));
    fireEvent.click(await screen.findByRole('button', { name: /새로운 공지가 도착했어요/ }));
    await screen.findByText(/읽을 논문/);
    account.id = 8;
    rerender(<NotificationBell locale='ko' />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(requests).toBe(1);
  });

  it('종 패널을 열고 탭에 복귀하면 최근 목록을 다시 읽는다', async () => {
    let changed = false;
    stubApi((url) => {
      if (url.pathname.endsWith('/unread-count')) return COUNT(changed ? 0 : 1);
      if (url.pathname.endsWith('/api/me/notifications')) return { status: 200, body: page(changed ? [] : [rawItem()]) };
    });
    renderWithClient(<NotificationBell locale='ko' />);
    fireEvent.click(await screen.findByRole('button', { name: /알림/ }));
    await screen.findByText(/3회차 일정/);
    changed = true;
    returnToTab();
    expect(await screen.findByText('아직 도착한 알림이 없어요.')).toBeInTheDocument();
  });

  it('다시 읽기가 실패하면 목록은 두고 오류와 「다시 시도」를 보인다', async () => {
    let fail = false;
    stubApi((url) => {
      if (url.pathname.endsWith('/unread-count')) return COUNT(1);
      if (url.pathname.endsWith('/api/me/notifications'))
        return fail ? { status: 500, body: { errorCode: 'INTERNAL_ERROR', errorMessage: '서버 오류' } } : { status: 200, body: page([rawItem()]) };
      return undefined;
    });
    renderWithClient(<NotificationBell locale='ko' />);
    const trigger = await screen.findByRole('button', { name: /알림/ });
    fireEvent.click(trigger);
    expect(await screen.findByText('3회차 일정이 변경되었어요. 변경된 일시를 확인해 주세요.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '알림 패널 닫기' }));
    fail = true;
    fireEvent.click(trigger);
    expect(await screen.findByRole('button', { name: '다시 시도' })).toBeInTheDocument();
    expect(screen.getByText('3회차 일정이 변경되었어요. 변경된 일시를 확인해 주세요.')).toBeInTheDocument();
  });
});

describe('내 알림함 — 리뷰 반영', () => {
  const second = (id: number) =>
    rawItem({ id, payload: { count: 1, meetings: [{ meetingId: id, meetingKind: 'REGULAR', meetingNumber: 5 }] } });

  it('다음 페이지가 실패하면 목록은 두고 자동으로 다시 부르지 않으며, 「알림 더 보기」가 같은 커서로 다시 부른다', async () => {
    vi.stubGlobal('IntersectionObserver', InstantObserver);
    let nextCalls = 0;
    const fetch = stubApi((url) => {
      if (url.pathname.endsWith('/unread-count')) return COUNT(2);
      if (url.pathname.endsWith('/api/me/notifications')) {
        if (url.searchParams.get('cursor') === 'c1') {
          nextCalls += 1;
          return nextCalls === 1
            ? { status: 500, body: { errorCode: 'INTERNAL_ERROR', errorMessage: '서버 오류' } }
            : { status: 200, body: page([second(2)], { totalCount: 21 }) };
        }
        return { status: 200, body: page([rawItem({ id: 1 })], { totalCount: 21, hasNext: true, nextCursor: 'c1' }) };
      }
      return undefined;
    });
    renderWithClient(<NotificationInbox />);
    expect(await screen.findByText('다음 알림을 불러오지 못했어요. 「알림 더 보기」를 다시 눌러 주세요.')).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(nextCalls).toBe(1);
    expect(screen.getByText('3회차 일정이 변경되었어요. 변경된 일시를 확인해 주세요.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '알림 더 보기' }));
    expect(await screen.findByText('5회차 일정이 변경되었어요. 변경된 일시를 확인해 주세요.')).toBeInTheDocument();
    expect(fetch.mock.calls.filter(([input]) => String(input).includes('cursor=c1'))).toHaveLength(2);
  });

  it('오래된 커서(NOTIFICATION_SNAPSHOT_EXPIRED)면 열어 둔 페이지를 버리고 첫 20건부터 다시 읽는다', async () => {
    let firstCalls = 0;
    stubApi((url) => {
      if (url.pathname.endsWith('/unread-count')) return COUNT(2);
      if (url.pathname.endsWith('/api/me/notifications')) {
        if (url.searchParams.get('cursor') === 'c1')
          return { status: 400, body: { errorCode: 'NOTIFICATION_SNAPSHOT_EXPIRED', errorMessage: '만료' } };
        firstCalls += 1;
        return { status: 200, body: page([rawItem({ id: 1 })], { totalCount: 21, hasNext: true, nextCursor: 'c1' }) };
      }
      return undefined;
    });
    renderWithClient(<NotificationInbox />);
    fireEvent.click(await screen.findByRole('button', { name: '알림 더 보기' }));
    const before = firstCalls;
    await waitFor(() => expect(firstCalls).toBeGreaterThan(before));
    expect(await screen.findByRole('button', { name: '알림 더 보기' })).toBeEnabled();
    expect(screen.queryByText('다음 알림을 불러오지 못했어요. 「알림 더 보기」를 다시 눌러 주세요.')).toBeNull();
  });

  it('N24 는 운영 콘솔 신청자 탭을 새 탭으로 연다', async () => {
    stubApi((url) => {
      if (url.pathname.endsWith('/unread-count')) return COUNT(1, ['STUDY', 'EVENT', 'FEEDBACK', 'ACCOUNT', 'MANAGEMENT']);
      if (url.pathname.endsWith('/api/me/notifications')) return { status: 200, body: page([n24], { availableCategories: captainCategories }) };
      return undefined;
    });
    renderWithClient(<NotificationInbox />);
    const link = await screen.findByRole('link', { name: /담당 스터디에 새 신청이 도착했어요/ });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('href')).toMatch(/\/studies\/9\?tab=crew&notification=31$/);
  });

  it.each([
    ['목록', '목록'],
    ['목록', '개수'],
    ['개수', '목록'],
    ['개수', '개수'],
  ])('첫 조회에서 %s만 이전 캡틴 권한이고 %s 응답이 늦으면 운영 알림과 필터를 남기지 않는다', async (stale, delayed) => {
    let sentStale = false;
    const fetch = stubApi((url) => {
      const kind = url.pathname.endsWith('/unread-count') ? '개수' : '목록';
      const captain = !sentStale && kind === stale;
      if (captain) sentStale = true;
      if (kind === '개수') return captain ? COUNT(2, captainCategories) : COUNT(1);
      return { status: 200, body: captain ? page([n24, rawItem()], { availableCategories: captainCategories }) : page([rawItem()]) };
    });
    const release = delayResponse(fetch, delayed === '목록' ? '/notifications?' : '/unread-count');
    const { client } = renderWithClient(<><NotificationBell locale='ko' /><NotificationInbox /></>);
    await waitFor(() => expect(fetch.mock.calls.length).toBeGreaterThanOrEqual(2));
    await waitFor(() => expect(client.isFetching()).toBe(1));
    await act(async () => release());
    await waitFor(() => {
      expect(client.isFetching()).toBe(0);
      expect(screen.getByText(/3회차 일정/)).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /담당 스터디에 새 신청/ })).toBeNull();
      expect(screen.queryByRole('option', { name: '스터디 운영' })).toBeNull();
      expect(screen.getByRole('button', { name: '알림, 안 읽은 알림 1개' })).toBeInTheDocument();
    });
  });

  it('「전체 종류」를 보던 캡틴의 권한이 풀리면 운영 필터와 기존 운영 알림이 모두 사라진다', async () => {
    let captain = true;
    const categories = () => (captain ? captainCategories : memberCategories);
    stubApi((url) => {
      if (url.pathname.endsWith('/unread-count')) return COUNT(2, categories());
      if (url.pathname.endsWith('/api/me/notifications'))
        return { status: 200, body: page(captain ? [n24, rawItem()] : [rawItem()], { availableCategories: categories() }) };
      return undefined;
    });
    const { container } = renderWithClient(<NotificationInbox />);
    expect(await screen.findByRole('link', { name: /담당 스터디에 새 신청이 도착했어요/ })).toBeInTheDocument();
    captain = false;
    // 탭으로 돌아와 개수를 다시 읽는 상황 — 권한 변경 응답을 받는다
    returnToTab();
    await waitFor(() => expect(screen.queryByRole('link', { name: /담당 스터디에 새 신청이 도착했어요/ })).toBeNull());
    expect(within(container).queryByRole('option', { name: '스터디 운영' })).toBeNull();
  });

  it.each(['알림함', '종 패널'])('%s에서 권한 해제 후 목록 조회가 실패해도 운영 알림을 노출하지 않는다', async (where) => {
    let captain = true;
    stubApi((url) => {
      if (url.pathname.endsWith('/unread-count')) return captain ? COUNT(2, captainCategories) : COUNT(1);
      if (url.pathname.endsWith('/api/me/notifications')) {
        if (!captain) return { status: 500, body: { errorCode: 'INTERNAL_ERROR' } };
        return { status: 200, body: page([n24, rawItem()], { availableCategories: captainCategories }) };
      }
    });
    const panel = where === '종 패널';
    const { client } = renderWithClient(panel ? <NotificationBell locale='ko' /> : <NotificationInbox />);
    if (panel) fireEvent.click(await screen.findByRole('button', { name: /알림/ }));
    await screen.findByRole('link', { name: /담당 스터디에 새 신청/ });
    const previous = page([n24], { availableCategories: captainCategories });
    client.setQueryData(notificationKeys.inbox(7, true, null), { pages: [previous], pageParams: [null] });
    captain = false;
    returnToTab();
    await screen.findByRole('button', { name: '다시 시도' });
    expect(screen.queryByRole('link', { name: /담당 스터디에 새 신청/ })).toBeNull();
    expect(client.getQueryData(notificationKeys.inbox(7, true, null))).toBeUndefined();
  });

  it('권한 해제 시 이전 모두 읽음 요청이 뒤늦게 실패해도 안내와 재시도 키를 남기지 않는다', async () => {
    let captain = true;
    const keys: string[] = [];
    const fetch = stubApi((url, init) => {
      if (url.pathname.endsWith('/unread-count')) return captain ? COUNT(2, captainCategories) : COUNT(1);
      if (url.pathname.endsWith('/read-all')) {
        keys.push(new Headers(init?.headers).get('Idempotency-Key') ?? '');
        return { status: 500, body: { errorCode: 'INTERNAL_ERROR' } };
      }
      return { status: 200, body: captain ? page([n24, rawItem()], { availableCategories: captainCategories }) : page([rawItem()]) };
    });
    const release = delayResponse(fetch, '/read-all');
    const { client } = renderWithClient(<NotificationInbox />);
    await screen.findByRole('option', { name: '스터디 운영' });
    const button = screen.getByRole('button', { name: '모두 읽음' });
    fireEvent.click(button);
    await screen.findByText('읽음 처리 중이에요.');
    captain = false;
    returnToTab();
    await screen.findByRole('tab', { name: '안 읽음 1' });
    await waitFor(() => expect(button).toBeEnabled());
    await act(async () => release());
    await waitFor(() => expect(client.isMutating()).toBe(0));
    expect(screen.queryByText(/읽음 상태를 저장하지 못했어요/)).toBeNull();
    fireEvent.click(button);
    await screen.findByText(/읽음 상태를 저장하지 못했어요/);
    expect(keys).toHaveLength(2);
    expect(keys[1]).not.toBe(keys[0]);
  });

  it('복귀 시 저장된 운영 필터에 권한이 없으면 기존 위치와 필터를 초기화한다', async () => {
    const key = 'sc_notification_inbox_v1_7_ko';
    window.sessionStorage.setItem(key, JSON.stringify({ read: 'unread', category: 'MANAGEMENT', pages: 3, scrollY: 600 }));
    stubApi((url) => {
      if (url.pathname.endsWith('/unread-count')) return COUNT(1);
      if (url.searchParams.has('category')) return { status: 403, body: { errorCode: 'NOTIFICATION_CATEGORY_NOT_ALLOWED' } };
      return { status: 200, body: page([rawItem()]) };
    });
    renderWithClient(<NotificationInbox />);
    await screen.findByText(/3회차 일정/);
    expect(JSON.parse(window.sessionStorage.getItem(key)!)).toEqual({ read: 'unread', category: null, pages: 1, scrollY: 0 });
  });

  it('복귀 시 캐시가 있어도 새 목록이 도착한 뒤 보던 알림 위치를 복원한다', async () => {
    const fetch = stubApi((url) => url.pathname.endsWith('/unread-count') ? COUNT(1) : { status: 200, body: page([second(2)]) });
    const release = delayResponse(fetch, '/notifications?');
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(notificationKeys.inbox(7, false, null), { pages: [page([rawItem()])], pageParams: [null] });
    window.sessionStorage.setItem('sc_notification_inbox_v1_7_ko',
      JSON.stringify({ read: 'all', category: null, pages: 1, scrollY: 80, anchor: { id: 2, top: -15 } }));
    render(<QueryClientProvider client={client}><NotificationInbox /></QueryClientProvider>);
    await screen.findByText(/3회차 일정/);
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    release();
    await screen.findByText(/5회차 일정/);
    await waitFor(() => expect(window.scrollTo).toHaveBeenCalledWith({ top: 15, behavior: 'instant' }));
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
  });

  it('캡틴 해제 응답이 목록에서 먼저 오면 미읽음 수 조회가 실패해도 새 권한을 반영한다', async () => {
    let captain = true;
    stubApi((url) => {
      if (url.pathname.endsWith('/unread-count')) return captain ? COUNT(2, captainCategories) : { status: 500, body: {} };
      return { status: 200, body: captain ? page([n24, rawItem()], { availableCategories: captainCategories }) : page([rawItem()]) };
    });
    renderWithClient(<NotificationInbox />);
    await screen.findByRole('link', { name: /담당 스터디에 새 신청/ });
    captain = false;
    returnToTab();
    await screen.findByRole('tab', { name: '안 읽음 1' });
    expect(screen.queryByRole('option', { name: '스터디 운영' })).toBeNull();
  });

  it('상세에서 돌아오면 저장해 둔 필터 · 페이지 수만큼 다시 읽는다', async () => {
    window.sessionStorage.setItem(
      'sc_notification_inbox_v1_7_ko',
      JSON.stringify({ read: 'unread', category: null, pages: 2, scrollY: 300 }),
    );
    const fetch = stubApi((url) => {
      if (url.pathname.endsWith('/unread-count')) return COUNT(2);
      if (url.pathname.endsWith('/api/me/notifications')) {
        return url.searchParams.get('cursor') === 'c1'
          ? { status: 200, body: page([second(2)], { totalCount: 21 }) }
          : { status: 200, body: page([rawItem({ id: 1 })], { totalCount: 21, hasNext: true, nextCursor: 'c1' }) };
      }
      return undefined;
    });
    renderWithClient(<NotificationInbox />);
    expect(await screen.findByText('5회차 일정이 변경되었어요. 변경된 일시를 확인해 주세요.')).toBeInTheDocument();
    const calls = fetch.mock.calls.map(([input]) => String(input)).filter((input) => input.includes('/api/me/notifications?'));
    expect(calls.every((input) => input.includes('unreadOnly=true'))).toBe(true);
    expect(calls.some((input) => input.includes('cursor=c1'))).toBe(true);
    await waitFor(() => expect(window.scrollTo).toHaveBeenCalledWith({ top: 300, behavior: 'instant' }));
  });
});

describe('목적지 읽음 (T076)', () => {
  it('알림에서 온 화면이면 한 번 읽음을 부르고 주소에서 notification 을 지운다', async () => {
    const { NotificationReadReceipt } = await import('./NotificationReadReceipt');
    nav.search = 'notification=9&tab=info';
    const reads: string[] = [];
    stubApi((url) => {
      if (url.pathname.endsWith('/9/read')) {
        reads.push(url.pathname);
        return { status: 200, body: { notificationId: 9, readAt: '2026-12-05T10:00:00Z', unreadCount: 0 } };
      }
      return undefined;
    });
    renderWithClient(<NotificationReadReceipt />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/ko/events/7?tab=info', { scroll: false }));
    expect(reads).toHaveLength(1);
  });

  it('읽음 응답이 늦어도 화면에서 바꾼 탭을 이전 값으로 되돌리지 않는다', async () => {
    const { NotificationReadReceipt } = await import('./NotificationReadReceipt');
    nav.search = 'notification=9&tab=info';
    const fetch = stubApi(() => ({ status: 500, body: {} }));
    const release = delayResponse(fetch, '/9/read');
    const { rerender } = renderWithClient(<NotificationReadReceipt />);
    await waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    nav.search = 'tab=details';
    rerender(<NotificationReadReceipt />);
    await act(async () => release());
    expect(nav.replace).toHaveBeenCalledWith('/ko/events/7?tab=info', { scroll: false });
    expect(nav.replace).toHaveBeenCalledTimes(1);
  });

  it('알림에서 온 길이 아니면 아무것도 부르지 않는다', async () => {
    const { NotificationReadReceipt } = await import('./NotificationReadReceipt');
    const fetch = stubApi(() => undefined);
    renderWithClient(<NotificationReadReceipt />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetch).not.toHaveBeenCalled();
    expect(nav.replace).not.toHaveBeenCalled();
  });
});
