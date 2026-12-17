import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import StudyManageAttendancePage from './page';

type QueryState = { data?: unknown; isPending: boolean; isError: boolean; refetch: () => Promise<unknown> };

const mocks = vi.hoisted(() => ({
  attendance: null as unknown as QueryState,
  meetings: null as unknown as QueryState,
}));

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('@/features/schedule/StudyManageShell', () => ({
  useManage: () => ({
    study: { id: '7', study_id: 7, kind: 'study' },
    group: { id: '31', name: '기본반', timeZone: 'Asia/Seoul', startAt: '20:00' },
    groupId: 31,
    locale: 'ko',
    canEdit: true,
    setDirty: vi.fn(),
  }),
}));
vi.mock('@/features/attendance/queries', () => ({ useStudyAttendance: () => mocks.attendance }));
vi.mock('@/features/schedule/queries', () => ({ useStudyMeetings: () => mocks.meetings }));

const settled = (data: unknown): QueryState => ({ data, isPending: false, isError: false, refetch: vi.fn() });

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <StudyManageAttendancePage />
    </QueryClientProvider>,
  );
}

describe('스터디 일정 › 출석 탭', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    mocks.meetings = settled(undefined);
  });
  afterEach(cleanup);

  it('출석부를 불러오는 동안 「아직 회차가 없습니다」 대신 불러오는 중을 보인다', () => {
    mocks.attendance = { data: undefined, isPending: true, isError: false, refetch: vi.fn() };
    renderPage();

    expect(screen.getByRole('status')).toHaveTextContent('불러오는 중…');
    expect(screen.queryByText('아직 회차가 없습니다.')).not.toBeInTheDocument();
  });

  it('출석부를 불러오지 못하면 실패를 알리고 다시 시도할 수 있다', async () => {
    const refetch = vi.fn(async () => undefined);
    mocks.attendance = { data: undefined, isPending: false, isError: true, refetch };
    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent('출석부를 불러오지 못했습니다.');
    expect(screen.queryByText('아직 회차가 없습니다.')).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: '다시 시도' }));
    expect(refetch).toHaveBeenCalled();
  });

  it('회차 목록(발표자 · 내 줄)을 못 읽어도 실패로 본다', () => {
    mocks.attendance = settled({ study: { id: 7 }, meetings: [], participants: [] });
    mocks.meetings = { data: undefined, isPending: false, isError: true, refetch: vi.fn() };
    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent('출석부를 불러오지 못했습니다.');
  });

  it('회차가 없으면 일정 탭으로 가는 링크를 둔다', () => {
    mocks.attendance = settled({
      study: { id: 7, title: '스터디', participantCount: 0, totalMeetings: 0, avgAttendanceRate: null },
      meetings: [],
      participants: [],
    });
    renderPage();

    expect(screen.getByText('아직 회차가 없습니다.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '일정으로 가기' })).toHaveAttribute('href', '/ko/my/joined/7/schedule');
  });
});
