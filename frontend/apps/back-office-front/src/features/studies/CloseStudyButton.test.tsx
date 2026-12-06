import type { ReactElement } from 'react';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CloseStudyButton } from '@/features/studies/CloseStudyButton';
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
    status: 'ENDED',
    canClose: true,
    closeBlockedReason: null,
    ...patch,
  }) as ApiStudyDetail;

function mockClose(status = 204, body: object | null = null) {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => new Response(body ? JSON.stringify(body) : null, { status }));
}

afterEach(() => {
  vi.restoreAllMocks();
  routerRefresh.mockReset();
});

describe('상세 머리 「운영 종료」', () => {
  it('종료된 최신 기수 → 누르면 채널을 지웠는지 묻고, 확인 창의 「운영 종료」를 눌러야 close 를 부르고 다시 받는다', async () => {
    const fetchMock = mockClose();
    renderWithClient(<CloseStudyButton detail={detail({})} />);

    const button = screen.getByRole('button', { name: '운영 종료' });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(fetchMock).not.toHaveBeenCalled();

    const dialog = screen.getByRole('dialog', { name: '운영 종료' });
    // 대상은 제목이 아니라 제목 아래 description 에 둔다 (POL-0008)
    expect(within(dialog).getByText('데일리 리트코드')).toBeInTheDocument();
    expect(within(dialog).getByText('디스코드 채널을 모두 지웠나요?')).toBeInTheDocument();
    expect(within(dialog).getByText(/운영 종료는 되돌릴 수 없습니다/)).toBeInTheDocument();
    // 결정을 묻는 창은 취소가 기본 포커스다 (POL-0008)
    expect(within(dialog).getByRole('button', { name: '취소' })).toHaveAttribute('data-autofocus');
    fireEvent.click(within(dialog).getByRole('button', { name: '운영 종료' }));

    await waitFor(() => expect(routerRefresh).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/admin\/studies\/7\/close$/),
      expect.objectContaining({ method: 'POST' }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('확인 창에서 취소하면 부르지 않고 닫힌다', () => {
    const fetchMock = mockClose();
    renderWithClient(<CloseStudyButton detail={detail({})} />);

    fireEvent.click(screen.getByRole('button', { name: '운영 종료' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '취소' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['NOT_ENDED', 'OPEN', '종료일이 지나 종료된 뒤에 운영 종료할 수 있습니다.'],
    ['NOT_LATEST_COHORT', 'ENDED', '다음 기수가 있는 기수는 운영 종료할 수 없습니다.'],
  ] as const)('%s → 숨기지 않고 잠근 채 이유를 아래에 보인다', (reason, status, copy) => {
    const fetchMock = mockClose();
    renderWithClient(
      <CloseStudyButton detail={detail({ status, canClose: false, closeBlockedReason: reason })} />,
    );

    const button = screen.getByRole('button', { name: '운영 종료' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription(copy);
    fireEvent.click(button);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('이미 운영 종료 → 버튼을 그리지 않는다 (상태 배지가 「운영 종료」를 보인다)', () => {
    renderWithClient(
      <CloseStudyButton detail={detail({ status: 'CLOSED', canClose: false, closeBlockedReason: 'ALREADY_CLOSED' })} />,
    );

    expect(screen.queryByRole('button', { name: '운영 종료' })).not.toBeInTheDocument();
  });

  it('서버가 거절하면(그사이 다음 기수가 생김) 창을 열어 둔 채 서버 문구를 보인다', async () => {
    mockClose(409, { errorCode: 'STUDY_NOT_LATEST_COHORT', errorMessage: '가장 최신 기수만 운영 종료할 수 있습니다.' });
    renderWithClient(<CloseStudyButton detail={detail({})} />);

    fireEvent.click(screen.getByRole('button', { name: '운영 종료' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '운영 종료' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('가장 최신 기수만 운영 종료할 수 있습니다.');
    expect(routerRefresh).not.toHaveBeenCalled();
  });
});
