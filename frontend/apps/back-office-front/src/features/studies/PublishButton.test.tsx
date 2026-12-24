import type { ReactElement } from 'react';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { studyDetailFixture } from '../../../e2e/fixtures/study-detail';
import { PublishButton } from '@/features/studies/PublishButton';
import type { ApiStudyDetail } from '@/features/studies/types';

const routerRefresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: routerRefresh }) }));

function renderWithClient(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const detail = (patch: Partial<ApiStudyDetail>) =>
  ({ id: 7, title: '데일리 리트코드', status: 'DRAFT', ...patch }) as ApiStudyDetail;

/** 신청 폼 조회 · 공개 호출을 나눠 응답한다. */
function mockApi(questions: number, publishStatus = 204, closesOnPublish = false) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/application-form')) {
      return new Response(
        JSON.stringify({
          studyId: 7,
          title: '',
          description: null,
          questions: Array.from({ length: questions }, (_, i) => ({
            id: `q${i}`,
            label: '질문',
            type: 'TEXT',
            required: false,
          })),
        }),
        {
          status: 200,
        },
      );
    }
    if (url.includes('/api/admin/studies/7?')) {
      return Response.json({ ...studyDetailFixture(), id: 7, closesOnPublish });
    }
    return new Response(null, { status: publishStatus });
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  routerRefresh.mockReset();
});

describe('상세 머리 「사이트 공개」 단추', () => {
  it('미공개 + 폼 있음 → 누르면 확인 팝업, 「공개」를 눌러야 publish 를 부르고 다시 받는다', async () => {
    const fetchMock = mockApi(1);
    renderWithClient(<PublishButton detail={detail({ status: 'DRAFT' })} />);

    const toggle = screen.getByRole('button', { name: '사이트 공개' });
    await waitFor(() => expect(toggle).not.toHaveAttribute('aria-disabled'));

    fireEvent.click(toggle);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('‘데일리 리트코드’ 스터디를 공개하시겠습니까?')).toBeInTheDocument();
    const confirmButton = within(dialog).getByRole('button', { name: '공개' });
    await waitFor(() => expect(confirmButton).toBeEnabled());
    fireEvent.click(confirmButton);

    await waitFor(() => expect(routerRefresh).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/admin\/studies\/7\/publish$/),
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it.each([
    [true, 1],
    [false, 0],
  ])('공개하면 바로 마감되는지(%s)에 따라 경고를 보이고, 공개는 막지 않는다', async (closes, warnings) => {
    const fetchMock = mockApi(1, 204, closes);
    renderWithClient(<PublishButton detail={detail({ status: 'DRAFT' })} />);
    const toggle = screen.getByRole('button', { name: '사이트 공개' });
    await waitFor(() => expect(toggle).not.toHaveAttribute('aria-disabled'));
    fireEvent.click(toggle);

    const dialog = screen.getByRole('dialog');
    const confirmButton = within(dialog).getByRole('button', { name: '공개' });
    await waitFor(() => expect(confirmButton).toBeEnabled());
    expect(within(dialog).queryAllByText(/공개하면 바로 모집 마감됩니다/)).toHaveLength(warnings);
    fireEvent.click(confirmButton);

    await waitFor(() => expect(routerRefresh).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/publish$/),
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('미공개 + 질문 없는 폼 → 막혀 있고 이유가 아래에 보인다', async () => {
    mockApi(0);
    renderWithClient(<PublishButton detail={detail({ status: 'DRAFT' })} />);

    expect(await screen.findByText('신청 폼을 먼저 연결하세요.')).toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: '사이트 공개' });
    expect(toggle).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(toggle);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('시작 전(OPEN) → 「비공개 전환」을 누르면 비공개 확인 후 unpublish', async () => {
    const fetchMock = mockApi(1);
    renderWithClient(<PublishButton detail={detail({ status: 'OPEN' })} />);

    const toggle = screen.getByRole('button', { name: '비공개 전환' });
    // 머리의 다른 동작(모집 즉시 마감 등)과 같은 모양으로 한 줄에 놓인다
    expect(toggle).toHaveAttribute('data-variant', 'secondary');
    fireEvent.click(toggle);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '비공개로 전환' }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/admin\/studies\/7\/unpublish$/),
        expect.objectContaining({ method: 'POST' }),
      ),
    );
  });

  it('진행 중 → 공개 단추를 그리지 않는다', () => {
    mockApi(1);
    renderWithClient(<PublishButton detail={detail({ status: 'ONGOING' })} />);

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
