import { rosterLabels, toDayBoard, toDayUpdates } from '@studyclub/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@testing-library/jest-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ClubAttendanceTab } from '@/features/attendance/ClubAttendanceTab';
import type { ApiAttendance } from '@/features/attendance/repository';
import type { ApiStudyDetail } from '@/features/studies/types';

// 오늘은 2026-12-03(KST). 클럽 기수 회차는 그 날 0시(KST) = 전날 15:00Z
const NOW = new Date('2026-12-03T03:00:00Z');
const meetingAt = (day: number) => new Date(Date.UTC(2026, 11, day - 1, 15)).toISOString();

const detail = {
  id: 130,
  programId: 9,
  programTitle: '얼리버드',
  title: '얼리버드',
  studyKind: 'CLUB',
  startAt: meetingAt(1),
} as ApiStudyDetail;

function roster(): ApiAttendance & {
  meetings: { id: number; scheduledAt: string; date?: string | null }[];
} {
  return {
    study: { id: 130, title: '얼리버드', participantCount: 3, totalMeetings: 31, avgAttendanceRate: 0.75 },
    // 날마다 회차 하나. 1일만 `date` 를 싣고 나머지는 scheduledAt 의 KST 날짜로 읽는다
    meetings: Array.from({ length: 31 }, (_, i) => ({
      id: 1000 + i + 1,
      scheduledAt: meetingAt(i + 1),
      ...(i === 0 && { date: '2026-12-01' }),
    })),
    participants: [
      {
        participantId: 1,
        displayName: '새벽세시',
        rosterAnswers: ['오전 5시'],
        participantRole: 'MEMBER',
        captain: false,
        participantStatus: 'ACTIVE',
        leftAt: null,
        attendanceRate: 0.75,
        attendances: [
          { meetingId: 1001, status: 'PRESENT' },
          { meetingId: 1002, status: 'LATE' },
          // 서버가 미리 만든 오지 않은 날의 결석 — 판에는 비어 보인다
          { meetingId: 1010, status: 'ABSENT' },
        ],
      },
      {
        participantId: 2,
        displayName: '모닝커피',
        rosterAnswers: ['오전 6시'],
        participantRole: 'MEMBER',
        captain: false,
        participantStatus: 'ACTIVE',
        leftAt: null,
        attendanceRate: null,
        attendances: [],
      },
      {
        participantId: 3,
        displayName: '꾸준함',
        rosterAnswers: [null],
        participantRole: 'MEMBER',
        captain: false,
        participantStatus: 'WITHDRAWN',
        leftAt: '2026-12-01T05:00:00Z',
        attendanceRate: 1,
        attendances: [{ meetingId: 1001, status: 'PRESENT' }],
      },
    ],
  };
}

let posts: unknown[];

function stubFetch() {
  posts = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
      if (init?.method === 'POST') {
        posts.push(JSON.parse(String(init.body)));
        return new Response(null, { status: 204 });
      }
      if (url.includes('/api/admin/studies?'))
        return json({
          items: [
            { studyId: 120, programId: 9, startAt: new Date(Date.UTC(2026, 9, 31, 15)).toISOString() },
            { studyId: 130, programId: 9, startAt: meetingAt(1) },
            // 이름이 같은 다른 클럽은 거른다
            { studyId: 777, programId: 4, startAt: meetingAt(1) },
          ],
          total: 3,
          offset: 0,
          limit: 100,
        });
      if (url.includes('/participants'))
        return json({
          studyId: 130,
          participantCount: 3,
          recruitmentCapacity: null,
          ownerCaptain: null,
          captainCandidates: [],
          groups: [{ groupId: 5, name: '기본반', isDefault: true, canDelete: false }],
          participants: [],
        });
      if (url.includes('/application-form'))
        return json({
          studyId: 130,
          title: '얼리버드 신청',
          description: null,
          questions: [
            { id: 'q1', label: '자기소개', type: 'TEXT', required: true },
            { id: 'q2', label: '목표 시간', type: 'TEXT', required: true, showInRoster: true },
          ],
        });
      if (url.includes('/attendances')) return json(roster());
      return new Response(null, { status: 404 });
    }),
  );
}

function mount(study: ApiStudyDetail = detail) {
  const onDirtyChange = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ClubAttendanceTab detail={study} onDirtyChange={onDirtyChange} />
    </QueryClientProvider>,
  );
  return { onDirtyChange };
}

async function rowOf(name: string) {
  const row = (await screen.findByTitle(name)).closest('tr');
  if (!row) throw new Error(`${name} 줄이 없다`);
  return row;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  stubFetch();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('응답 ↔ 날짜 판', () => {
  it('회차의 날(date, 없으면 KST 날짜)이 열이고 오지 않은 날의 결석은 비운다', () => {
    const { book, days, members } = toDayBoard(roster(), '2026-12-03');
    expect(book['1']).toEqual({ '2026-12-01': 'present', '2026-12-02': 'late' });
    expect(days.get('2026-12-31')).toBe(1031);
    expect(members.find((m) => m.id === '3')?.leftOn).toBe('2026-12-01');
    expect(members.find((m) => m.id === '1')?.extras).toEqual(['오전 5시']);
  });

  it('바뀐 칸만 그 날의 회차로 보내고 지운 칸은 null', () => {
    const { book, days } = toDayBoard(roster(), '2026-12-03');
    const next = { ...book, '1': { '2026-12-01': 'present' as const, '2026-12-03': 'absent' as const } };
    expect(toDayUpdates(book, next, days)).toEqual([
      { meetingId: 1002, participantId: 1, status: null },
      { meetingId: 1003, participantId: 1, status: 'ABSENT' },
    ]);
  });

  it('신청 답 열 이름은 「출석부 표시」 질문 제목, 폼을 못 읽었으면 「신청 답」, 답이 없으면 열이 없다', () => {
    const members = [{ extras: ['오전 5시', null] }, { extras: [null, '#인증'] }];
    const questions = [
      { label: '자기소개', showInRoster: false },
      { label: '목표 시간', showInRoster: true },
      { label: '인증 채널', showInRoster: true },
    ];
    expect(rosterLabels(members, questions)).toEqual(['목표 시간', '인증 채널']);
    expect(rosterLabels(members)).toEqual(['신청 답', '신청 답']);
    expect(rosterLabels([{ extras: [null] }, { extras: [] }], questions)).toEqual([]);
  });
});

describe('출석 탭(클럽 기수)', () => {
  it('기수의 달은 시작일이 아니라 cohortMonth 다 — 3월 21일에 시작한 4월 기수', async () => {
    mount({ ...detail, startAt: '2027-03-20T15:00:00Z', cohortMonth: '2027-04' });
    expect(await screen.findByText('2027년 4월')).toBeInTheDocument();
  });

  it('멤버 × 그 달 날짜 판 — 신청 답 · 출석률 · 날마다 출석 수, 참여 중단한 사람은 맨 아래', async () => {
    mount();
    const row = await rowOf('새벽세시');
    // 신청 답은 표 칸(휴대폰에서는 닉네임 아래)에 있다. 열 이름은 신청 폼의 「출석부 표시」 질문 제목
    expect(within(row).getByRole('cell', { name: '오전 5시' })).toBeInTheDocument();
    expect(await screen.findByRole('columnheader', { name: '목표 시간' })).toBeInTheDocument();
    expect(within(row).getByText('75%')).toBeInTheDocument();
    expect(within(row).getByText('출석 1.5일')).toBeInTheDocument();
    expect(screen.getByText('2026년 12월')).toBeInTheDocument();
    // 전체 수는 제목 옆 「전체 N」 하나 — 작업 바는 고른 수만 (회차 출석부와 같다, POL-0008)
    expect(screen.getByRole('region', { name: '표 작업' })).toHaveTextContent(/^0명 선택/);
    const names = [...document.querySelectorAll('tbody tr')].map((r) =>
      r.querySelector('[title]')?.getAttribute('title'),
    );
    expect(names.filter(Boolean)).toEqual(['새벽세시', '모닝커피', '꾸준함']);
    // 참여 중단 뒤 칸은 누를 수 없다(오늘 뒤 칸은 휴가만 — 아래)
    expect(within(await rowOf('꾸준함')).queryByRole('button', { name: /12\/2\(수\)/ })).toBeNull();
  });

  it('칸을 눌러 고치면 달 넘기기가 닫히고, 저장하면 그 날 회차로 보낸다', async () => {
    const user = userEvent.setup();
    const { onDirtyChange } = mount();
    const row = await rowOf('모닝커피');
    await user.click(within(row).getByRole('button', { name: '모닝커피 12/3(목) 기록 없음' }));
    expect(within(row).getByRole('button', { name: '모닝커피 12/3(목) 출석 · 저장되지 않음' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '이전 달' })).toBeDisabled();
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    await user.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(posts).toEqual([
        { studyGroupId: 5, updates: [{ meetingId: 1003, participantId: 2, status: 'PRESENT' }], withdrawals: [] },
      ]),
    );
  });

  it('오늘 뒤 칸은 휴가만 미리 넣는다 — 휴가 → 기록 없음', async () => {
    const user = userEvent.setup();
    mount();
    const row = await rowOf('새벽세시');
    await user.click(within(row).getByRole('button', { name: '새벽세시 12/5(토) 기록 없음' }));
    const vacation = within(row).getByRole('button', { name: '새벽세시 12/5(토) 휴가 · 저장되지 않음' });
    await user.click(vacation);
    expect(within(row).getByRole('button', { name: '새벽세시 12/5(토) 기록 없음' })).toBeInTheDocument();

    await user.click(within(row).getByRole('button', { name: '새벽세시 12/5(토) 기록 없음' }));
    await user.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(posts).toEqual([
        { studyGroupId: 5, updates: [{ meetingId: 1005, participantId: 1, status: 'EXCUSED' }], withdrawals: [] },
      ]),
    );
  });

  it('고른 사람을 확인 창을 거쳐 참여 중단한다', async () => {
    const user = userEvent.setup();
    mount();
    await rowOf('새벽세시');
    await user.click(screen.getByRole('checkbox', { name: '새벽세시 선택' }));
    await user.click(screen.getByRole('button', { name: '참여 중단' }));
    await user.click(await screen.findByRole('button', { name: '1명 참여 중단' }));
    await waitFor(() => expect(posts).toEqual([{ studyGroupId: 5, updates: [], withdrawals: [1] }]));
  });

  it('참여 중단하면 그 사람의 오늘 뒤 미리 넣은 휴가는 지운다 — 중단한 날 뒤 칸은 잠겨 못 지운다', async () => {
    const user = userEvent.setup();
    mount();
    const row = await rowOf('새벽세시');
    await user.click(within(row).getByRole('button', { name: '새벽세시 12/5(토) 기록 없음' }));
    await user.click(screen.getByRole('checkbox', { name: '새벽세시 선택' }));
    await user.click(screen.getByRole('button', { name: '참여 중단' }));
    await user.click(await screen.findByRole('button', { name: '1명 참여 중단' }));
    await waitFor(() => expect(posts).toEqual([{ studyGroupId: 5, updates: [], withdrawals: [1] }]));
  });

  it('참여 중단한 사람은 확인 창을 거쳐 취소한다', async () => {
    const user = userEvent.setup();
    mount();
    const row = await rowOf('꾸준함');
    await user.click(within(row).getByRole('button', { name: '참여 중단 취소' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '참여 중단 취소' }));
    await waitFor(() =>
      expect(posts).toEqual([{ studyGroupId: 5, updates: [], withdrawals: [], undoWithdrawals: [3] }]),
    );
  });

  it('같은 클럽의 지난 달로 넘기면 참여 중단을 닫는다', async () => {
    const user = userEvent.setup();
    mount();
    await rowOf('새벽세시');
    await user.click(await screen.findByRole('button', { name: '이전 달' }));
    expect(await screen.findByText('2026년 11월')).toBeInTheDocument();
    await rowOf('새벽세시');
    expect(screen.queryByRole('button', { name: '참여 중단' })).toBeNull();
    expect(screen.queryByRole('button', { name: '참여 중단 취소' })).toBeNull();
    expect(screen.getByRole('button', { name: '이전 달' })).toBeDisabled();
  });
});
