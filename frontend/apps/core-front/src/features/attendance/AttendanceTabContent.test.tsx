import type { Study } from '@studyclub/types';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AttendanceTabContent } from './AttendanceTabContent';
import type { ApiAttendance } from './types';
import type { ApiMeetingList } from '@/features/schedule/types';

const repo = vi.hoisted(() => ({ saveStudyAttendance: vi.fn() }));
vi.mock('./repository', async (original) => ({
  ...(await original<typeof import('./repository')>()),
  saveStudyAttendance: repo.saveStudyAttendance,
}));
// 로그인한 사람의 닉네임 — 기본은 없음. 내 줄을 이름으로 잘못 찾는지 볼 때만 넣는다
const session = vi.hoisted(() => ({ nickname: null as string | null }));
vi.mock('@/features/auth/auth', async (original) => ({
  ...(await original<typeof import('@/features/auth/auth')>()),
  getUser: () => (session.nickname ? { nickname: session.nickname } : null),
}));

const attendance: ApiAttendance = {
  study: { id: 7, title: '끝난 스터디', participantCount: 2, totalMeetings: 1, avgAttendanceRate: null },
  meetings: [{ id: 501, scheduledAt: '2026-10-08T11:00:00Z' }],
  participants: [
    {
      participantId: 11,
      displayName: '네비',
      participantRole: 'LEADER',
      captain: false,
      participantStatus: 'COMPLETED',
      leftAt: null,
      attendances: [{ meetingId: 501, status: 'PRESENT' }],
      attendanceRate: 1,
    },
    {
      participantId: 12,
      displayName: '크루',
      participantRole: 'MEMBER',
      captain: false,
      participantStatus: 'COMPLETED',
      leftAt: null,
      attendances: [{ meetingId: 501, status: 'ABSENT' }],
      attendanceRate: 0,
    },
  ],
};

describe('AttendanceTabContent', () => {
  beforeEach(() => {
    // 표 가로 스크롤 그림자를 재는 데 쓴다 — jsdom 에는 없다
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
  });

  it('끝난 스터디의 완료 크루도 골라서 일괄 변경할 수 있지만, 참여 중단은 잠근다', async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AttendanceTabContent
          study={{ id: '7' } as Study}
          groupId={31}
          attendanceData={attendance}
          refetchAttendance={async () => undefined}
          scheduleHref='/ko/my/joined/7/schedule'
          canEdit
        />
      </QueryClientProvider>,
    );

    await user.click(screen.getByRole('checkbox', { name: '크루 선택' }));

    expect(screen.getByRole('combobox', { name: '바꿀 출석 상태' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '참여 중단' })).toBeDisabled();
    expect(screen.getByText('끝난 스터디에서는 참여 중단할 수 없습니다.')).toBeInTheDocument();
  });

  it('킥오프 칸은 출석 API 의 type 으로 판정한다 — 회차 목록과 시각을 맞추지 않아도', () => {
    const withKickoff: ApiAttendance = {
      ...attendance,
      meetings: [
        { id: 500, scheduledAt: '2026-10-01T11:00:00Z', type: 'KICKOFF' },
        { id: 501, scheduledAt: '2026-10-08T11:00:00Z', type: 'REGULAR' },
      ],
    };
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AttendanceTabContent
          study={{ id: '7' } as Study}
          groupId={31}
          attendanceData={withKickoff}
          refetchAttendance={async () => undefined}
          scheduleHref='/ko/my/joined/7/schedule'
          canEdit
        />
      </QueryClientProvider>,
    );

    expect(screen.getAllByText('킥오프').length).toBeGreaterThan(0);
  });
});

// 오늘은 2026-12-17(목) 12:00 KST. 4회는 오늘 20:00 KST 라 아직 시작 전이다
const NOW = new Date('2026-12-17T03:00:00Z');

const board: ApiAttendance = {
  study: { id: 7, title: '진행 중 스터디', participantCount: 5, totalMeetings: 4, avgAttendanceRate: null },
  meetings: [
    { id: 501, scheduledAt: '2026-11-26T11:00:00Z', type: 'REGULAR' },
    { id: 502, scheduledAt: '2026-12-03T11:00:00Z', type: 'REGULAR' },
    { id: 503, scheduledAt: '2026-12-10T11:00:00Z', type: 'REGULAR' },
    { id: 504, scheduledAt: '2026-12-17T11:00:00Z', type: 'REGULAR' },
  ],
  participants: [
    { participantId: 10, displayName: '캡틴', captain: true, participantRole: 'MEMBER' },
    { participantId: 11, displayName: '네비', captain: false, participantRole: 'LEADER' },
    {
      participantId: 12,
      displayName: '지안',
      discordNickname: '지안/데이터',
      captain: false,
      participantRole: 'MEMBER',
    },
    { participantId: 13, displayName: '지안', discordNickname: '지안/SWE', captain: false, participantRole: 'MEMBER' },
    { participantId: 14, displayName: '건우', discordNickname: '건우/PM', captain: false, participantRole: 'MEMBER' },
  ].map((p) => ({
    ...p,
    participantStatus: 'ACTIVE',
    leftAt: null,
    attendances: [{ meetingId: 501, status: 'PRESENT' }],
    attendanceRate: 1,
  })),
};

const schedule: ApiMeetingList = {
  study: { id: 7, title: '진행 중 스터디', discordChannelUrl: null, driveUrl: null },
  studyGroup: {
    id: 31,
    name: '기본반',
    timezone: 'Asia/Seoul',
    startTime: '20:00',
    navigatorName: '네비',
    rules: null,
  },
  me: { participantId: 11, canEdit: true },
  participants: [],
  meetings: board.meetings.map((m, i) => ({
    id: m.id,
    type: 'REGULAR',
    number: i + 1,
    scheduledAt: m.scheduledAt,
    title: null,
    presenter1: i === 0 ? { participantId: 14, name: '건우', active: true } : null,
    presenter2: null,
    started: i < 3,
  })),
};

function renderBoard(props: Partial<Parameters<typeof AttendanceTabContent>[0]> = {}) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <AttendanceTabContent
        study={{ id: '7' } as Study}
        groupId={31}
        meetingData={schedule}
        attendanceData={board}
        refetchAttendance={async () => undefined}
        scheduleHref='/ko/my/joined/7/schedule'
        canEdit
        {...props}
      />
    </QueryClientProvider>,
  );
}

describe('AttendanceTabContent — 고치는 화면', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    repo.saveStudyAttendance.mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('일괄 변경의 기본 회차는 시작 시각이 지난 가장 최근 회차다 — 오늘이어도 시작 전 회차는 고르지 않는다', () => {
    renderBoard();

    expect(screen.getByRole('combobox', { name: '바꿀 회차' })).toHaveValue('503');
  });

  it('출석만 저장하다 실패하면 작업 바에 오류를 보이고 고친 칸을 남긴다', async () => {
    repo.saveStudyAttendance.mockRejectedValue(new Error('500'));
    const user = userEvent.setup();
    renderBoard();

    await user.click(screen.getByRole('button', { name: '건우 2회 미체크' }));
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('저장하지 못했습니다. 다시 시도해 주세요.');
    expect(screen.getAllByRole('button', { name: /저장되지 않음$/ })).toHaveLength(1);
    expect(screen.getByRole('button', { name: '건우 2회 출석 · 저장되지 않음' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '저장' })).toBeEnabled();
  });

  it('참여 중단이 섞인 저장이 실패하면 확인 창을 열어 둔 채 창 안에 오류를 보인다', async () => {
    repo.saveStudyAttendance.mockRejectedValue(new Error('500'));
    const user = userEvent.setup();
    renderBoard();

    await user.click(screen.getByRole('checkbox', { name: '건우 선택' }));
    await user.click(screen.getByRole('button', { name: '참여 중단' }));
    await user.click(screen.getByRole('button', { name: '저장' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '저장' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('저장하지 못했습니다. 다시 시도해 주세요.');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('참여 중단을 막는 문구는 고른 사람의 역할을 말한다', async () => {
    const user = userEvent.setup();
    renderBoard();

    await user.click(screen.getByRole('checkbox', { name: '캡틴 선택' }));
    expect(screen.getByText('캡틴은 참여 중단할 수 없습니다.')).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: '네비 선택' }));
    expect(screen.getByText('캡틴 · 네비게이터는 참여 중단할 수 없습니다.')).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: '캡틴 선택' }));
    expect(screen.getByText('네비게이터는 참여 중단할 수 없습니다.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '참여 중단' })).toBeDisabled();
  });

  it('캡틴이 네비게이터를 고르면 잠김 문구에 다음 할 일을 붙인다 — 백오피스에서 크루로 바꾼 뒤 참여 중단한다', async () => {
    const user = userEvent.setup();
    renderBoard({ captain: true, meetingData: { ...schedule, me: { participantId: 10, canEdit: true } } });

    await user.click(screen.getByRole('checkbox', { name: '네비 선택' }));
    expect(
      screen.getByText(
        '네비게이터는 참여 중단할 수 없습니다. 백오피스 신청자 탭에서 역할을 크루로 바꾼 뒤 참여 중단해 주세요.',
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: '캡틴 선택' }));
    expect(
      screen.getByText(
        '캡틴 · 네비게이터는 참여 중단할 수 없습니다. 네비게이터는 백오피스 신청자 탭에서 역할을 크루로 바꾼 뒤 참여 중단해 주세요.',
      ),
    ).toBeInTheDocument();

    // 캡틴 줄은 어디서도 중단하지 않는다 — 다음 할 일이 없다
    await user.click(screen.getByRole('checkbox', { name: '네비 선택' }));
    expect(screen.getByText('캡틴은 참여 중단할 수 없습니다.')).toBeInTheDocument();
  });

  it('닉네임이 겹치면 고르는 칸과 확인 창이 디스코드 닉네임으로 가른다', async () => {
    const user = userEvent.setup();
    renderBoard();

    expect(screen.getByRole('checkbox', { name: '건우 선택' })).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: '지안 (지안/SWE) 선택' }));
    await user.click(screen.getByRole('button', { name: '참여 중단' }));
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(
      await screen.findByRole('dialog', { name: '지안 (지안/SWE) 님의 참여를 중단하고 저장할까요?' }),
    ).toBeInTheDocument();
  });

  it('「선택 해제」는 고른 사람에게 하는 일 쪽에 있고, 머리 칸은 「전체 선택」이다', async () => {
    const user = userEvent.setup();
    renderBoard();

    await user.click(screen.getByRole('checkbox', { name: '전체 선택' }));
    const withdraw = screen.getByRole('button', { name: '참여 중단' });
    expect(withdraw.parentElement).toContainElement(screen.getByRole('button', { name: '선택 해제' }));
    expect(withdraw.parentElement).not.toContainElement(screen.getByRole('button', { name: '저장' }));
  });

  it('칸은 누구의 몇 회인지와 상태 · 발표 · 저장 여부를 이름으로 읽힌다', async () => {
    const user = userEvent.setup();
    renderBoard();

    // 건우는 1회 발표자 · 출석. 겹치는 닉네임은 디스코드 닉네임으로 가른다
    expect(screen.getByRole('button', { name: '건우 1회 출석 · 발표' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '지안 (지안/SWE) 2회 미체크' }));
    expect(screen.getByRole('button', { name: '지안 (지안/SWE) 2회 출석 · 저장되지 않음' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '지안 (지안/데이터) 2회 미체크' })).toBeInTheDocument();
  });

  it('처음 그릴 때 기본 회차가 보이게 회차 열을 밀어 둔다', () => {
    // 회차 칸 60px · 회차 열 보이는 폭 120px(휴대폰처럼 칸 두 개) — jsdom 은 배치를 하지 않아 잰 값을 넣는다
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(120);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const i = board.meetings.findIndex((m) => String(m.id) === this.dataset.meetingId);
      return { left: Math.max(0, i * 60), right: i < 0 ? 0 : i * 60 + 60 } as DOMRect;
    });
    renderBoard();

    // 기본 회차 503(세 번째 칸)의 오른쪽 끝 180px 이 보이는 폭 120px 안에 들어오게 — 머리 줄과 본문 줄이 함께 민다
    const strip = document.querySelector('[data-meeting-id="503"]')!.parentElement!.parentElement!;
    expect(strip.scrollLeft).toBe(60);
  });

  it('처음 밀어 둔 자리를 아래 가로 스크롤바도 따른다 — 막대가 나타나기 전에 민 값은 브라우저가 버린다', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(120);
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(240);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const i = board.meetings.findIndex((m) => String(m.id) === this.dataset.meetingId);
      return { left: Math.max(0, i * 60), right: i < 0 ? 0 : i * 60 + 60 } as DOMRect;
    });
    // 브라우저처럼 — 숨긴(display: none) 상자는 스크롤 자리가 없어 scrollLeft 를 넣어도 0 이다
    const scrolled = new WeakMap<Element, number>();
    Object.defineProperty(HTMLElement.prototype, 'scrollLeft', {
      configurable: true,
      get(this: HTMLElement) {
        return scrolled.get(this) ?? 0;
      },
      set(this: HTMLElement, v: number) {
        if (!this.closest('.hidden')) scrolled.set(this, v);
      },
    });
    try {
      renderBoard();

      const proxy = document.querySelector('div[style*="height: 1px"]')!.parentElement!;
      expect(proxy.closest('.hidden')).toBeNull();
      expect(proxy.scrollLeft).toBe(60);
    } finally {
      delete (HTMLElement.prototype as { scrollLeft?: number }).scrollLeft;
    }
  });

  it('회차가 없으면 한 줄 안내와 일정 탭으로 가는 링크만 보인다', () => {
    renderBoard({ attendanceData: { ...board, meetings: [] } });

    const card = screen.getByText('아직 회차가 없습니다.').parentElement!;
    expect(card.querySelectorAll('p')).toHaveLength(1);
    expect(screen.getByRole('link', { name: '일정으로 가기' })).toHaveAttribute('href', '/ko/my/joined/7/schedule');
  });

  it('앞선 저장 실패 문구는 칸을 고치거나 새로 저장을 누르면 걷힌다 — 새로 연 확인 창에 미리 뜨지 않는다', async () => {
    repo.saveStudyAttendance.mockRejectedValue(new Error('500'));
    const user = userEvent.setup();
    renderBoard();

    await user.click(screen.getByRole('button', { name: '건우 2회 미체크' }));
    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();

    // 칸을 또 고치면 지난 실패는 지금 값의 이야기가 아니다
    await user.click(screen.getByRole('button', { name: '건우 3회 미체크' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();

    // 이번에는 중단 예정을 섞어 저장 — 창 안의 저장을 누르기 전에는 실패 문구가 없다
    await user.click(screen.getByRole('checkbox', { name: '지안 (지안/SWE) 선택' }));
    await user.click(screen.getByRole('button', { name: '참여 중단' }));
    await user.click(screen.getByRole('button', { name: '저장' }));
    const dialog = await screen.findByRole('dialog');
    expect(repo.saveStudyAttendance).toHaveBeenCalledTimes(2);
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('내 줄은 참여자 ID 로만 찾는다 — 내 닉네임과 같은 크루를 「나」로 보지 않는다', async () => {
    session.nickname = '건우';
    try {
      const user = userEvent.setup();
      renderBoard();

      await user.click(screen.getByRole('checkbox', { name: '건우 선택' }));
      expect(screen.getByRole('button', { name: '참여 중단' })).toBeEnabled();
      expect(screen.queryByText(/참여 중단할 수 없습니다/)).not.toBeInTheDocument();
    } finally {
      session.nickname = null;
    }
  });

  it('중단 예정 줄은 전체 선택에 들지 않는다 — 칸은 하나씩 고칠 수 있다', async () => {
    const user = userEvent.setup();
    renderBoard();

    await user.click(screen.getByRole('checkbox', { name: '건우 선택' }));
    await user.click(screen.getByRole('button', { name: '참여 중단' }));
    await user.click(screen.getByRole('checkbox', { name: '전체 선택' }));

    // 다섯 명 중 중단 예정 건우를 뺀 네 명
    expect(screen.getByText(/명 선택/)).toHaveTextContent('4명 선택');
    expect(screen.getByRole('checkbox', { name: '전체 선택' })).toBeChecked();
    expect(screen.queryByRole('checkbox', { name: '건우 선택' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '건우 2회 미체크' }));
    expect(screen.getByRole('button', { name: '건우 2회 출석 · 저장되지 않음' })).toBeInTheDocument();
  });

  it('저장한 뒤에는 다시 받은 값을 저장된 값으로 본다 — 그 사이 다른 경로로 바뀐 칸을 「저장되지 않음」으로 보이지 않는다', async () => {
    repo.saveStudyAttendance.mockResolvedValue(undefined);
    // 다시 받은 출석부: 건우 2회는 방금 저장한 출석, 지안(지안/데이터) 3회는 그 사이 디스코드 출석으로 찍혔다
    const fresh: ApiAttendance = {
      ...board,
      participants: board.participants.map((p) =>
        p.participantId === 14
          ? { ...p, attendances: [...p.attendances, { meetingId: 502, status: 'PRESENT' }] }
          : p.participantId === 12
            ? { ...p, attendances: [...p.attendances, { meetingId: 503, status: 'PRESENT' }] }
            : p,
      ),
    };
    const user = userEvent.setup();
    let rerenderBoard: (data: ApiAttendance) => void = () => {};
    const refetchAttendance = async () => {
      // 쿼리가 새 값을 받으면 부모가 먼저 다시 그린다
      await act(async () => rerenderBoard(fresh));
      return { data: fresh, isError: false };
    };
    const client = new QueryClient();
    const ui = (data: ApiAttendance) => (
      <QueryClientProvider client={client}>
        <AttendanceTabContent
          study={{ id: '7' } as Study}
          groupId={31}
          meetingData={schedule}
          attendanceData={data}
          refetchAttendance={refetchAttendance}
          scheduleHref='/ko/my/joined/7/schedule'
          canEdit
        />
      </QueryClientProvider>
    );
    const { rerender } = render(ui(board));
    rerenderBoard = (data) => rerender(ui(data));

    await user.click(screen.getByRole('button', { name: '건우 2회 미체크' }));
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(await screen.findByRole('button', { name: '지안 (지안/데이터) 3회 출석' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '건우 2회 출석' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /저장되지 않음$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '변경 취소' })).not.toBeInTheDocument();
  });

  it('저장은 됐는데 다시 받기가 실패하면 보낸 칸을 저장된 값으로 본다', async () => {
    repo.saveStudyAttendance.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderBoard({ refetchAttendance: async () => ({ data: board, isError: true }) });

    await user.click(screen.getByRole('button', { name: '건우 2회 미체크' }));
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(await screen.findByRole('button', { name: '건우 2회 출석' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /저장되지 않음$/ })).not.toBeInTheDocument();
  });

  it('일괄 변경의 기본 회차는 첫 사람을 고를 때 다시 정한다 — 고르는 도중에 회차가 시작해도 바뀌지 않는다', async () => {
    const user = userEvent.setup();
    renderBoard();
    const meeting = screen.getByRole('combobox', { name: '바꿀 회차' });

    await user.click(screen.getByRole('checkbox', { name: '건우 선택' }));
    expect(meeting).toHaveValue('503');

    // 고르는 도중 4회(오늘 20:00 KST)가 시작했다 — 둘째 사람을 골라도 고르던 회차 그대로
    vi.setSystemTime(new Date('2026-12-17T12:00:00Z'));
    await user.click(screen.getByRole('checkbox', { name: '지안 (지안/SWE) 선택' }));
    expect(meeting).toHaveValue('503');

    // 다 풀고 새로 고르기 시작하면 지금 시각으로 — 오래 열어 둔 탭에서 지난 회차에 일괄로 쓰지 않게
    await user.click(screen.getByRole('button', { name: '선택 해제' }));
    await user.click(screen.getByRole('checkbox', { name: '건우 선택' }));
    expect(meeting).toHaveValue('504');
  });

  it('전체 선택으로 고르기 시작해도 기본 회차를 지금 시각으로 다시 정한다', async () => {
    const user = userEvent.setup();
    renderBoard();

    vi.setSystemTime(new Date('2026-12-17T12:00:00Z'));
    await user.click(screen.getByRole('checkbox', { name: '전체 선택' }));

    expect(screen.getByRole('combobox', { name: '바꿀 회차' })).toHaveValue('504');
  });

  it('회차 응답에 내 참여자 ID 가 없으면(참여하지 않은 캡틴) 닉네임이 같은 크루를 「나」로 보지 않는다', async () => {
    session.nickname = '건우';
    try {
      const user = userEvent.setup();
      renderBoard({ meetingData: { ...schedule, me: { participantId: null, canEdit: true } } });

      await user.click(screen.getByRole('checkbox', { name: '건우 선택' }));
      expect(screen.getByRole('button', { name: '참여 중단' })).toBeEnabled();
      expect(screen.queryByText(/참여 중단할 수 없습니다/)).not.toBeInTheDocument();
    } finally {
      session.nickname = null;
    }
  });

  it('앞선 저장 실패 문구는 일괄 변경으로 칸을 바꿔도 걷힌다', async () => {
    repo.saveStudyAttendance.mockRejectedValue(new Error('500'));
    const user = userEvent.setup();
    renderBoard();

    await user.click(screen.getByRole('button', { name: '건우 2회 미체크' }));
    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: '지안 (지안/SWE) 선택' }));
    await user.selectOptions(screen.getByRole('combobox', { name: '바꿀 출석 상태' }), '출석');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('AttendanceTabContent — 보기만 하는 화면 (크루)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('칸은 누를 수 없고 상태 이름으로 읽히며 가리키면 상태가 보인다', () => {
    renderBoard({ canEdit: false, meetingData: { ...schedule, me: { participantId: 14, canEdit: false } } });

    const presenting = screen.getByRole('img', { name: '건우 1회 출석 · 발표' });
    expect(presenting).toHaveAttribute('title', '출석 · 발표');
    expect(screen.getByRole('img', { name: '건우 2회 미체크' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /미체크|출석/ })).not.toBeInTheDocument();
  });

  it('회차가 없으면 만들 수 없으니 링크 없이 안내만 보인다', () => {
    renderBoard({ canEdit: false, attendanceData: { ...board, meetings: [] } });

    expect(screen.getByText('회차가 생기면 출석부가 보입니다.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '일정으로 가기' })).not.toBeInTheDocument();
  });
});
