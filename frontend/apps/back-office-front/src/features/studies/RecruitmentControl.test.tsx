import type { ReactElement } from 'react';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RecruitmentControl } from '@/features/studies/RecruitmentControl';
import type { ApiStudyDetail } from '@/features/studies/types';

const routerRefresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: routerRefresh }) }));

function renderWithClient(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const detail = (patch: Partial<ApiStudyDetail>) =>
  ({
    id: 7,
    title: '데일리 리트코드',
    status: 'OPEN',
    phase: 'ONGOING',
    recruitStatus: 'RECRUITING',
    capacity: 10,
    ...patch,
  }) as ApiStudyDetail;

function mockFetch(status = 204, body: object | null = null) {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => new Response(body ? JSON.stringify(body) : null, { status }));
}

afterEach(() => {
  vi.restoreAllMocks();
  routerRefresh.mockReset();
});

describe('상세 머리 모집 단추', () => {
  it('작성 중 · 종료 · 운영 종료에는 그리지 않는다', () => {
    for (const patch of [
      { status: 'DRAFT', phase: null },
      { status: 'ENDED', phase: 'CLOSED' },
      { status: 'CLOSED', phase: 'CLOSED' },
      { status: 'OPEN', phase: 'CLOSED' },
    ] as const) {
      const { unmount } = renderWithClient(<RecruitmentControl detail={detail(patch)} />);
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
      unmount();
    }
  });

  it('진행 중 + 모집중 → 「모집 즉시 마감」, 확인 창에서 눌러야 recruitment/close 를 부른다', async () => {
    const fetchMock = mockFetch();
    renderWithClient(<RecruitmentControl detail={detail({})} />);

    expect(screen.queryByRole('button', { name: '추가 모집 열기' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '모집 즉시 마감' }));
    expect(fetchMock).not.toHaveBeenCalled();

    const dialog = screen.getByRole('dialog', { name: '모집 즉시 마감' });
    expect(within(dialog).getByRole('button', { name: '취소' })).toHaveAttribute('data-autofocus');
    fireEvent.click(within(dialog).getByRole('button', { name: '지금 마감' }));

    await waitFor(() => expect(routerRefresh).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/admin\/studies\/7\/recruitment\/close$/),
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('진행 중 + 마감 → 「추가 모집 열기」, 마감일 · 정원을 받아 recruitments 를 부른다', async () => {
    const fetchMock = mockFetch(201);
    renderWithClient(<RecruitmentControl detail={detail({ recruitStatus: 'RECRUIT_CLOSED' })} />);

    fireEvent.click(screen.getByRole('button', { name: '추가 모집 열기' }));
    const dialog = screen.getByRole('dialog', { name: '추가 모집 열기' });

    // 마감일 없이 열면 막는다
    fireEvent.click(within(dialog).getByRole('button', { name: '모집 열기' }));
    expect(await within(dialog).findByText('모집 마감일을 입력하세요.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    const deadline = within(dialog).getByRole('textbox', { name: /모집 마감일/ });
    fireEvent.change(deadline, { target: { value: '2099-01-10' } });
    fireEvent.blur(deadline);
    fireEvent.change(within(dialog).getByRole('textbox', { name: /모집 정원/ }), { target: { value: '15' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '모집 열기' }));

    await waitFor(() => expect(routerRefresh).toHaveBeenCalledOnce());
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toMatch(/\/api\/admin\/studies\/7\/recruitments\?displayTimeZone=/);
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({ recruitDeadline: '2099-01-10', capacity: 15 });
  });

  it('서버가 거절하면 창 안에 사유를 보인다', async () => {
    mockFetch(409, { errorCode: 'RECRUITMENT_ALREADY_CLOSED', errorMessage: '이미 마감된 모집입니다.' });
    renderWithClient(<RecruitmentControl detail={detail({ phase: 'RECRUITING' })} />);

    fireEvent.click(screen.getByRole('button', { name: '모집 즉시 마감' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '지금 마감' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('이미 마감된 모집입니다.');
    expect(routerRefresh).not.toHaveBeenCalled();
  });
});
