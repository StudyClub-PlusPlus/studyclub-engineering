import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Participant, ParticipantsResponse } from '@/features/participants/types';
import { fakeServer } from '@/features/schedule/fake-server';
import { ScheduleTab } from '@/features/schedule/ScheduleTab';
import type { ApiStudyDetail } from '@/features/studies/types';

/** 반별 스터디 시간을 정하지 않은 반 */
const NO_SCHEDULE = { daysOfWeek: [], startTime: null, timezone: 'Asia/Seoul' };

const detail = {
  id: 107,
  title: 'DDIA 2판',
  discordChannelUrl: 'https://discord.com/channels/1/2',
  driveUrl: null,
} as ApiStudyDetail;

const participant = (id: number, nickname: string, status: Participant['status']): Participant => ({
  participantId: id,
  accountId: id,
  availableDays: [],
  nickname,
  discordNickname: null,
  timeZone: 'Asia/Seoul',
  groupId: 1,
  participantRole: 'MEMBER',
  status,
  captain: false,
  joinedAt: '2026-10-08T23:30:00Z',
});

const participants: ParticipantsResponse = {
  studyId: 107,
  participantCount: 2,
  recruitmentCapacity: null,
  ownerCaptain: null,
  captainCandidates: [],
  groups: [{ groupId: 1, name: '기본반', isDefault: true, canDelete: false, ...NO_SCHEDULE }],
  participants: [
    participant(1, '김크루', 'ACTIVE'),
    participant(2, '이크루', 'ACTIVE'),
    participant(3, '박중단', 'WITHDRAWN'),
  ],
};

function mount(onDirtyChange = vi.fn(), study: ApiStudyDetail = detail) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ScheduleTab detail={study} groupId='' onGroup={vi.fn()} onDirtyChange={onDirtyChange} guard={(go) => go()} />
    </QueryClientProvider>,
  );
  return { onDirtyChange };
}

/** 노드 내장 localStorage 가 jsdom 것을 가린다 — 테스트마다 빈 메모리 저장소를 둔다. */
function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

type Scope = Pick<typeof screen, 'getByRole'>;
/** 시각 칸은 TimePicker — HH:mm 을 바로 치는 칸. 이름으로 찾아 읽고 쓴다 */
function timeInput(name: string | RegExp, scope: Scope) {
  return scope.getByRole('textbox', { name }) as HTMLInputElement;
}
function timeValue(name: string | RegExp, scope: Scope = screen) {
  return timeInput(name, scope).value;
}
async function setTime(name: string | RegExp, value: string, scope: Scope = screen) {
  const input = timeInput(name, scope);
  await userEvent.clear(input);
  await userEvent.type(input, value);
}

let server: ReturnType<typeof fakeServer>;

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage());
  server = fakeServer({ participants });
  vi.stubGlobal('fetch', vi.fn(server.fetch));
});
afterEach(() => vi.unstubAllGlobals());

async function setTimeAndAddMeetings() {
  await userEvent.click(await screen.findByRole('button', { name: '스터디 시간 정하기' }));
  const timeDialog = screen.getByRole('dialog');
  await userEvent.click(within(timeDialog).getByRole('button', { name: '수' }));
  await setTime('스터디 시간', '20:30', within(timeDialog));
  await userEvent.click(within(timeDialog).getByRole('button', { name: '저장' }));

  await userEvent.click(screen.getByRole('button', { name: '회차 추가' }));
  const addDialog = screen.getByRole('dialog');
  // 회차가 없는 반은 반의 요일 매주 반복 · 4주로 채워 연다
  expect(within(addDialog).getByRole('button', { name: '매주' })).toHaveAttribute('aria-pressed', 'true');
  expect(within(addDialog).getByRole('button', { name: '수요일' })).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(within(addDialog).getByRole('button', { name: '회차 5개 추가' }));
  // 서버에 넣고 다시 읽은 표
  await screen.findByText('전체 5 · 예정 5');
}

describe('일정 탭', () => {
  it('스터디 시간이 없는 반은 안내부터 보이고, 정하면 정보 카드와 빈 일정 표가 나온다', async () => {
    mount();
    expect(await screen.findByText('아직 이 반의 스터디 시간이 없습니다.')).toBeVisible();

    await userEvent.click(screen.getByRole('button', { name: '스터디 시간 정하기' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: '저장' }));
    expect(within(dialog).getByText('요일을 하나 이상 고르세요.')).toBeVisible();
    await userEvent.click(within(dialog).getByRole('button', { name: '금' }));
    await setTime('스터디 시간', '19:05', within(dialog));
    await userEvent.click(within(dialog).getByRole('button', { name: '저장' }));

    expect(screen.getByText('매주 금요일 19:05 KST')).toBeVisible();
    expect(server.calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({
      startTime: expect.stringMatching(/^19:05/),
    });
    expect(screen.getByText('미지정')).toBeVisible();
    expect(screen.getByRole('link', { name: '디스코드' })).toHaveAttribute('href', detail.discordChannelUrl);
    expect(screen.queryByRole('link', { name: '자료실' })).not.toBeInTheDocument();
    // 회차가 없으면 「회차 추가」는 빈 칸 안의 채운 버튼 하나뿐이다 — 제목 줄에는 없다
    expect(screen.getByText('아직 회차가 없습니다.')).toBeVisible();
    expect(screen.getAllByRole('button', { name: '회차 추가' })).toHaveLength(1);
  });

  it('서버가 모든 반에 붙여 주는 킥오프만 있는 반도 스터디 시간이 없으면 안내부터 보인다', async () => {
    // 킥오프는 스터디에 하나 — 서버는 반마다 회차 목록 맨 앞에 붙여 준다 (StudyMeetingService)
    server = fakeServer({
      participants,
      meetings: [{ id: 1, groupId: 1, type: 'KICKOFF', scheduledAt: '2099-01-01T11:30:00.000Z', title: '킥오프' }],
    });
    vi.stubGlobal('fetch', vi.fn(server.fetch));
    mount();

    expect(await screen.findByText('아직 이 반의 스터디 시간이 없습니다.')).toBeVisible();
    expect(screen.getByRole('button', { name: '스터디 시간 정하기' })).toBeVisible();
  });

  it('시작 전 회차가 킥오프뿐이면 시각을 바꿔도 회차를 옮길지 묻지 않는다 — 킥오프는 반 시각을 따라가지 않는다', async () => {
    server = fakeServer({
      participants,
      meetings: [{ id: 1, groupId: 1, type: 'KICKOFF', scheduledAt: '2099-01-01T11:30:00.000Z', title: '킥오프' }],
      startTime: { 1: '20:30' },
      daysOfWeek: { 1: ['wed'] },
    });
    vi.stubGlobal('fetch', vi.fn(server.fetch));
    mount();

    await userEvent.click(await screen.findByRole('button', { name: '스터디 시간 수정' }));
    await setTime('스터디 시간', '21:00', within(screen.getByRole('dialog')));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '저장' }));

    expect(screen.queryByText('회차도 옮길까요?')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(server.calls.filter((c) => c.method === 'PATCH').at(-1)?.body).toMatchObject({
        startTime: '21:00',
        moveUpcomingMeetings: false,
      }),
    );
  });

  it('시각을 바꾸면 시작 전 회차를 옮길지 묻고, 「옮기기」면 회차 옮기기를 함께 보낸다', async () => {
    mount();
    await setTimeAndAddMeetings();

    await userEvent.click(screen.getByRole('button', { name: '스터디 시간 수정' }));
    await setTime('스터디 시간', '21:00', within(screen.getByRole('dialog')));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '저장' }));

    const ask = screen.getByRole('dialog');
    expect(within(ask).getByRole('heading', { name: '회차도 옮길까요?' })).toBeVisible();
    expect(within(ask).getByText(/아직 시작 안 한 회차가 5개 있습니다/)).toBeVisible();
    await userEvent.click(within(ask).getByRole('button', { name: '옮기기' }));

    await waitFor(() =>
      expect(server.calls.filter((c) => c.method === 'PATCH').at(-1)?.body).toMatchObject({
        startTime: '21:00',
        moveUpcomingMeetings: true,
      }),
    );
  });

  it('「스터디 시간만 바꾸기」면 회차를 옮기지 않고, 요일만 바꾸면 묻지 않는다', async () => {
    mount();
    await setTimeAndAddMeetings();

    await userEvent.click(screen.getByRole('button', { name: '스터디 시간 수정' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByLabelText('반 기준 시간대'));
    fireEvent.change(within(screen.getByRole('dialog')).getByRole('combobox'), { target: { value: '뉴욕' } });
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('option', { name: /뉴욕/ }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '저장' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '스터디 시간만 바꾸기' }));
    await waitFor(() =>
      expect(server.calls.filter((c) => c.method === 'PATCH').at(-1)?.body).toMatchObject({
        timezone: 'America/New_York',
        moveUpcomingMeetings: false,
      }),
    );

    await userEvent.click(screen.getByRole('button', { name: '스터디 시간 수정' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '금' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '저장' }));
    expect(screen.queryByText('회차도 옮길까요?')).not.toBeInTheDocument();
    await waitFor(() => expect(server.calls.filter((c) => c.method === 'PATCH')).toHaveLength(3));
    expect(server.calls.filter((c) => c.method === 'PATCH').at(-1)?.body).toMatchObject({
      moveUpcomingMeetings: false,
    });
  });

  it('회차 추가는 킥오프를 만들지 않고, 정규 회차만 센다 — 반 시간대로 펼친 시각을 한 요청에 보낸다', async () => {
    mount();
    await setTimeAndAddMeetings();

    const post = server.calls.find((c) => c.method === 'POST');
    expect(post?.path).toBe('/api/admin/studies/107/groups/1/meetings');
    expect(post?.body).toMatchObject({ title: null });
    const ats = (post?.body as { scheduledAts: string[] }).scheduledAts;
    expect(ats).toHaveLength(5);
    // 수요일 20:30 KST = 11:30 UTC
    expect(ats.every((at) => at.endsWith('T11:30:00.000Z'))).toBe(true);
    expect(screen.getByText('전체 5 · 예정 5')).toBeVisible();
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(5);
    expect(within(rows[0]).getByText('1')).toBeVisible();
  });

  it('회차 추가 창에서 시 · 분을 고르면 그 시각(HH:mm)으로 회차를 만든다', async () => {
    mount();
    await userEvent.click(await screen.findByRole('button', { name: '스터디 시간 정하기' }));
    let dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: '수' }));
    await setTime('스터디 시간', '20:30', within(dialog));
    await userEvent.click(within(dialog).getByRole('button', { name: '저장' }));

    await userEvent.click(screen.getByRole('button', { name: '회차 추가' }));
    dialog = screen.getByRole('dialog');
    await setTime(/시작 시각/, '21:15', within(dialog));
    await userEvent.click(within(dialog).getByRole('button', { name: '회차 5개 추가' }));
    await screen.findByText('전체 5 · 예정 5');

    // 21:15 KST = 12:15 UTC
    const ats = (server.calls.find((c) => c.method === 'POST')?.body as { scheduledAts: string[] }).scheduledAts;
    expect(ats.every((at) => at.endsWith('T12:15:00.000Z'))).toBe(true);
  });

  it('일정 표에서 회차 시각을 시 · 분으로 고치면 그 시각으로 저장한다', async () => {
    mount();
    await setTimeAndAddMeetings();

    expect(timeValue('1회차 시작 시각 (KST)')).toBe('20:30');
    await setTime('1회차 시작 시각 (KST)', '21:45');
    await userEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(server.calls.filter((c) => c.method === 'PUT')).toHaveLength(1));
    const put = server.calls.find((c) => c.method === 'PUT');
    expect((put?.body as { scheduledAt: string }).scheduledAt).toMatch(/T12:45:00(\.000)?Z$/);
  });

  it('킥오프 회차는 표에서 고치지 않는다 — 회차 칸 「킥오프」, 체크박스 · 칸이 없다', async () => {
    // 킥오프는 스터디 등록 시 kickoffAt 으로 설정 — schedule 탭에서는 읽기 전용으로만 표시된다
    server = fakeServer({
      participants,
      meetings: [{ id: 1, groupId: 1, type: 'KICKOFF', scheduledAt: '2026-01-01T11:30:00.000Z', title: '킥오프' }],
      startTime: { 1: '20:30' },
      daysOfWeek: { 1: ['wed'] },
    });
    vi.stubGlobal('fetch', vi.fn(server.fetch));
    mount();

    // 킥오프는 맨 위 — 회차 칸이 「킥오프」라 제목 칸에 서버 이름을 또 적지 않는다
    const kickoff = (await screen.findAllByRole('row'))[1];
    expect(within(kickoff).getAllByText('킥오프')).toHaveLength(1);
    expect(kickoff).toHaveAttribute('title', '킥오프 일시는 정보 탭에서 바꾸세요.');
    expect(within(kickoff).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(within(kickoff).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(kickoff).queryByRole('combobox')).not.toBeInTheDocument();

    // 정규 회차가 없어도 킥오프는 표시 — 정규 회차 수는 킥오프를 세지 않는다
    expect(screen.getByText('전체 0 · 예정 0')).toBeVisible();
    // 고칠 정규 회차가 없으니 작업 바는 없고, 킥오프 줄 아래 빈 안내에 채운 「회차 추가」 하나만 둔다
    expect(screen.getByText('아직 회차가 없습니다.')).toBeVisible();
    expect(screen.getAllByRole('button', { name: '회차 추가' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: '저장' })).not.toBeInTheDocument();

    // schedule 탭에서 킥오프를 정하는 버튼이 없다
    expect(screen.queryByRole('button', { name: '킥오프 정하기' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '킥오프 수정' })).not.toBeInTheDocument();
  });

  it('발표자는 참여 명단의 참여 중인 사람 중에서 고르고, 같은 사람을 두 칸에 넣으면 저장이 막힌다', async () => {
    const { onDirtyChange } = mount();
    await setTimeAndAddMeetings();

    const p1 = await screen.findByRole('combobox', { name: '1회차 발표자1' });
    await waitFor(() => expect(within(p1).getAllByRole('option')).toHaveLength(3));
    expect(within(p1).queryByRole('option', { name: '박중단' })).not.toBeInTheDocument();

    await userEvent.selectOptions(p1, '김크루');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: '1회차 발표자2' }), '김크루');
    expect(screen.getByText('발표자1과 다른 사람을 고르세요.')).toBeVisible();
    expect(screen.getByText('고칠 칸 1개')).toBeVisible();
    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    await userEvent.selectOptions(screen.getByRole('combobox', { name: '1회차 발표자2' }), '이크루');
    await userEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
    // 초안은 PUT 과 다시 읽기가 끝난 뒤에 비워진다
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(false));
    // 고친 줄 하나만 PUT — 발표자는 명부 행 ID
    const put = server.calls.filter((c) => c.method === 'PUT');
    expect(put).toHaveLength(1);
    expect(put[0].path).toMatch(/^\/api\/admin\/studies\/107\/groups\/1\/meetings\/\d+$/);
    expect(put[0].body).toMatchObject({ presenter1ParticipantId: 1, presenter2ParticipantId: 2 });
    await waitFor(() => expect(screen.getByRole('combobox', { name: '1회차 발표자2' })).toHaveValue('2'));
  });

  it('칸 아래 오류 문구를 스크린리더가 그 칸의 설명으로 읽는다', async () => {
    mount();
    await setTimeAndAddMeetings();

    const date1 = screen.getByLabelText('1회차 일자 (KST)') as HTMLInputElement;
    const date2 = screen.getByLabelText('2회차 일자 (KST)');
    await userEvent.clear(date2);
    await userEvent.type(date2, date1.value);

    expect(date2).toHaveAttribute('aria-invalid', 'true');
    expect(date2).toHaveAccessibleDescription('이 날에는 이미 1회차가 있습니다.');
  });

  it('헤더의 운영자별 선택값으로 표의 일자와 시각을 읽는다', async () => {
    localStorage.setItem(
      'bo_user',
      JSON.stringify({ id: 1, email: 'captain@example.com', nickname: null, picture: null, role: 'ADMIN' }),
    );
    localStorage.setItem('bo_display_timezone:1', 'America/New_York');
    mount();
    await setTimeAndAddMeetings();
    expect(screen.queryByRole('button', { name: /일정 표시 시간대/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText('1회차 일자 (ET)')).toBeVisible();
  });

  it('체크박스로 고른 회차를 확인 모달을 거쳐 지운다 — 기본 포커스는 취소', async () => {
    mount();
    await setTimeAndAddMeetings();

    expect(screen.getByRole('button', { name: '삭제' })).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: '2회차 선택' }));
    await userEvent.click(screen.getByRole('checkbox', { name: '3회차 선택' }));
    await userEvent.click(screen.getByRole('button', { name: '삭제' }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/회차 2개\(2회차, 3회차\)를 삭제할까요\?/)).toBeVisible();
    await waitFor(() => expect(within(dialog).getByRole('button', { name: '취소' })).toHaveFocus());
    await userEvent.click(within(dialog).getByRole('button', { name: '삭제' }));

    expect(await screen.findByText('전체 3 · 예정 3')).toBeVisible();
    const del = server.calls.find((c) => c.method === 'DELETE');
    expect(del?.path).toBe('/api/admin/studies/107/groups/1/meetings');
    expect((del?.body as { meetingIds: number[] }).meetingIds).toHaveLength(2);
  });

  it('끝난 스터디는 회차를 보기만 한다 — 회차 추가 · 체크박스 · 작업 바 · 칸이 없고, 규칙은 고친다', async () => {
    server = fakeServer({
      participants,
      meetings: [
        { id: 1, groupId: 1, type: 'KICKOFF', scheduledAt: '2026-01-01T11:30:00.000Z', title: '킥오프' },
        { id: 2, groupId: 1, type: 'REGULAR', scheduledAt: '2026-01-08T11:30:00.000Z', title: null },
        { id: 3, groupId: 1, type: 'REGULAR', scheduledAt: '2099-01-15T11:30:00.000Z', title: null },
      ],
      startTime: { 1: '20:30' },
      daysOfWeek: { 1: ['wed'] },
    });
    vi.stubGlobal('fetch', vi.fn(server.fetch));
    mount(vi.fn(), { ...detail, phase: 'CLOSED' });

    expect(await screen.findByText('전체 2 · 예정 1')).toBeVisible();
    expect(screen.queryByRole('button', { name: '회차 추가' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '삭제' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /2회차/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /2회차/ })).not.toBeInTheDocument();
    // 적은 제목이 하나도 없으면 빈 제목 열을 두지 않는다
    expect(screen.queryByRole('columnheader', { name: '제목' })).not.toBeInTheDocument();
    // 규칙과 스터디 시간은 서버가 막지 않는다
    expect(screen.getByRole('textbox', { name: '스터디 규칙' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '스터디 시간 수정' })).toBeVisible();
  });

  it('끝난 스터디는 시작 전 회차가 있어도 옮길지 묻지 않고 스터디 시간만 저장한다 — 서버가 옮기기를 409 로 막는다', async () => {
    server = fakeServer({
      participants,
      meetings: [{ id: 3, groupId: 1, type: 'REGULAR', scheduledAt: '2099-01-15T11:30:00.000Z', title: null }],
      startTime: { 1: '20:30' },
      daysOfWeek: { 1: ['wed'] },
    });
    vi.stubGlobal('fetch', vi.fn(server.fetch));
    mount(vi.fn(), { ...detail, phase: 'CLOSED' });

    await userEvent.click(await screen.findByRole('button', { name: '스터디 시간 수정' }));
    await setTime('스터디 시간', '21:00', within(screen.getByRole('dialog')));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '저장' }));

    expect(screen.queryByText('회차도 옮길까요?')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(server.calls.filter((c) => c.method === 'PATCH').at(-1)?.body).toMatchObject({
        startTime: '21:00',
        moveUpcomingMeetings: false,
      }),
    );
  });

  it('회차를 못 읽으면 서버 문구와 「다시 시도」가 보이고, 누르면 다시 읽는다', async () => {
    let fail = true;
    const base = server.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string | URL | Request, init?: RequestInit) =>
        fail && String(input).includes('/meetings')
          ? Promise.resolve(
              new Response(JSON.stringify({ code: 'INTERNAL', message: '서버 점검 중입니다.' }), {
                status: 500,
              }),
            )
          : base(input, init),
      ),
    );
    mount();

    expect(await screen.findByRole('alert')).toHaveTextContent('서버 점검 중입니다.');
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('아직 이 반의 스터디 시간이 없습니다.')).toBeVisible();
  });

  it('신청자 탭의 서버 반이 둘이면 반 칩이 서고, 발표자는 그 반 사람만 고른다', async () => {
    const twoGroups: ParticipantsResponse = {
      ...participants,
      groups: [
        { groupId: 1, name: '목요일반', isDefault: true, canDelete: false, ...NO_SCHEDULE },
        { groupId: 2, name: '금요일반', isDefault: false, canDelete: false, ...NO_SCHEDULE },
      ],
      participants: [participant(1, '김크루', 'ACTIVE'), { ...participant(2, '이크루', 'ACTIVE'), groupId: 2 }],
    };
    server = fakeServer({ participants: twoGroups });
    vi.stubGlobal('fetch', vi.fn(server.fetch));
    const onGroup = vi.fn();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <ScheduleTab detail={detail} groupId='' onGroup={onGroup} onDirtyChange={vi.fn()} guard={(go) => go()} />
      </QueryClientProvider>,
    );

    // 처음엔 첫 반(목요일반) — 고른 칩이 채워진다
    const thu = await screen.findByRole('button', { name: '목요일반' });
    expect(thu).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: '금요일반' }));
    expect(onGroup).toHaveBeenCalledWith('2');

    await setTimeAndAddMeetings();
    expect(server.calls.find((c) => c.method === 'POST')?.path).toBe('/api/admin/studies/107/groups/1/meetings');
    const p1 = screen.getByRole('combobox', { name: '1회차 발표자1' });
    await waitFor(() => expect(within(p1).getAllByRole('option')).toHaveLength(2));
    expect(within(p1).getByRole('option', { name: '김크루' })).toBeInTheDocument();
    expect(within(p1).queryByRole('option', { name: '이크루' })).not.toBeInTheDocument();
  });
});
