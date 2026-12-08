import type { ReactElement } from 'react';

import { toast } from '@studyclub/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

// 토스트는 DOM 이 아니라 호출로 확인한다 (Toaster 를 마운트하지 않는다).
vi.mock('@studyclub/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@studyclub/ui')>();
  return { ...actual, toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }) };
});
vi.mock('@/lib/use-display-timezone', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/use-display-timezone')>()),
  useDisplayTimeZone: () => 'Asia/Seoul',
}));

import { GroupsSection } from '@/features/participants/GroupsSection';
import type { Participant, ParticipantsResponse } from '@/features/participants/types';

const NO_SCHEDULE = { daysOfWeek: [], startTime: null, timezone: 'Asia/Seoul' };

const crew = (id: number, days: string[], extra: Partial<Participant> = {}): Participant => ({
  participantId: id,
  accountId: id,
  nickname: `크루${id}`,
  discordNickname: null,
  email: `crew${id}@example.com`,
  timeZone: 'Asia/Seoul',
  availableDays: days,
  groupId: 1,
  participantRole: 'MEMBER',
  status: 'ACTIVE',
  captain: false,
  joinedAt: '2026-10-01T00:00:00Z',
  ...extra,
});

/** 기본반(시각 없음)에 월요일 크루 5명(101 은 네비게이터) · 토요일 크루 5명 */
const roster: ParticipantsResponse = {
  studyId: 20,
  participantCount: 10,
  recruitmentCapacity: 20,
  ownerCaptain: null,
  groups: [
    { groupId: 1, name: '기본반', isDefault: true, canDelete: false, ...NO_SCHEDULE },
    { groupId: 2, name: '빈반', isDefault: false, canDelete: true, ...NO_SCHEDULE },
  ],
  participants: [
    crew(101, ['mon'], { participantRole: 'LEADER' }),
    ...[102, 103, 104, 105].map((id) => crew(id, ['mon'])),
    ...[106, 107, 108, 109, 110].map((id) => crew(id, ['sat'])),
  ],
};

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const meetings = (count: number) => ({
  studyGroup: {
    id: 1,
    name: '기본반',
    timezone: 'Asia/Seoul',
    startTime: null,
    navigatorName: null,
    rules: null,
    daysOfWeek: null,
  },
  me: { participantId: null, canEdit: true },
  participants: [],
  meetings: Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    type: 'REGULAR',
    number: i + 1,
    scheduledAt: '2026-12-21T11:00:00Z',
    title: null,
    presenter1: null,
    presenter2: null,
    started: false,
  })),
});

type Call = { method: string; path: string; body: unknown };
type Override = (call: Call) => Response | Promise<Response> | undefined;

/** API 흉내 — 받은 쓰기 요청을 차례로 적는다. `override` 가 응답을 돌려주면 그것을 쓴다 */
function serve(
  data: ParticipantsResponse,
  { meetingCount = 0, override }: { meetingCount?: number; override?: Override } = {},
) {
  const writes: Call[] = [];
  let nextGroupId = 50;
  const fetch = vi.fn(async (url: string, init: RequestInit = {}) => {
    const path = new URL(url, 'http://localhost').pathname;
    const method = init.method ?? 'GET';
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    const call = { method, path, body };
    if (method !== 'GET') writes.push(call);
    const custom = await override?.(call);
    if (custom) return custom;
    if (method === 'GET' && path === '/api/admin/studies/20/participants') return reply(data);
    if (method === 'GET' && path === '/api/admin/studies/20/groups/1/meetings') return reply(meetings(meetingCount));
    // 스터디 상세(모집 지역)는 못 읽은 것으로 — 반 시간대는 크루 시간대로 고른다
    if (method === 'GET') return reply({ errorMessage: 'not found' }, 404);
    if (method === 'POST' && path === '/api/admin/studies/20/groups')
      return reply({ groupId: nextGroupId++, name: (body as { name: string }).name });
    const group = path.match(/^\/api\/admin\/studies\/20\/groups\/(\d+)$/);
    if (method === 'PATCH' && group)
      return reply({ groupId: Number(group[1]), name: 'x', daysOfWeek: null, startTime: null, timezone: null });
    if (method === 'PATCH' && path === '/api/admin/studies/20/participants') return reply({ participants: [] });
    return reply({ errorMessage: 'unexpected' }, 500);
  });
  vi.stubGlobal('fetch', fetch);
  return writes;
}

function mount(data = roster, dirty = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <GroupsSection studyId={20} data={data} disabled={dirty} dirty={dirty} />
    </QueryClientProvider>,
  );
}

async function open(data = roster, options?: Parameters<typeof serve>[1]) {
  const writes = serve(data, options);
  mount(data);
  await userEvent.click(screen.getByRole('button', { name: '반 편성안 만들기' }));
  const dialog = await screen.findByRole('dialog', { name: '반 편성안' });
  await within(dialog).findByText('편성 대상 10명');
  return { writes, dialog };
}

const toastSuccess = vi.mocked(toast.success);
afterEach(() => {
  toastSuccess.mockClear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('반 편성안 만들기 버튼', () => {
  it('저장하지 않은 변경이 있으면 잠그고 이유를 버튼 옆 글로 보인다', () => {
    serve(roster);
    mount(roster, true);
    const button = screen.getByRole('button', { name: '반 편성안 만들기' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('저장하지 않은 변경 있음');
  });

  it('지울 수 없는 반은 그 이유를 삭제 버튼 옆 글로 보인다', () => {
    serve(roster);
    mount(roster);
    expect(screen.getByRole('button', { name: '기본반 삭제' })).toHaveAccessibleDescription('기본반은 지울 수 없음');
    expect(screen.getByRole('button', { name: '빈반 삭제' })).toBeEnabled();
  });

  it('기본반에 참여 중인 크루가 없으면 잠근다', () => {
    const empty = {
      ...roster,
      participants: roster.participants.map((p) => ({ ...p, groupId: 2 })),
    };
    serve(empty);
    mount(empty);
    const button = screen.getByRole('button', { name: '반 편성안 만들기' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('기본반 크루 없음');
  });
});

describe('반 편성안 창', () => {
  it('기본반이 주 첫 반을 맡고 나머지는 새 반으로 나눈다', async () => {
    const { dialog } = await open();
    expect(within(dialog).getByText('기본반', { selector: 'span.type-label-lg' })).toBeInTheDocument();
    expect(within(dialog).getByLabelText('기본반 요일')).toHaveValue('0');
    expect(within(dialog).getByLabelText('새 반 1 제목')).toHaveValue('A반');
    expect(within(dialog).getByLabelText('새 반 1 요일')).toHaveValue('5');
    expect(within(dialog).getAllByText('5명')).toHaveLength(2);
  });

  it('새 반 제목이 비었거나 다른 반과 같으면 적용 전에 그 칸에서 알린다', async () => {
    const { dialog } = await open();
    const title = within(dialog).getByLabelText('새 반 1 제목');
    await userEvent.clear(title);
    await userEvent.click(within(dialog).getByRole('button', { name: '적용' }));
    expect(await within(dialog).findByText('반 제목을 입력해 주세요.')).toBeInTheDocument();
    await waitFor(() => expect(title).toHaveFocus());

    await userEvent.type(title, '빈반');
    expect(within(dialog).getByText('같은 이름의 반이 있습니다.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: '반 편성안 적용' })).not.toBeInTheDocument();
  });

  it('적용 확인에 반별 요약과 옮기지 않는 회차를 보이고 돌아가기에 포커스를 둔다', async () => {
    const { dialog } = await open(roster, { meetingCount: 3 });
    await userEvent.click(within(dialog).getByRole('button', { name: '적용' }));
    const confirm = await screen.findByRole('dialog', { name: '반 편성안 적용' });
    expect(
      within(confirm).getByText(/기본반 · 매주 월 20:00 KST · 남는 크루 5명 · 네비게이터 크루101/),
    ).toBeInTheDocument();
    expect(within(confirm).getByText(/A반 · 매주 토 10:00 KST · 5명/)).toBeInTheDocument();
    expect(within(confirm).getByText(/기본반에 이미 있는 회차 3개는 옮기지 않습니다/)).toBeInTheDocument();
    expect(within(confirm).getByRole('button', { name: '돌아가기' })).toHaveFocus();
  });

  it('반 만들기 → 반별 스터디 시간 저장(기본반 포함) → 일괄 배정 순서로 적용하고 일정 탭 링크를 띄운다', async () => {
    const { writes, dialog } = await open();
    await userEvent.selectOptions(within(dialog).getByLabelText('A반 네비게이터 1'), '106');
    await userEvent.click(within(dialog).getByRole('button', { name: '적용' }));
    await userEvent.click(
      within(await screen.findByRole('dialog', { name: '반 편성안 적용' })).getByRole('button', { name: '적용' }),
    );

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(writes).toEqual([
      { method: 'POST', path: '/api/admin/studies/20/groups', body: { name: 'A반' } },
      {
        method: 'PATCH',
        path: '/api/admin/studies/20/groups/50',
        body: { daysOfWeek: ['sat'], startTime: '10:00', timezone: 'Asia/Seoul', moveUpcomingMeetings: false },
      },
      {
        method: 'PATCH',
        path: '/api/admin/studies/20/groups/1',
        body: { daysOfWeek: ['mon'], startTime: '20:00', timezone: 'Asia/Seoul', moveUpcomingMeetings: false },
      },
      {
        method: 'PATCH',
        path: '/api/admin/studies/20/participants',
        body: {
          changes: [
            { participantId: 106, groupId: 50, participantRole: 'LEADER' },
            ...[107, 108, 109, 110].map((participantId) => ({ participantId, groupId: 50 })),
          ],
        },
      },
    ]);

    expect(toastSuccess).toHaveBeenCalledWith(expect.any(Function), { duration: 10_000 });
    const content = toastSuccess.mock.calls[0]![0] as unknown as (t: { id: string }) => ReactElement;
    render(content({ id: 't1' }));
    expect(screen.getByText('반 편성안을 적용했습니다. 회차는 만들지 않았습니다.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '일정 탭으로' })).toHaveAttribute('href', '/studies/20?tab=schedule');
  });

  it('중간에 멈추면 만든 반을 다시 만들지 않고 남은 단계부터 이어 간다', async () => {
    let failTime = true;
    const { writes, dialog } = await open(roster, {
      override: ({ method, path }) =>
        method === 'PATCH' && path === '/api/admin/studies/20/groups/50' && failTime
          ? ((failTime = false), reply({ errorMessage: 'boom' }, 500))
          : undefined,
    });
    await userEvent.click(within(dialog).getByRole('button', { name: '적용' }));
    const confirm = await screen.findByRole('dialog', { name: '반 편성안 적용' });
    await userEvent.click(within(confirm).getByRole('button', { name: '적용' }));
    expect(await within(confirm).findByRole('alert')).toHaveTextContent(
      '적용하지 못했습니다. 만든 반은 반 목록에 남아 있습니다. 다시 적용하면 남은 단계부터 이어서 진행합니다.',
    );

    await userEvent.click(within(confirm).getByRole('button', { name: '적용' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(writes.filter((w) => w.method === 'POST')).toHaveLength(1);
    expect(writes.map((w) => `${w.method} ${w.path}`)).toEqual([
      'POST /api/admin/studies/20/groups',
      'PATCH /api/admin/studies/20/groups/50',
      'PATCH /api/admin/studies/20/groups/50',
      'PATCH /api/admin/studies/20/groups/1',
      'PATCH /api/admin/studies/20/participants',
    ]);
  });

  it('서버가 같은 이름이라고 거절하면 편성안으로 돌아가 그 제목 칸에서 알린다', async () => {
    const { dialog } = await open(roster, {
      override: ({ method }) =>
        method === 'POST' ? reply({ errorCode: 'CONFLICT', errorMessage: '이미 있는 반 이름입니다.' }, 409) : undefined,
    });
    await userEvent.click(within(dialog).getByRole('button', { name: '적용' }));
    await userEvent.click(
      within(await screen.findByRole('dialog', { name: '반 편성안 적용' })).getByRole('button', { name: '적용' }),
    );
    const back = await screen.findByRole('dialog', { name: '반 편성안' });
    expect(await within(back).findByText('같은 이름의 반이 있습니다.')).toBeInTheDocument();
    await waitFor(() => expect(within(back).getByLabelText('새 반 1 제목')).toHaveFocus());
  });

  it.each(['PARTICIPANT_NOT_ACTIVE', 'NAVIGATOR_LIMIT_EXCEEDED'])(
    '배정이 %s 로 거절되면 편성안을 다시 만들라고 알린다',
    async (code) => {
      const { dialog } = await open(roster, {
        override: ({ method, path }) =>
          method === 'PATCH' && path.endsWith('/participants')
            ? reply({ errorCode: code, errorMessage: 'rejected' }, 409)
            : undefined,
      });
      await userEvent.click(within(dialog).getByRole('button', { name: '적용' }));
      const confirm = await screen.findByRole('dialog', { name: '반 편성안 적용' });
      await userEvent.click(within(confirm).getByRole('button', { name: '적용' }));
      expect(await within(confirm).findByRole('alert')).toHaveTextContent(
        '명단이 바뀌었습니다. 편성안을 다시 만들어 주세요.',
      );
    },
  );

  it('적용하는 동안 닫기 · 돌아가기를 잠그고 포커스를 창 안에 둔다', async () => {
    let release: () => void = () => {};
    const { dialog } = await open(roster, {
      override: ({ method }) =>
        method === 'POST'
          ? new Promise<Response>((resolve) => (release = () => resolve(reply({ groupId: 50, name: 'A반' }))))
          : undefined,
    });
    await userEvent.click(within(dialog).getByRole('button', { name: '적용' }));
    const confirm = await screen.findByRole('dialog', { name: '반 편성안 적용' });
    await userEvent.click(within(confirm).getByRole('button', { name: '적용' }));
    expect(within(confirm).getByRole('button', { name: '돌아가기' })).toBeDisabled();
    expect(within(confirm).getByRole('button', { name: '닫기' })).toBeDisabled();
    // 누른 「적용」이 잠기면 포커스는 창 제목으로 — 잠긴 버튼에 남지 않는다
    await waitFor(() => expect(within(confirm).getByRole('heading', { name: '반 편성안 적용' })).toHaveFocus());
    await userEvent.tab();
    expect(confirm.contains(document.activeElement)).toBe(true);
    await userEvent.tab({ shift: true });
    expect(confirm.contains(document.activeElement)).toBe(true);
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: '반 편성안 적용' })).toBeInTheDocument();
    release();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('배정 안 함으로 기본반에 남는 네비게이터도 기본반 네비게이터로 센다 — 2명이면 더 고르지 못한다', async () => {
    // 111 은 요일이 없어 미배정(기본반에 남음) — 101 과 함께 기본반 네비게이터 2명
    const withIdle = {
      ...roster,
      participants: [...roster.participants, crew(111, [], { participantRole: 'LEADER' })],
    };
    serve(withIdle);
    mount(withIdle);
    await userEvent.click(screen.getByRole('button', { name: '반 편성안 만들기' }));
    const dialog = await screen.findByRole('dialog', { name: '반 편성안' });
    await within(dialog).findByText('편성 대상 11명');
    expect(within(dialog).getByLabelText('기본반 네비게이터')).toBeDisabled();
    expect(within(dialog).getByText('크루111 (네비게이터)', { selector: 'span.type-body-sm' })).toBeInTheDocument();
  });

  it('기본반 회차 수를 못 읽어도 편성안을 열고, 적용 확인은 수 없이 알린다', async () => {
    const { dialog } = await open(roster, {
      override: ({ path }) => (path.endsWith('/meetings') ? reply({ errorMessage: 'boom' }, 500) : undefined),
    });
    await userEvent.click(within(dialog).getByRole('button', { name: '적용' }));
    const confirm = await screen.findByRole('dialog', { name: '반 편성안 적용' });
    expect(within(confirm).getByText(/기본반에 이미 있는 회차는 옮기지 않습니다/)).toBeInTheDocument();
  });

  it('「?」 설명이 열린 채 Esc 를 누르면 설명만 닫고 편성안 창은 남는다', async () => {
    const { dialog } = await open();
    await userEvent.click(within(dialog).getByRole('button', { name: '편성 기준 설명' }));
    expect(await screen.findByText(/편성안은 크루 현지 새벽/)).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByText(/편성안은 크루 현지 새벽/)).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: '반 편성안' })).toBeInTheDocument();
  });
});
