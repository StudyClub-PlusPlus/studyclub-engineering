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
  captainCandidates: [],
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
    if (method === 'DELETE' && group) return new Response(null, { status: 204 });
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

  it('저장하지 않은 변경이 있으면 반 추가 · 수정 · 삭제도 잠그고 같은 이유를 설명으로 잇는다', () => {
    serve(roster);
    mount(roster, true);
    for (const name of ['반 추가', '빈반 수정', '빈반 삭제']) {
      const button = screen.getByRole('button', { name });
      expect(button).toBeDisabled();
      expect(button).toHaveAccessibleDescription('저장하지 않은 변경 있음');
    }
    expect(screen.getByRole('button', { name: '기본반 삭제' })).toHaveAccessibleDescription(
      '저장하지 않은 변경 있음 기본반은 지울 수 없음',
    );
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

  it('끝난 스터디라 기본반 크루가 모두 완료(COMPLETED)면 「기본반 크루 없음」이 아니라 「참여 중인 크루 없음」', () => {
    const ended = { ...roster, participants: roster.participants.map((p) => ({ ...p, status: 'COMPLETED' as const })) };
    serve(ended);
    mount(ended);
    const button = screen.getByRole('button', { name: '반 편성안 만들기' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('참여 중인 크루 없음');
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
    expect(await within(dialog).findByText('반 제목을 입력하세요.')).toBeInTheDocument();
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

  it('적용 확인 맨 위에 묻는 말과 회차를 만들지 않는다는 사실을 먼저 적는다', async () => {
    const { dialog } = await open();
    await userEvent.click(within(dialog).getByRole('button', { name: '적용' }));
    const confirm = await screen.findByRole('dialog', { name: '반 편성안 적용' });
    const question = within(confirm).getByText('이 편성안을 적용하시겠습니까? 회차는 만들지 않습니다.');
    // 반별 목록보다 앞에 온다
    expect(question.compareDocumentPosition(within(confirm).getByRole('list'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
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

  it('멈춘 뒤 돌아가 만든 새 반의 크루를 모두 빼고 다시 적용하면 그 반을 지운다', async () => {
    let failTime = true;
    const { writes, dialog } = await open(roster, {
      override: ({ method, path }) =>
        method === 'PATCH' && path === '/api/admin/studies/20/groups/50' && failTime
          ? ((failTime = false), reply({ errorMessage: 'boom' }, 500))
          : undefined,
    });
    await userEvent.click(within(dialog).getByRole('button', { name: '적용' }));
    let confirm = await screen.findByRole('dialog', { name: '반 편성안 적용' });
    await userEvent.click(within(confirm).getByRole('button', { name: '적용' }));
    await within(confirm).findByRole('alert');

    // 토요일 반(groups/50)은 만들었지만 시간 저장에서 멈췄다 — 그 반 크루를 모두 배정 안 함으로 뺀다
    await userEvent.click(within(confirm).getByRole('button', { name: '돌아가기' }));
    const back = await screen.findByRole('dialog', { name: '반 편성안' });
    for (const id of [106, 107, 108, 109, 110])
      await userEvent.selectOptions(within(back).getByLabelText(`크루${id} 바꿀 반`), '배정 안 함');
    await userEvent.click(within(back).getByRole('button', { name: '적용' }));
    confirm = await screen.findByRole('dialog', { name: '반 편성안 적용' });
    await userEvent.click(within(confirm).getByRole('button', { name: '적용' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    expect(writes.map((w) => `${w.method} ${w.path}`)).toEqual([
      'POST /api/admin/studies/20/groups',
      'PATCH /api/admin/studies/20/groups/50',
      'DELETE /api/admin/studies/20/groups/50',
      'PATCH /api/admin/studies/20/groups/1',
    ]);
  });

  it('지운 새 반에 크루를 다시 넣고 적용하면 새로 만들어 시간도 다시 저장한다', async () => {
    let defaultFails = 2;
    const { writes, dialog } = await open(roster, {
      override: ({ method, path }) =>
        method === 'PATCH' && path === '/api/admin/studies/20/groups/1' && defaultFails > 0
          ? (defaultFails--, reply({ errorMessage: 'boom' }, 500))
          : undefined,
    });
    const saturday = [106, 107, 108, 109, 110];
    const newKey = (within(dialog).getByLabelText('크루106 바꿀 반') as HTMLSelectElement).value;
    const applyFrom = async (edit: HTMLElement) => {
      await userEvent.click(within(edit).getByRole('button', { name: '적용' }));
      const confirm = await screen.findByRole('dialog', { name: '반 편성안 적용' });
      await userEvent.click(within(confirm).getByRole('button', { name: '적용' }));
      return confirm;
    };
    const moveAll = async (to: string) => {
      const edit = await screen.findByRole('dialog', { name: '반 편성안' });
      for (const id of saturday) await userEvent.selectOptions(within(edit).getByLabelText(`크루${id} 바꿀 반`), to);
      return edit;
    };

    // 1차 — 새 반(50)을 만들고 시간까지 저장한 뒤 기본반 시간에서 멈춘다
    let confirm = await applyFrom(dialog);
    await within(confirm).findByRole('alert');
    // 2차 — 새 반 크루를 모두 빼고 적용하면 50 을 지우고, 다시 기본반 시간에서 멈춘다
    await userEvent.click(within(confirm).getByRole('button', { name: '돌아가기' }));
    confirm = await applyFrom(await moveAll('배정 안 함'));
    await waitFor(() =>
      expect(writes.at(-1)).toMatchObject({ method: 'PATCH', path: '/api/admin/studies/20/groups/1' }),
    );
    // 3차 — 크루를 그 새 반으로 되돌리면 새로 만들고(51) 시간도 다시 저장한다
    await userEvent.click(within(confirm).getByRole('button', { name: '돌아가기' }));
    await applyFrom(await moveAll(newKey));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    expect(writes.map((w) => `${w.method} ${w.path}`)).toEqual([
      'POST /api/admin/studies/20/groups',
      'PATCH /api/admin/studies/20/groups/50',
      'PATCH /api/admin/studies/20/groups/1',
      'DELETE /api/admin/studies/20/groups/50',
      'PATCH /api/admin/studies/20/groups/1',
      'POST /api/admin/studies/20/groups',
      'PATCH /api/admin/studies/20/groups/51',
      'PATCH /api/admin/studies/20/groups/1',
      'PATCH /api/admin/studies/20/participants',
    ]);
  });

  it('지난번 삭제가 반영된 뒤 응답만 놓쳤으면(404) 지운 것으로 보고 이어 간다', async () => {
    let failTime = true;
    const { writes, dialog } = await open(roster, {
      override: ({ method, path }) => {
        if (method === 'DELETE') return reply({ errorMessage: '반을 찾을 수 없습니다.' }, 404);
        return method === 'PATCH' && path === '/api/admin/studies/20/groups/50' && failTime
          ? ((failTime = false), reply({ errorMessage: 'boom' }, 500))
          : undefined;
      },
    });
    await userEvent.click(within(dialog).getByRole('button', { name: '적용' }));
    let confirm = await screen.findByRole('dialog', { name: '반 편성안 적용' });
    await userEvent.click(within(confirm).getByRole('button', { name: '적용' }));
    await within(confirm).findByRole('alert');
    await userEvent.click(within(confirm).getByRole('button', { name: '돌아가기' }));
    const back = await screen.findByRole('dialog', { name: '반 편성안' });
    for (const id of [106, 107, 108, 109, 110])
      await userEvent.selectOptions(within(back).getByLabelText(`크루${id} 바꿀 반`), '배정 안 함');
    await userEvent.click(within(back).getByRole('button', { name: '적용' }));
    confirm = await screen.findByRole('dialog', { name: '반 편성안 적용' });
    await userEvent.click(within(confirm).getByRole('button', { name: '적용' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(writes.at(-1)).toMatchObject({ method: 'PATCH', path: '/api/admin/studies/20/groups/1' });
  });

  it('반을 하나도 만들지 못하고 멈추면 「만든 반은 남아 있습니다」라고 하지 않는다', async () => {
    const { dialog } = await open(roster, {
      override: ({ method }) => (method === 'POST' ? reply({ errorMessage: 'boom' }, 500) : undefined),
    });
    await userEvent.click(within(dialog).getByRole('button', { name: '적용' }));
    const confirm = await screen.findByRole('dialog', { name: '반 편성안 적용' });
    await userEvent.click(within(confirm).getByRole('button', { name: '적용' }));
    expect(await within(confirm).findByRole('alert')).toHaveTextContent('적용하지 못했습니다. 다시 시도하세요.');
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
    '배정이 %s 로 거절되면 명단을 다시 불러오게 한다',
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
        '명단이 바뀌었습니다. 다시 불러와 바뀐 명단으로 편성안을 만드세요.',
      );
      await userEvent.click(within(confirm).getByRole('button', { name: '다시 불러오기' }));
      expect(await screen.findByRole('dialog', { name: '반 편성안' })).toBeInTheDocument();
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

describe('반 개수 표', () => {
  /** 월 6 · 토 6 · 화 4 · 목 4 — 자동은 같은 시각의 반 넷(20명 중 12명), 3개는 16명, 4개는 20명 모두 · 5명 미만 반 둘 */
  const spread: ParticipantsResponse = {
    ...roster,
    participantCount: 20,
    participants: [
      ...[1, 2, 3, 4, 5, 6].map((i) => crew(200 + i, ['mon'])),
      ...[1, 2, 3, 4, 5, 6].map((i) => crew(210 + i, ['sat'])),
      ...[1, 2, 3, 4].map((i) => crew(220 + i, ['tue'])),
      ...[1, 2, 3, 4].map((i) => crew(230 + i, ['thu'])),
    ],
  };
  const rosterGets = () =>
    vi
      .mocked(globalThis.fetch)
      .mock.calls.filter(
        ([url, init]) =>
          new URL(String(url), 'http://localhost').pathname === '/api/admin/studies/20/participants' &&
          (init?.method ?? 'GET') === 'GET',
      ).length;
  const rows = (dialog: HTMLElement) =>
    within(within(dialog).getByRole('table', { name: '반 개수' }))
      .getAllByRole('row')
      .slice(1)
      .map((r) => r.textContent);

  async function openSpread(options?: Parameters<typeof serve>[1]) {
    const writes = serve(spread, options);
    mount(spread);
    await userEvent.click(screen.getByRole('button', { name: '반 편성안 만들기' }));
    const dialog = await screen.findByRole('dialog', { name: '반 편성안' });
    await within(dialog).findByText('편성 대상 20명');
    return Object.assign(dialog, { writes });
  }

  it('추천 안을 골라 둔 채 열고, 표에 추천 안과 밀리지 않는 개수를 보인다', async () => {
    const dialog = await openSpread();
    // 3개(16명 · 5명 미만 없음)가 추천 — 4개(20명 모두)는 4명 반이 둘이다. 자동(12명)은 3개에 밀려 빠진다
    expect(within(dialog).getByLabelText('다른 반 개수')).toHaveValue('3');
    expect(rows(dialog)).toEqual([
      '3개추천16 / 20명없음7 · 7 · 6지금 안',
      '4개20 / 20명2개 (4 · 4명)6 · 6 · 4 · 4이 안으로 · 4개',
    ]);
    expect(within(dialog).queryByRole('radio')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: '다시 만들기' })).not.toBeInTheDocument();
    // 표를 읽는 법은 늘 펼쳐 두지 않고 「?」 안에 둔다
    expect(within(dialog).queryByText(/다른 개수보다 나은 점이 있는 개수만/)).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: '편성 기준 설명' }));
    expect(
      await within(dialog).findByText(/반 개수 표에는 지금 안 · 추천 안 말고는 다른 개수보다 나은 점이 있는 개수만/),
    ).toBeInTheDocument();
  });

  it('반 개수를 바꾸면 명단을 다시 받지 않고 계산해 둔 안을 연다 — 표의 「이 안으로」도 같다', async () => {
    const dialog = await openSpread();
    const select = within(dialog).getByLabelText('다른 반 개수');
    const gets = rosterGets();

    await userEvent.click(within(dialog).getAllByRole('button', { name: '이 안으로 · 4개' })[0]!);
    expect(select).toHaveValue('4');
    await waitFor(() => expect(select).toHaveFocus());
    expect(within(dialog).getByText('4개 편성안입니다. 20명 모두 시간 맞음.')).toBeInTheDocument();
    expect(within(dialog).getAllByText('5명 미만', { exact: true })).toHaveLength(2);
    // 추천 줄은 남는다
    expect(rows(dialog)[0]).toBe('3개추천16 / 20명없음7 · 7 · 6이 안으로 · 3개');

    await userEvent.selectOptions(select, '1');
    expect(select).toHaveValue('1');
    expect(rosterGets()).toBe(gets);
  });

  it('고친 뒤에는 개수를 바꾸면 고친 내용이 버려진다고 알리고, 바꾸면 계산해 둔 안으로 돌아간다', async () => {
    const dialog = await openSpread();
    const title = within(dialog).getByLabelText('새 반 1 제목');
    const before = (title as HTMLInputElement).value;
    await userEvent.clear(title);
    await userEvent.type(title, '월요반');
    const note = within(dialog).getByText('개수를 바꾸면 고친 내용은 버려집니다.');
    expect(within(dialog).getAllByRole('button', { name: '이 안으로 · 4개' })[0]).toHaveAccessibleDescription(
      note.textContent!,
    );

    await userEvent.click(within(dialog).getAllByRole('button', { name: '이 안으로 · 4개' })[0]!);
    await userEvent.click(within(dialog).getAllByRole('button', { name: '이 안으로 · 3개' })[0]!);
    expect(within(dialog).getByLabelText('새 반 1 제목')).toHaveValue(before);
    expect(within(dialog).queryByText('개수를 바꾸면 고친 내용은 버려집니다.')).not.toBeInTheDocument();
  });

  it('고친 안은 표의 지금 줄에 고친 숫자로 서고 「추천」을 뗀다', async () => {
    const dialog = await openSpread();
    expect(rows(dialog)[0]).toMatch(/^3개추천16 \/ 20명/);
    // 시간이 맞는 월요일 크루 한 명을 배정 안 함으로 — 15명
    await userEvent.selectOptions(within(dialog).getByLabelText('크루201 바꿀 반'), '');
    expect(rows(dialog)[0]).toMatch(/^3개15 \/ 20명/);
    // 3개와 같은 편성안인 개수가 없어 추천 줄도 없다
    expect(rows(dialog).filter((r) => r?.includes('추천'))).toEqual([]);
  });

  it('고친 안이 추천 안이었으면 같은 편성안이던 개수가 「추천」을 잇는다 — 월 6 · 토 6', async () => {
    const pair = { ...spread, participantCount: 12, participants: spread.participants.slice(0, 12) };
    serve(pair);
    mount(pair);
    await userEvent.click(screen.getByRole('button', { name: '반 편성안 만들기' }));
    const dialog = await screen.findByRole('dialog', { name: '반 편성안' });
    await within(dialog).findByText('편성 대상 12명');
    // 자동(2개)과 2개는 같은 편성안이라 한 줄
    expect(rows(dialog)).toEqual(['2개추천12 / 12명없음6 · 6지금 안']);
    // 고친 지금 줄은 「추천」을 떼고, 고치기 전 안은 2개 줄로 따로 서서 「추천」을 잇는다
    await userEvent.selectOptions(within(dialog).getByLabelText('크루201 바꿀 반'), '');
    expect(rows(dialog)).toEqual(['2개11 / 12명없음6 · 5지금 안', '2개추천12 / 12명없음6 · 6이 안으로 · 2개']);
  });

  it('추천할 수 있는 안이 없으면 5명 미만 반이 적은 안 중 시간이 맞는 안 — 기본반에 맞는 크루가 하나인 stage 명단', async () => {
    // 기본반 A(목 17:00 KST)에 편성 대상 6명, B(금 17:00 KST)에 다른 크루 5명. 어느 안도 1 ~ 3명 반이 생긴다
    const LA = 'America/Los_Angeles';
    const SEOUL = 'Asia/Seoul';
    const timed = (day: string) => ({ daysOfWeek: [day], startTime: '17:00', timezone: SEOUL });
    const lonely: ParticipantsResponse = {
      ...roster,
      participantCount: 11,
      groups: [
        { groupId: 1, name: 'A', isDefault: true, canDelete: false, ...timed('thu') },
        { groupId: 2, name: 'B', isDefault: false, canDelete: false, ...timed('fri') },
      ],
      participants: [
        crew(301, ['mon', 'tue', 'thu'], { timeZone: LA, participantRole: 'LEADER' }),
        crew(302, ['mon', 'wed', 'fri'], { timeZone: 'America/New_York', participantRole: 'LEADER' }),
        crew(303, ['mon', 'sat', 'fri'], { participantRole: 'LEADER' }),
        crew(304, ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']),
        crew(305, ['wed', 'fri', 'sat'], { timeZone: LA }),
        crew(306, ['mon', 'sat']),
        ...[311, 312, 313, 314, 315].map((id) => crew(id, ['fri'], { groupId: 2 })),
      ],
    };
    serve(lonely);
    mount(lonely);
    await userEvent.click(screen.getByRole('button', { name: '반 편성안 만들기' }));
    const dialog = await screen.findByRole('dialog', { name: '반 편성안' });
    await within(dialog).findByText('편성 대상 6명');
    // 모자란 인원이 가장 적은 9 · 2(2명 맞음)가 아니라, 5명 미만 반이 같은 하나인 3개 중 시간이 더 맞는 안
    expect(within(dialog).getByLabelText('다른 반 개수')).toHaveValue('3');
    expect(rows(dialog)).toEqual([
      '2개2 / 6명1개 (2명)9 · 2이 안으로 · 2개',
      '3개추천5 / 6명1개 (1명)5 · 5 · 1지금 안',
      '4개6 / 6명3개 (1 · 2 · 3명)5 · 3 · 2 · 1이 안으로 · 4개',
    ]);
    // 한도를 맞추는 안이 없었다는 것을 「?」 설명에서 밝힌다
    await userEvent.click(within(dialog).getByRole('button', { name: '편성 기준 설명' }));
    expect(
      await within(dialog).findByText(/이번 명단에는 그런 안이 없어, 시간이 안 맞는 크루와 5명에 모자란 인원을 합해/),
    ).toBeInTheDocument();
  });

  it('창을 열 때 명단을 못 받았으면 「다시 불러오기」로 추천 안을 연다', async () => {
    let failed = false;
    serve(spread, {
      override: ({ method, path }) =>
        method === 'GET' && path === '/api/admin/studies/20/participants' && !failed
          ? ((failed = true), reply({ errorMessage: 'boom' }, 500))
          : undefined,
    });
    mount(spread);
    await userEvent.click(screen.getByRole('button', { name: '반 편성안 만들기' }));
    const dialog = await screen.findByRole('dialog', { name: '반 편성안' });
    expect(await within(dialog).findByText('명단을 불러오지 못했습니다.')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: '다시 불러오기' }));
    expect(await within(dialog).findByText('편성 대상 20명')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('다른 반 개수')).toHaveValue('3');
    // 누른 버튼이 사라지므로 포커스는 다른 개수 칸으로
    await waitFor(() => expect(within(dialog).getByLabelText('다른 반 개수')).toHaveFocus());
  });

  it('확인 단계에서 다시 불러오는 동안 두 버튼을 잠그고, 못 받으면 그 자리에서 알린다', async () => {
    let hold = false;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const dialog = await openSpread({
      override: ({ method, path }) => {
        if (method === 'GET' && path === '/api/admin/studies/20/participants' && hold)
          return gate.then(() => reply({ errorMessage: 'boom' }, 500));
        if (method === 'PATCH' && path === '/api/admin/studies/20/participants')
          return reply({ errorCode: 'PARTICIPANT_NOT_ACTIVE', errorMessage: 'rejected' }, 409);
        return undefined;
      },
    });
    await userEvent.click(within(dialog).getByRole('button', { name: '적용' }));
    const confirm = await screen.findByRole('dialog', { name: '반 편성안 적용' });
    await userEvent.click(within(confirm).getByRole('button', { name: '적용' }));
    const again = await within(confirm).findByRole('button', { name: '다시 불러오기' });
    hold = true;
    await userEvent.click(again);
    expect(within(confirm).getByRole('button', { name: '돌아가기' })).toBeDisabled();
    expect(within(confirm).getByRole('button', { name: '적용' })).toBeDisabled();
    release();
    expect(await within(confirm).findByText('명단을 불러오지 못했습니다.')).toBeInTheDocument();
    // 명단이 바뀌었다는 안내의 버튼은 감추고, 못 받았다는 안내의 버튼 하나로 포커스
    const retry = within(confirm).getByRole('button', { name: '다시 불러오기' });
    await waitFor(() => expect(retry).toHaveFocus());
    expect(within(confirm).getByRole('button', { name: '돌아가기' })).toBeEnabled();
  });

  it('다시 불러온 명단에서 고르던 개수를 고를 수 없으면 추천 안으로 연다', async () => {
    // 월 4 · 토 5 — 자동(한 반)보다 4명 반 하나인 2개가 추천
    const small = {
      ...spread,
      participantCount: 9,
      participants: [...spread.participants.slice(0, 4), ...spread.participants.slice(6, 11)],
    };
    let gets = 0;
    const dialog = await openSpread({
      override: ({ method, path }) => {
        if (method === 'GET' && path === '/api/admin/studies/20/participants' && ++gets > 1) return reply(small);
        if (method === 'PATCH' && path === '/api/admin/studies/20/participants')
          return reply({ errorCode: 'PARTICIPANT_NOT_ACTIVE', errorMessage: 'rejected' }, 409);
        return undefined;
      },
    });
    await userEvent.selectOptions(within(dialog).getByLabelText('다른 반 개수'), '10');
    await userEvent.click(within(dialog).getByRole('button', { name: '적용' }));
    const confirm = await screen.findByRole('dialog', { name: '반 편성안 적용' });
    await userEvent.click(within(confirm).getByRole('button', { name: '적용' }));
    await userEvent.click(await within(confirm).findByRole('button', { name: '다시 불러오기' }));
    const edit = await screen.findByRole('dialog', { name: '반 편성안' });
    expect(await within(edit).findByText('편성 대상 9명')).toBeInTheDocument();
    expect(within(edit).getByLabelText('다른 반 개수')).toHaveValue('2');
  });

  it('적용이 중간에 멈춘 뒤 반 개수를 바꾸면 계산해 둔 안 대신 명단을 다시 받는다', async () => {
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
    await within(confirm).findByRole('alert');
    expect(writes.filter((w) => w.method === 'POST')).toHaveLength(1);
    await userEvent.click(within(confirm).getByRole('button', { name: '돌아가기' }));
    const edit = await screen.findByRole('dialog', { name: '반 편성안' });
    const gets = vi
      .mocked(globalThis.fetch)
      .mock.calls.filter(([url]) => new URL(String(url), 'http://localhost').pathname.endsWith('/participants')).length;
    await userEvent.selectOptions(within(edit).getByLabelText('다른 반 개수'), '1');
    await waitFor(() =>
      expect(
        vi
          .mocked(globalThis.fetch)
          .mock.calls.filter(([url]) => new URL(String(url), 'http://localhost').pathname.endsWith('/participants'))
          .length,
      ).toBe(gets + 1),
    );
    await waitFor(() => expect(within(edit).getByLabelText('다른 반 개수')).toHaveValue('1'));
    // 시간 저장 전에 멈춘 새 반은 다시 받기 전에 지운다 — 다시 받으면 크루도 시간도 없는 반으로 남는다
    expect(writes.map((w) => `${w.method} ${w.path}`)).toEqual([
      'POST /api/admin/studies/20/groups',
      'PATCH /api/admin/studies/20/groups/50',
      'DELETE /api/admin/studies/20/groups/50',
    ]);
  });
});

describe('반별 스터디 시간이 없는 기존 반 — 「반 추가」로 손수 나눈 반', () => {
  const rowsOf = (dialog: HTMLElement) =>
    within(dialog)
      .getAllByRole('row')
      .slice(1)
      .map((r) => r.textContent);
  const LEADER = { participantRole: 'LEADER' } as const;
  const NY = 'America/New_York';
  const LA = 'America/Los_Angeles';

  async function openWith(data: ParticipantsResponse, targets: number) {
    const writes = serve(data);
    mount(data);
    await userEvent.click(screen.getByRole('button', { name: '반 편성안 만들기' }));
    const dialog = await screen.findByRole('dialog', { name: '반 편성안' });
    await within(dialog).findByText(`편성 대상 ${targets}명`);
    return { writes, dialog };
  }

  /** stage 머신러닝 스터디 모양 — 기본반 3명, 시간 없는 토론토반 3명 */
  const toronto: ParticipantsResponse = {
    ...roster,
    participantCount: 6,
    groups: [
      { groupId: 1, name: '기본반', isDefault: true, canDelete: false, ...NO_SCHEDULE },
      { groupId: 2, name: '토론토반', isDefault: false, canDelete: false, ...NO_SCHEDULE },
    ],
    participants: [
      crew(201, ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']),
      crew(202, ['fri', 'sat', 'sun']),
      crew(203, ['sat'], { timeZone: NY, ...LEADER }),
      crew(211, ['sat', 'sun'], { groupId: 2, ...LEADER }),
      crew(212, ['tue', 'mon', 'wed', 'sat'], { groupId: 2 }),
      crew(213, ['tue', 'fri'], { groupId: 2 }),
    ],
  };

  /** stage 2조 스터디 모양 — 기본반 1명, 시간 없는 반 둘(2명 · 2명) */
  const twoManual: ParticipantsResponse = {
    ...roster,
    participantCount: 5,
    groups: [
      { groupId: 1, name: '기본반', isDefault: true, canDelete: false, ...NO_SCHEDULE },
      { groupId: 2, name: '추가 2반', isDefault: false, canDelete: false, ...NO_SCHEDULE },
      { groupId: 3, name: '추추추가', isDefault: false, canDelete: false, ...NO_SCHEDULE },
    ],
    participants: [
      crew(301, ['mon', 'wed', 'sat', 'sun']),
      crew(311, ['mon'], { groupId: 2 }),
      crew(312, ['mon', 'wed', 'fri', 'sat'], { groupId: 2, timeZone: LA }),
      crew(321, ['wed', 'thu'], { groupId: 3, ...LEADER }),
      crew(322, ['fri', 'sat', 'sun', 'wed'], { groupId: 3 }),
    ],
  };
  /** 크루 1명인 수요일반 — 월요일 크루 5명은 그 반에 맞지 않는다 */
  const lonely: ParticipantsResponse = {
    ...roster,
    participantCount: 6,
    groups: [
      { groupId: 1, name: '기본반', isDefault: true, canDelete: false, ...NO_SCHEDULE },
      { groupId: 2, name: '수요일반', isDefault: false, canDelete: false, ...NO_SCHEDULE },
    ],
    participants: [...[401, 402, 403, 404, 405].map((id) => crew(id, ['mon'])), crew(411, ['wed'], { groupId: 2 })],
  };

  /** 기존 크루가 요일을 고르지 않은 반 — 시간을 정할 수 없다 */
  const noDays: ParticipantsResponse = {
    ...lonely,
    groups: [
      { groupId: 1, name: '기본반', isDefault: true, canDelete: false, ...NO_SCHEDULE },
      { groupId: 2, name: '빈칸반', isDefault: false, canDelete: false, ...NO_SCHEDULE },
    ],
    participants: [...[401, 402, 403, 404, 405].map((id) => crew(id, ['mon'])), crew(411, [], { groupId: 2 })],
  };
  const card = (dialog: HTMLElement, title: string) =>
    within(dialog)
      .getAllByRole('listitem')
      .find((li) => li.querySelector('.type-label-lg')?.textContent === title)!;

  it('크루는 그대로 두고 그 반 크루의 가능 시간으로 반 시간을 고른다 — 기본반 3명 · 토론토반 3명이면 6명 한 반', async () => {
    const { writes, dialog } = await openWith(toronto, 3);
    // 2개는 3명 반 둘 — 시간은 모두 맞지만 3명 반이 있어 6명 한 반(1명은 토요일 밤 EST 라 안 맞음)을 추천한다
    expect(rowsOf(dialog)).toEqual(['1개추천2 / 3명없음6지금 안', '2개3 / 3명1개 (3명)3 · 3이 안으로 · 2개']);
    const toronto2 = card(dialog, '토론토반');
    expect(toronto2).toHaveTextContent('6명 (기존 3 + 새로 3)');
    expect(toronto2).toHaveTextContent(
      '이 반 크루의 가능 시간으로 정했습니다. 기존 크루 3명 중 2명이 이 시간에 맞습니다.',
    );
    // 편성안이 고른 시간은 새 반처럼 고칠 수 있다
    expect(within(dialog).getByLabelText('토론토반 요일')).toHaveValue('5');
    expect(within(dialog).getByLabelText('토론토반 시각')).toHaveValue('10:00');

    await userEvent.click(within(dialog).getByRole('button', { name: '적용' }));
    const confirm = await screen.findByRole('dialog', { name: '반 편성안 적용' });
    expect(
      within(confirm).getByText(
        /토론토반 · 매주 토 10:00 KST · 새로 3명 · 반별 스터디 시간 저장 · 네비게이터 크루211 · 크루203/,
      ),
    ).toBeInTheDocument();
    expect(within(confirm).getByText(/토론토반에 이미 회차가 있으면 옮기지 않습니다/)).toBeInTheDocument();
    await userEvent.click(within(confirm).getByRole('button', { name: '적용' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(writes).toEqual([
      {
        method: 'PATCH',
        path: '/api/admin/studies/20/groups/2',
        body: { daysOfWeek: ['sat'], startTime: '10:00', timezone: 'Asia/Seoul', moveUpcomingMeetings: false },
      },
      {
        method: 'PATCH',
        path: '/api/admin/studies/20/participants',
        body: { changes: [201, 202, 203].map((participantId) => ({ participantId, groupId: 2 })) },
      },
    ]);
  });

  it('시간 없는 반 둘 — 반 개수는 그 반들부터 세고, 맞는 크루가 다른 반으로 갔으면 「들어갈 크루 없음」을 달지 않는다', async () => {
    const { dialog } = await openWith(twoManual, 1);
    expect(rowsOf(dialog)).toEqual(['2개추천1 / 1명1개 (3명)3 · 2지금 안']);
    expect(card(dialog, '추가 2반')).toHaveTextContent('3명 (기존 2 + 새로 1)');
    expect(card(dialog, '추가 2반')).toHaveTextContent('기존 크루 2명 중 1명이 이 시간에 맞습니다.');
    // 추추추가(수 20:00)에도 크루301 이 맞는다 — 같은 크기의 앞 반으로 갔을 뿐이다
    expect(card(dialog, '추추추가')).not.toHaveTextContent('들어갈 크루가 없어');
    await userEvent.click(within(dialog).getByRole('button', { name: '편성 기준 설명' }));
    expect(
      await within(dialog).findByText(
        /반별 스터디 시간이 없는 기존 반 2개도 반 개수에 들고, 그 반 크루는 옮기지 않으며/,
      ),
    ).toBeInTheDocument();
  });

  it('맞는 편성 대상이 없는 1명 반 — 그대로 두고 기본반으로 옮겨 다시 만드는 길을 알린다', async () => {
    const { writes, dialog } = await openWith(lonely, 5);
    // 자동(6명 ÷ 5 = 1개)은 월요일 크루를 수요일반에 몰아넣어 아무도 안 맞는다 — 크루가 들지 않는 1명 반은 세지 않아 2개를 추천
    expect(rowsOf(dialog)).toEqual(['2개추천5 / 5명없음5 · 1지금 안']);
    // 새로 드는 크루가 없는 기존 반은 인원만 적는다
    expect(card(dialog, '수요일반')).toHaveTextContent(/1명5명 미만/);
    expect(card(dialog, '수요일반')).not.toHaveTextContent('새로 0');
    expect(card(dialog, '수요일반')).toHaveTextContent(
      '편성 대상 중 이 반에 들어갈 크루가 없어 1명 반으로 남습니다. 이 반 크루를 기본반으로 옮기고 다시 만들면 다른 반에 넣을 수 있습니다.',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: '적용' }));
    await userEvent.click(
      within(await screen.findByRole('dialog', { name: '반 편성안 적용' })).getByRole('button', { name: '적용' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    // 기본반이 월요일 반을 맡아 크루는 옮기지 않는다 — 시간만 저장한다
    expect(writes.map((w) => `${w.method} ${w.path}`)).toEqual([
      'PATCH /api/admin/studies/20/groups/1',
      'PATCH /api/admin/studies/20/groups/2',
    ]);
    expect(writes[1]!.body).toEqual({
      daysOfWeek: ['wed'],
      startTime: '20:00',
      timezone: 'Asia/Seoul',
      moveUpcomingMeetings: false,
    });
  });

  it('일정 탭에서 시각 없이 정해 둔 요일이 편성안 시간으로 바뀌면 적용 확인에 알린다', async () => {
    const preset = (days: string[]) => ({ daysOfWeek: days, startTime: null, timezone: 'Asia/Seoul' });
    const withPreset = (wednesday: string[]): ParticipantsResponse => ({
      ...lonely,
      groups: [
        { groupId: 1, name: '기본반', isDefault: true, canDelete: false, ...preset(['tue']) },
        { groupId: 2, name: '수요일반', isDefault: false, canDelete: false, ...preset(wednesday) },
      ],
    });
    const { dialog } = await openWith(withPreset(['wed', 'fri']), 5);
    await userEvent.click(within(dialog).getByRole('button', { name: '적용' }));
    const confirm = await screen.findByRole('dialog', { name: '반 편성안 적용' });
    // 기본반은 화(정해 둔 요일) 대신 월 20:00, 수요일반은 수 · 금 대신 수 20:00
    expect(
      within(confirm).getByText('기본반에 정해 둔 요일(매주 화 KST)은 편성안 시간으로 바뀝니다.'),
    ).toBeInTheDocument();
    expect(
      within(confirm).getByText('수요일반에 정해 둔 요일(매주 수 · 금 KST)은 편성안 시간으로 바뀝니다.'),
    ).toBeInTheDocument();
  });

  it('정해 둔 요일과 편성안 요일이 같으면 시각만 채우므로 알리지 않는다', async () => {
    const { dialog } = await openWith(
      {
        ...lonely,
        groups: [
          { groupId: 1, name: '기본반', isDefault: true, canDelete: false, ...NO_SCHEDULE },
          {
            groupId: 2,
            name: '수요일반',
            isDefault: false,
            canDelete: false,
            daysOfWeek: ['wed'],
            startTime: null,
            timezone: 'Asia/Seoul',
          },
        ],
      },
      5,
    );
    await userEvent.click(within(dialog).getByRole('button', { name: '적용' }));
    const confirm = await screen.findByRole('dialog', { name: '반 편성안 적용' });
    expect(within(confirm).getByText(/수요일반 · 매주 수 20:00 KST/)).toBeInTheDocument();
    expect(within(confirm).queryByText(/정해 둔 요일/)).not.toBeInTheDocument();
  });

  it('반은 만들지 않고 시간만 저장한 뒤 멈추면 저장한 시간이 남았다고 알린다', async () => {
    const writes = serve(lonely, {
      override: ({ method, path }) =>
        method === 'PATCH' && path === '/api/admin/studies/20/groups/2'
          ? reply({ errorMessage: 'boom' }, 500)
          : undefined,
    });
    mount(lonely);
    await userEvent.click(screen.getByRole('button', { name: '반 편성안 만들기' }));
    const dialog = await screen.findByRole('dialog', { name: '반 편성안' });
    await within(dialog).findByText('편성 대상 5명');
    await userEvent.click(within(dialog).getByRole('button', { name: '적용' }));
    const confirm = await screen.findByRole('dialog', { name: '반 편성안 적용' });
    await userEvent.click(within(confirm).getByRole('button', { name: '적용' }));
    expect(await within(confirm).findByRole('alert')).toHaveTextContent(
      '적용하지 못했습니다. 저장한 반별 스터디 시간은 남아 있습니다. 다시 적용하면 남은 단계부터 이어서 진행합니다.',
    );
    expect(writes.map((w) => `${w.method} ${w.path}`)).toEqual([
      'PATCH /api/admin/studies/20/groups/1',
      'PATCH /api/admin/studies/20/groups/2',
    ]);
  });

  it('기존 크루에게 맞는 시간이 없으면 시간 없이 두고, 크루를 그 반으로 옮기는 칸에도 보이지 않는다', async () => {
    const { dialog } = await openWith(noDays, 5);
    const kept = card(dialog, '빈칸반');
    expect(kept).toHaveTextContent('반별 스터디 시간 없음');
    expect(kept).toHaveTextContent(
      '이 반 크루에게 맞는 시간이 없어 반별 스터디 시간을 정하지 않습니다. 일정 탭에서 정하세요.',
    );
    expect(within(kept).queryByLabelText('빈칸반 요일')).not.toBeInTheDocument();
    const options = within(within(dialog).getByLabelText('크루401 바꿀 반'))
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(options).not.toContain('빈칸반');
  });

  it('그 반 크루의 시간대도 반 시간대 후보에 든다 — 편성 대상이 모두 서울이어도 뉴욕 크루의 반은 ET 시각', async () => {
    const newYork: ParticipantsResponse = {
      ...lonely,
      groups: [
        { groupId: 1, name: '기본반', isDefault: true, canDelete: false, ...NO_SCHEDULE },
        { groupId: 2, name: '뉴욕반', isDefault: false, canDelete: false, ...NO_SCHEDULE },
      ],
      participants: [
        ...[501, 502, 503, 504, 505].map((id) => crew(id, ['mon'])),
        ...[511, 512, 513].map((id) => crew(id, ['mon'], { groupId: 2, timeZone: NY })),
      ],
    };
    const { dialog } = await openWith(newYork, 5);
    const kept = card(dialog, '뉴욕반');
    expect(kept).toHaveTextContent('기존 크루 3명 중 3명이 이 시간에 맞습니다.');
    expect(within(dialog).getByLabelText('뉴욕반 반 시간대')).toHaveValue(NY);
    expect(within(dialog).getByLabelText('뉴욕반 요일')).toHaveValue('0');
  });

  it('시각 칸을 비운 반도 바꿀 반에 남는다 — 그 반 크루 칸이 다른 반 이름을 보이지 않는다', async () => {
    const { dialog } = await openWith(toronto, 3);
    await userEvent.clear(within(dialog).getByLabelText('토론토반 시각'));
    const select = within(dialog).getByLabelText('크루201 바꿀 반');
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toContain('토론토반');
    expect(select).toHaveDisplayValue('토론토반');
  });
});

describe('신청 폼에서 요일 문항을 끈 스터디', () => {
  it('요일을 가진 크루가 없으면 편성안을 만들지 않고 이유를 보인다', async () => {
    const { dialog, writes } = await open({
      ...roster,
      participants: roster.participants.map((p) => ({ ...p, availableDays: [] })),
    });
    expect(within(dialog).getByText('참여 가능 요일을 고른 크루가 없어 편성안을 만들 수 없습니다.')).toBeInTheDocument();
    expect(writes).toEqual([]);
  });

  it('끄기 전에 요일을 낸 크루는 나누고, 끈 뒤 신청한 크루는 「참여 가능 요일 없음」으로 남긴다', async () => {
    const { dialog } = await open({
      ...roster,
      participants: roster.participants.map((p) => (p.participantId === 110 ? { ...p, availableDays: [] } : p)),
    });
    expect(within(dialog).getByLabelText('기본반 요일')).toBeInTheDocument();
    expect(within(dialog).getByText(/참여 가능 요일 없음/)).toBeInTheDocument();
  });
});
