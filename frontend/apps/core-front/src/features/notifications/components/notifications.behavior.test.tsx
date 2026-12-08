import type { ReactNode } from 'react';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { EVENT_SUBJECT, page, rawItem, stubApi } from '../test-fixtures';
import { NotificationBell } from './NotificationBell';
import { NotificationContentModal } from './NotificationContentModal';
import { NotificationInbox } from './NotificationInbox';

const account = vi.hoisted(() => ({ id: 7 as number | null }));

vi.mock('next/navigation', () => ({
  usePathname: () => '/ko',
  useParams: () => ({ locale: 'ko' }),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock('../use-notification-account', () => ({ useNotificationAccount: () => account.id }));
vi.mock('@/features/feedback/useOnboardedAccount', () => ({
  useOnboardedAccount: () => account.id ?? undefined,
}));

function renderWithClient(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const COUNT = (unreadCount: number, availableCategories = ['STUDY', 'EVENT', 'FEEDBACK', 'ACCOUNT']) => ({
  status: 200,
  body: { unreadCount, canMarkAllRead: unreadCount > 0, availableCategories },
});

beforeEach(() => {
  account.id = 7;
  vi.stubGlobal('IntersectionObserver', undefined);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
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
    expect(screen.getByRole('link', { name: '행사 상세 보기' })).toHaveAttribute('href', '/ko/events/7?notification=8');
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
    expect(await screen.findByText('안내 메일을 불러올 수 없어요.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '행사 상세 보기' })).toBeInTheDocument();
    expect(reads).toHaveLength(0);
  });
});
