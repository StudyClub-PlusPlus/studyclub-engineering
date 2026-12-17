import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MyFeedbackDetail } from './MyFeedbackDetail';
import { feedbackKeys } from './queries';
import { stubApi } from '@/features/notifications/test-fixtures';

const nav = vi.hoisted(() => ({ search: '', replace: vi.fn() }));

vi.mock('next/navigation', () => ({
  useParams: () => ({ locale: 'ko', id: '42' }),
  usePathname: () => '/ko/my/feedbacks/42',
  useRouter: () => nav,
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock('./useOnboardedAccount', () => ({ useOnboardedAccount: () => 7 }));
vi.mock('@/features/notifications/use-notification-account', () => ({ useNotificationAccount: () => 7 }));

const detail = {
  id: 42,
  type: 'QUESTION',
  title: '일정 문의',
  status: 'ANSWERED',
  createdAt: '2026-12-01T08:00:00Z',
  content: '다음 일정이 궁금해요.',
  images: [],
  reply: { content: '금요일에 공지해요.', repliedAt: '2026-12-02T08:00:00Z' },
};

function openDetail(status: number, { cached = false, answered = true } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (cached) client.setQueryData(feedbackKeys.detail(7, 42), detail);
  const read = vi.fn();
  stubApi((url, init) => {
    if (url.pathname === '/api/me/feedbacks/42') {
      if (status === 200) return { status, body: answered ? detail : { ...detail, status: 'RECEIVED', reply: null } };
      return { status, body: { errorCode: status === 403 ? 'ONBOARDING_REQUIRED' : 'NOT_FOUND' } };
    }
    if (url.pathname === '/api/me/notifications/8/read') {
      read(init?.method);
      return { status: 200, body: { notificationId: 8, readAt: '2026-12-02T09:00:00Z', unreadCount: 0 } };
    }
    return undefined;
  });
  render(
    <QueryClientProvider client={client}>
      <MyFeedbackDetail />
    </QueryClientProvider>,
  );
  return read;
}

beforeEach(() => {
  nav.search = 'notification=8';
  nav.replace.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('문의 답변 알림에서 상세로 이동', () => {
  it('답변을 표시한 뒤 읽음을 한 번만 저장한다', async () => {
    const read = openDetail(200);
    expect(await screen.findByText('금요일에 공지해요.')).toBeInTheDocument();
    await waitFor(() => expect(read).toHaveBeenCalledWith('PUT'));
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('문의에 아직 답변이 없으면 답변 알림을 읽지 않는다', async () => {
    const read = openDetail(200, { answered: false });
    expect(await screen.findByText('답변을 준비하고 있어요')).toBeInTheDocument();
    expect(read).not.toHaveBeenCalled();
  });

  it('이전에 열어 본 문의도 다시 조회할 수 없으면 읽지 않고 알림함으로 돌아갈 수 있다', async () => {
    const read = openDetail(404, { cached: true });
    expect(await screen.findByText('찾을 수 없는 문의입니다.')).toBeInTheDocument();
    expect(read).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: '알림함으로 돌아가기' })).toHaveAttribute('href', '/ko/my/notifications');
  });

  it('온보딩이 필요하면 읽지 않고 복귀 주소에 알림 번호를 유지한다', async () => {
    const read = openDetail(403);
    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith('/ko/onboarding?next=' + encodeURIComponent('/ko/my/feedbacks/42?notification=8')),
    );
    expect(read).not.toHaveBeenCalled();
  });

  it('문의 목록에서 직접 왔으면 기존 안내와 목록 링크만 보여 준다', async () => {
    nav.search = '';
    const read = openDetail(404);
    expect(await screen.findByText('찾을 수 없는 문의입니다.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '목록으로' })).toHaveAttribute('href', '/ko/my/feedbacks');
    expect(screen.queryByRole('link', { name: '알림함으로 돌아가기' })).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });
});
