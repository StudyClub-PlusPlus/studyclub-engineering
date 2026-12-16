import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@testing-library/jest-dom';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ClubAttendanceSection } from './ClubAttendanceSection';

const manage = vi.hoisted(() => ({ captain: false, setDirty: vi.fn() }));
vi.mock('@/features/schedule/StudyManageShell', () => ({
  useManage: () => ({
    study: {
      id: '130',
      study_id: 130,
      kind: 'club',
      title: { ko: '얼리버드', en: '얼리버드' },
      program: { id: '9', title: { ko: '얼리버드', en: '얼리버드' }, kind: 'club' },
      startAt: '2026-11-30T15:00:00Z',
    },
    captain: manage.captain,
    setDirty: manage.setDirty,
  }),
}));

// 오늘은 2026-12-03(KST). 클럽 회차는 그 날 0시(KST) = 전날 15:00Z
const NOW = new Date('2026-12-03T03:00:00Z');
const at = (month: number, day: number) => new Date(Date.UTC(2026, month - 1, day - 1, 15)).toISOString();

function roster(studyId: number, month: number) {
  const base = studyId * 100;
  return {
    study: { id: studyId, title: '얼리버드', participantCount: 2, totalMeetings: 31, avgAttendanceRate: 0.5 },
    meetings: Array.from({ length: 30 }, (_, i) => ({ id: base + i + 1, scheduledAt: at(month, i + 1) })),
    participants: [
      {
        participantId: 1,
        displayName: '새벽세시',
        rosterAnswers: ['오전 5시'],
        participantRole: 'MEMBER',
        captain: false,
        participantStatus: 'ACTIVE',
        leftAt: null,
        attendanceRate: 1,
        attendances: [{ meetingId: base + 1, status: 'PRESENT' }],
      },
      {
        participantId: 2,
        displayName: '모닝커피',
        rosterAnswers: ['오전 6시'],
        participantRole: 'MEMBER',
        captain: false,
        participantStatus: 'ACTIVE',
        leftAt: null,
        attendanceRate: 0,
        attendances: [{ meetingId: base + 1, status: 'ABSENT' }],
      },
    ],
  };
}

let calls: { url: string; init?: RequestInit }[];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  manage.captain = false;
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
      if (init?.method === 'POST') return new Response(null, { status: 204 });
      // 같은 클럽 기수 — 크루는 내 스터디 목록, 캡틴은 백오피스 목록에서 찾는다
      if (url.endsWith('/api/me/studies'))
        return json({
          items: [
            { studyId: 120, title: '얼리버드', studyKind: 'CLUB', startAt: at(11, 1) },
            { studyId: 130, title: '얼리버드', studyKind: 'CLUB', startAt: at(12, 1) },
            { studyId: 50, title: 'DDIA', studyKind: 'STUDY', startAt: at(11, 1) },
          ].map((s) => ({
            ...s,
            category: 'BACKEND',
            endAt: null,
            relation: 'ONGOING',
            participantRole: 'MEMBER',
            captain: false,
            discordChannelUrl: null,
            driveUrl: null,
            attendanceRate: null,
            meetings: [],
          })),
        });
      if (url.includes('/api/admin/studies?'))
        return json({
          items: [
            { studyId: 110, programId: 9, startAt: at(10, 1) },
            { studyId: 120, programId: 9, startAt: at(11, 1) },
            { studyId: 130, programId: 9, startAt: at(12, 1) },
          ],
        });
      const meetings = url.match(/\/api\/studies\/(\d+)\/meetings/);
      if (meetings)
        return json({
          study: { id: Number(meetings[1]), title: '얼리버드', discordChannelUrl: null, driveUrl: null },
          studyGroup: {
            id: Number(meetings[1]) + 5,
            name: '기본반',
            timezone: 'Asia/Seoul',
            startTime: null,
            navigatorName: null,
            rules: null,
          },
          me: { participantId: manage.captain ? null : 2, canEdit: manage.captain },
          participants: [],
          meetings: [],
          groups: [],
        });
      if (url.includes('/application-form'))
        return json({
          studyId: 130,
          title: '얼리버드 신청',
          description: null,
          schedule: null,
          recruitDeadline: null,
          category: 'LIFESTYLE',
          summary: '',
          detail: null,
          questions: [{ id: 'q1', label: '목표 시간', type: 'TEXT', required: true, showInRoster: true }],
        });
      const att = url.match(/\/studies\/(\d+)\/attendances/);
      if (att) return json(roster(Number(att[1]), Number(att[1]) === 130 ? 12 : 11));
      return new Response(null, { status: 404 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ClubAttendanceSection />
    </QueryClientProvider>,
  );
}

const names = () =>
  [...document.querySelectorAll('tbody tr')].map((r) => r.querySelector('[title]')?.getAttribute('title')).filter(Boolean);

describe('스터디 일정(클럽) › 출석 판', () => {
  it('크루는 멤버 전원을 보기만 하고 내 줄이 맨 위 「나」', async () => {
    mount();
    await screen.findByTitle('모닝커피');
    expect(names()).toEqual(['모닝커피', '새벽세시']);
    expect(screen.getByText('나')).toBeInTheDocument();
    // 신청 답 열 이름은 그 기수 신청 폼의 「출석부 표시」 질문 제목
    expect(await screen.findByRole('columnheader', { name: '목표 시간' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '저장' })).toBeNull();
    expect(screen.getByRole('img', { name: '모닝커피 12/1(화) 결석' })).toBeInTheDocument();
    expect(calls.some((c) => c.url.includes('/api/me/studies/130/attendances?studyGroupId=135'))).toBe(true);
    expect(calls.some((c) => c.url.includes('/api/admin/'))).toBe(false);
  });

  it('크루는 내가 참여한 달만 넘긴다 — 다른 클럽 · 스터디는 빼고', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByTitle('모닝커피');
    await user.click(screen.getByRole('button', { name: '이전 달' }));
    expect(await screen.findByText('2026년 11월')).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.url.includes('/api/me/studies/120/attendances'))).toBe(true));
    expect(screen.getByRole('button', { name: '이전 달' })).toBeDisabled();
  });

  it('캡틴은 같은 판을 고쳐 백오피스와 같은 API 로 저장한다', async () => {
    manage.captain = true;
    const user = userEvent.setup();
    mount();
    const row = (await screen.findByTitle('새벽세시')).closest('tr')!;
    await user.click(within(row).getByRole('button', { name: '새벽세시 12/2(수) 기록 없음' }));
    await user.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => {
      const post = calls.find((c) => c.init?.method === 'POST');
      expect(post?.url).toContain('/api/admin/studies/130/attendances');
      expect(JSON.parse(String(post?.init?.body))).toEqual({
        studyGroupId: 135,
        updates: [{ meetingId: 13002, participantId: 1, status: 'PRESENT' }],
        withdrawals: [],
      });
    });
  });

  it('캡틴은 이 클럽의 모든 달을 넘긴다', async () => {
    manage.captain = true;
    const user = userEvent.setup();
    mount();
    await screen.findByTitle('새벽세시');
    await user.click(screen.getByRole('button', { name: '이전 달' }));
    await user.click(await screen.findByRole('button', { name: '이전 달' }));
    expect(await screen.findByText('2026년 10월')).toBeInTheDocument();
  });
});
