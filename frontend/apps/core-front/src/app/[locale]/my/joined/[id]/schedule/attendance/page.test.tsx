import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import StudyManageAttendancePage from './page';
import type { ApiAttendance } from '@/features/attendance/types';
import type { ApiMeetingList } from '@/features/schedule/types';
import { studyKeys } from '@/features/studies/keys';

// 쿼리 훅은 진짜를 쓰고 API 만 바꾼다 — 받아 둔 data 와 다시 받기 실패(isError)가 함께 있는 상태를 그대로 만든다
const api = vi.hoisted(() => ({ attendance: vi.fn(), meetings: vi.fn() }));
const manage = vi.hoisted(() => ({ groupId: 31, ownGroup: true, captain: false }));

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('group=999') }));
vi.mock('@/features/schedule/StudyManageShell', () => ({
  useManage: () => ({
    study: { id: '7', study_id: 7, kind: 'study' },
    group: { id: String(manage.groupId), name: '기본반', timeZone: 'Asia/Seoul', startAt: '20:00' },
    groupId: manage.groupId,
    locale: 'ko',
    canEdit: true,
    ownGroup: manage.ownGroup,
    captain: manage.captain,
    setDirty: vi.fn(),
  }),
}));
vi.mock('@/features/attendance/repository', async (original) => ({
  ...(await original<typeof import('@/features/attendance/repository')>()),
  getStudyAttendance: api.attendance,
}));
vi.mock('@/features/schedule/repository', async (original) => ({
  ...(await original<typeof import('@/features/schedule/repository')>()),
  getStudyMeetings: api.meetings,
}));

const board: ApiAttendance = {
  study: { id: 7, title: '스터디', participantCount: 1, totalMeetings: 1, avgAttendanceRate: null },
  meetings: [{ id: 501, scheduledAt: '2026-11-26T11:00:00Z', type: 'REGULAR' }],
  participants: [
    {
      participantId: 14,
      displayName: '건우',
      captain: false,
      participantRole: 'MEMBER',
      participantStatus: 'ACTIVE',
      leftAt: null,
      attendances: [],
      attendanceRate: null,
    },
  ],
};

const schedule: ApiMeetingList = {
  study: { id: 7, title: '스터디', discordChannelUrl: null, driveUrl: null },
  studyGroup: { id: 31, name: '기본반', timezone: 'Asia/Seoul', startTime: '20:00', navigatorName: null, rules: null },
  me: { participantId: 11, canEdit: true },
  participants: [],
  meetings: [
    {
      id: 501,
      type: 'REGULAR',
      number: 1,
      scheduledAt: '2026-11-26T11:00:00Z',
      title: null,
      presenter1: null,
      presenter2: null,
      started: true,
    },
  ],
};

const noMeetings: ApiAttendance = { ...board, meetings: [], participants: [] };

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
  render(
    <QueryClientProvider client={client}>
      <StudyManageAttendancePage />
    </QueryClientProvider>,
  );
  return client;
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
    manage.groupId = 31;
    manage.ownGroup = true;
    manage.captain = false;
    api.attendance.mockReset().mockResolvedValue(board);
    api.meetings.mockReset().mockResolvedValue(schedule);
  });
  afterEach(cleanup);

  it('출석부를 불러오는 동안 「아직 회차가 없습니다」 대신 불러오는 중을 보인다', () => {
    api.attendance.mockReturnValue(new Promise(() => {}));
    renderPage();

    expect(screen.getByRole('status')).toHaveTextContent('불러오는 중…');
    expect(screen.queryByText('아직 회차가 없습니다.')).not.toBeInTheDocument();
  });

  it('출석부를 불러오지 못하면 실패를 알리고 다시 시도할 수 있다', async () => {
    api.attendance.mockRejectedValueOnce(new Error('500'));
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('출석부를 불러오지 못했습니다.');
    expect(screen.queryByText('아직 회차가 없습니다.')).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByRole('button', { name: /^건우 1회 미체크/ })).toBeInTheDocument();
  });

  it('회차 목록(발표자 · 내 줄)을 못 읽어도 실패로 본다', async () => {
    api.meetings.mockRejectedValue(new Error('500'));
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('출석부를 불러오지 못했습니다.');
  });

  it('받아 둔 출석부가 있으면 다시 받기가 실패해도 격자와 고친 칸을 그대로 둔다', async () => {
    const client = renderPage();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /^건우 1회 미체크/ }));
    expect(screen.getByRole('button', { name: /^건우 1회 출석 · 저장되지 않음/ })).toBeInTheDocument();

    // 재연결 · 다른 화면의 invalidate 처럼 뒤에서 다시 받다가 실패한다
    api.meetings.mockRejectedValue(new Error('503'));
    api.attendance.mockRejectedValue(new Error('503'));
    await act(async () => {
      await client.refetchQueries({ queryKey: studyKeys.meetings(7, 31) });
      await client.refetchQueries({ queryKey: studyKeys.attendance(7, 31) });
    });
    await waitFor(() => expect(client.getQueryState(studyKeys.attendance(7, 31))?.status).toBe('error'));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^건우 1회 출석 · 저장되지 않음/ })).toBeInTheDocument();
  });

  it('회차가 없으면 일정 탭으로 가는 링크를 둔다 — 주소의 반 값이 아니라 지금 보는 반으로', async () => {
    api.attendance.mockResolvedValue(noMeetings);
    renderPage();

    expect(await screen.findByText('아직 회차가 없습니다.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '일정으로 가기' })).toHaveAttribute('href', '/ko/my/joined/7/schedule');
  });

  it('반 칩으로 다른 반을 보면 일정 링크도 그 반으로 간다', async () => {
    manage.groupId = 32;
    manage.ownGroup = false;
    api.attendance.mockResolvedValue(noMeetings);
    renderPage();

    expect(await screen.findByRole('link', { name: '일정으로 가기' })).toHaveAttribute(
      'href',
      '/ko/my/joined/7/schedule?group=32',
    );
  });

  it('캡틴이 보면 껍데기의 캡틴 여부를 격자에 넘긴다 — 네비게이터 잠김 문구에 다음 할 일이 붙는다', async () => {
    manage.captain = true;
    api.attendance.mockResolvedValue({
      ...board,
      participants: [{ ...board.participants[0]!, participantId: 12, displayName: '가온', participantRole: 'LEADER' }],
    });
    renderPage();

    await userEvent.setup().click(await screen.findByRole('checkbox', { name: '가온 선택' }));
    expect(screen.getByText(/백오피스 신청자 탭에서 역할을 크루로 바꾼 뒤 참여 중단해 주세요\.$/)).toBeInTheDocument();
  });
});
