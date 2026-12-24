import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@testing-library/jest-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AttendanceTab } from '@/features/attendance/AttendanceTab';
import type { Participant, ParticipantsResponse } from '@/features/participants/types';
import { fakeServer, type FakeMeeting } from '@/features/schedule/fake-server';
import type { ApiStudyDetail } from '@/features/studies/types';

/** 반별 스터디 시간을 정하지 않은 반 */
const NO_SCHEDULE = { daysOfWeek: [], startTime: null, timezone: 'Asia/Seoul' };

const detail = { id: 107, title: 'DDIA 2판', discordChannelUrl: null, driveUrl: null } as ApiStudyDetail;

const participant = (
  id: number,
  nickname: string,
  status: Participant['status'],
  discordNickname: string | null = null,
  participantRole: Participant['participantRole'] = 'MEMBER',
): Participant => ({
  participantId: id,
  accountId: id,
  availableDays: [],
  nickname,
  discordNickname,
  timeZone: 'Asia/Seoul',
  groupId: 1,
  participantRole,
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
    participant(1, '김크루', 'ACTIVE', 'kim_dev'),
    participant(2, '이크루', 'ACTIVE', null, 'LEADER'),
    participant(3, '박중단', 'WITHDRAWN'),
  ],
};

/** 킥오프 · 지난 1회차 · 아직 오지 않은 2회차(발표자 김크루). */
const seeded: FakeMeeting[] = [
  { id: 10, groupId: 1, type: 'KICKOFF', scheduledAt: '2026-01-01T11:00:00.000Z', title: '킥오프' },
  { id: 11, groupId: 1, scheduledAt: '2026-01-08T11:00:00.000Z' },
  { id: 12, groupId: 1, scheduledAt: '2099-01-08T11:00:00.000Z', presenter1: 1 },
];

let server: ReturnType<typeof fakeServer>;

function seedMeetings() {
  server.state.meetings = structuredClone(seeded);
}

function mount() {
  const onDirtyChange = vi.fn();
  const onAddMeeting = vi.fn();
  const onZone = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AttendanceTab
        detail={detail}
        groupId=''
        onGroup={vi.fn()}
        onDirtyChange={onDirtyChange}
        guard={(go) => go()}
        zone='Asia/Seoul'
        onGoCrew={vi.fn()}
        onAddMeeting={onAddMeeting}
      />
    </QueryClientProvider>,
  );
  return { onDirtyChange, onAddMeeting, onZone };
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

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage());
  // 박중단은 지난해에 참여를 중단했다 — 명부 조회(includeWithdrawn=true)에 흐린 줄로 온다
  server = fakeServer({ participants, leftAt: { 3: '2025-12-01T00:00:00.000Z' } });
  vi.stubGlobal('fetch', vi.fn(server.fetch));
});
afterEach(() => vi.unstubAllGlobals());

/** 출석부에서 그 사람의 줄. */
async function rowOf(name: string) {
  // 명단은 신청 결과 응답이 온 뒤에 채워진다
  const row = (await screen.findByTitle(name)).closest('tr');
  if (!row) throw new Error(`${name} 줄이 없다`);
  return row;
}

/** 줄의 출석 칸 — 킥오프 · 1회 · 2회 순. 칸 이름은 「김크루 1회 출석」 처럼 누구의 몇 회인지로 시작한다. */
function cellsOf(row: HTMLElement) {
  return within(row).getAllByRole('button', { name: / (킥오프|\d+회) (미체크|출석|지각|결석|휴가)/ });
}

describe('출석 탭', () => {
  it('회차가 없는 반은 일정 탭으로 보낸다 — 스터디 시간이 없으면 스터디 시간부터. 버튼이 할 일을 말해 둘째 줄 안내는 없다', async () => {
    const { onAddMeeting } = mount();
    const title = await screen.findByText('이 반은 아직 스터디 시간이 없습니다.');
    expect(title).toBeVisible();
    expect(title.parentElement?.querySelectorAll('p')).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: '스터디 시간 정하기' }));
    expect(onAddMeeting).toHaveBeenCalled();
  });

  it('킥오프만 있는 반은 안내 대신 출석부를 보인다 — 킥오프 출석은 반 출석부에서 적는다(일정 탭과 다르다)', async () => {
    // 킥오프는 스터디에 하나라 서버가 반마다 붙여 준다 — 스터디 시간도 정규 회차도 없는 반에도 킥오프 열이 온다
    server.state.meetings = [structuredClone(seeded[0])];
    mount();
    const kim = await rowOf('김크루');
    expect(screen.queryByText('이 반은 아직 스터디 시간이 없습니다.')).not.toBeInTheDocument();
    expect(cellsOf(kim)).toHaveLength(1);

    await userEvent.click(cellsOf(kim)[0]);
    await userEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(server.calls.find((c) => c.method === 'POST')?.body).toEqual({
        studyGroupId: 1,
        updates: [{ meetingId: 10, participantId: 1, status: 'PRESENT' }],
        withdrawals: [],
      }),
    );
  });

  it('출석 명부의 사람이 줄(중단한 사람은 맨 아래), 그 반 회차가 열이다 — 발표 횟수는 일정의 발표자에서 센다', async () => {
    seedMeetings();
    mount();

    const kim = await rowOf('김크루');
    expect(server.calls.some((c) => c.path === '/api/admin/studies/107/attendances')).toBe(true);
    const park = await rowOf('박중단');
    expect(within(park).getByText('참여 중단')).toBeInTheDocument();
    expect(within(park).queryByRole('checkbox')).not.toBeInTheDocument();
    // 넓은 화면은 옆 열(가리키면 전체), 휴대폰은 닉네임 아래
    expect(within(kim).getByTitle('kim_dev')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /킥오프/ })).toBeVisible();
    expect(screen.getByRole('columnheader', { name: /2회/ })).toBeVisible();
    // 2회차 발표자 — 발표 횟수 1, 칸에 발표 표시
    expect(within(kim).getByText('1')).toBeVisible();
    // 칸 이름은 누구의 몇 회인지 + 상태 — 스크린리더는 칸만 따로 읽는다
    expect(cellsOf(kim)[2]).toHaveAccessibleName('김크루 2회 미체크 · 발표');
  });

  it('제목은 「출석 · 전체 N」만이다 — 「?」 설명은 제목 밖에 둬 제목 이름에 섞이지 않는다', async () => {
    seedMeetings();
    mount();
    await rowOf('김크루');
    await userEvent.click(screen.getByRole('button', { name: '발표 표시 설명' }));
    expect(screen.getByText('칸 왼쪽 위 마이크 = 그 회차 발표자')).toBeVisible();
    expect(screen.getByRole('heading', { level: 2, name: '출석 전체 3' })).toBeInTheDocument();
  });

  it('변경 취소는 고친 칸과 함께 고른 사람도 푼다', async () => {
    seedMeetings();
    mount();
    await userEvent.click(cellsOf(await rowOf('김크루'))[1]);
    await userEvent.click(screen.getByRole('checkbox', { name: '김크루 선택' }));
    await userEvent.click(screen.getByRole('button', { name: '변경 취소' }));
    expect(screen.getByRole('checkbox', { name: '김크루 선택' })).not.toBeChecked();
    expect(screen.getByRole('region', { name: '표 작업' })).toHaveTextContent(/^0명 선택/);
    expect(cellsOf(await rowOf('김크루'))[1]).toHaveAccessibleName('김크루 1회 미체크');
  });

  it('회차 표에는 헤더와 별도인 시간대 선택기가 없다', async () => {
    seedMeetings();
    mount();
    await rowOf('김크루');
    expect(screen.queryByRole('button', { name: /회차 표시 시간대/ })).not.toBeInTheDocument();
  });

  it('칸을 누르면 상태가 돌고, 출석률은 정규 회차만 센다 — 저장하면 남는다', async () => {
    seedMeetings();
    const { onDirtyChange } = mount();
    const kim = await rowOf('김크루');
    const [kickoff, first] = cellsOf(kim);

    // 킥오프는 출석률에 넣지 않는다
    await userEvent.click(kickoff);
    expect(kickoff).toHaveAccessibleName('김크루 킥오프 출석 · 저장되지 않음');
    expect(within(kim).queryByText('100%')).not.toBeInTheDocument();

    await userEvent.click(first); // 출석
    await userEvent.click(first); // 지각
    expect(first).toHaveAccessibleName('김크루 1회 지각 · 저장되지 않음');
    expect(within(kim).getByText('50%')).toBeVisible();
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    await userEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
    await waitFor(async () => expect(cellsOf(await rowOf('김크루'))[1]).toHaveAccessibleName('김크루 1회 지각'));
    // 바뀐 칸만 한 요청에 — 상태는 대문자
    const post = server.calls.find((c) => c.method === 'POST');
    expect(post?.path).toBe('/api/admin/studies/107/attendances');
    expect(post?.body).toEqual({
      studyGroupId: 1,
      updates: [
        { meetingId: 10, participantId: 1, status: 'PRESENT' },
        { meetingId: 11, participantId: 1, status: 'LATE' },
      ],
      withdrawals: [],
    });
  });

  it('고른 사람의 한 회차를 한 번에 바꾼다 — 고르기 전에는 잠겨 있다', async () => {
    seedMeetings();
    mount();
    await rowOf('김크루');

    expect(screen.getByRole('combobox', { name: '바꿀 출석 상태' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '참여 중단' })).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: '전체 선택' }));
    expect(screen.getByText('2명 선택')).toBeVisible();

    await userEvent.selectOptions(screen.getByRole('combobox', { name: '바꿀 회차' }), '1회 · 1/08');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: '바꿀 출석 상태' }), '결석');
    expect(cellsOf(await rowOf('김크루'))[1]).toHaveAccessibleName('김크루 1회 결석 · 저장되지 않음');
    expect(cellsOf(await rowOf('이크루'))[1]).toHaveAccessibleName('이크루 1회 결석 · 저장되지 않음');
  });

  it('참여 중단은 확인 창을 거쳐 저장되고, 뒤 회차는 비고 그 회차 발표자에서 빠진다', async () => {
    seedMeetings();
    mount();
    await rowOf('김크루');

    await userEvent.click(screen.getByRole('checkbox', { name: '김크루 선택' }));
    await userEvent.click(screen.getByRole('button', { name: '참여 중단' }));
    expect(screen.getByText('중단 예정 1명')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: '저장' }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('김크루 님의 참여를 중단하고 저장할까요?')).toBeVisible();
    await waitFor(() => expect(within(dialog).getByRole('button', { name: '취소' })).toHaveFocus());
    await userEvent.click(within(dialog).getByRole('button', { name: '저장' }));

    expect(server.calls.find((c) => c.method === 'POST')?.body).toEqual({
      studyGroupId: 1,
      updates: [],
      withdrawals: [1],
    });
    // 저장되면 창이 닫히고, 결과는 표가 말한다
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(async () => expect(within(await rowOf('김크루')).getByText('참여 중단')).toBeInTheDocument());
    const kim = await rowOf('김크루');
    expect(within(kim).queryByRole('checkbox')).not.toBeInTheDocument();
    // 지난 회차 칸은 남고, 아직 오지 않은 2회차는 「-」 — 서버가 그 회차 발표자에서도 뺐다
    expect(cellsOf(kim)).toHaveLength(2);
    expect(server.state.meetings.find((m) => m.id === 12)?.presenter1).toBeNull();
  });

  it('네비게이터는 역할 칩이 붙고, 고른 사람에 섞이면 참여 중단이 잠긴다 — 신청자 탭에서 권한을 회수한 뒤 중단한다', async () => {
    seedMeetings();
    mount();
    const lee = await rowOf('이크루');
    expect(within(lee).getByText('네비게이터')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('checkbox', { name: '김크루 선택' }));
    expect(screen.getByRole('button', { name: '참여 중단' })).toBeEnabled();
    await userEvent.click(screen.getByRole('checkbox', { name: '이크루 선택' }));
    expect(screen.getByRole('button', { name: '참여 중단' })).toBeDisabled();
    // 콘솔을 보는 사람이 캡틴이다 — 「캡틴에게 문의」가 아니라 다음 할 일을 말한다 (2026-10-24 확인 · POL-0011 §3.4)
    expect(screen.getByText('네비게이터는 신청자 탭에서 크루로 바꾼 뒤 참여 중단하세요.')).toBeVisible();
    expect(screen.getByRole('combobox', { name: '바꿀 출석 상태' })).toBeEnabled();
  });

  it('일괄 변경 기본 회차는 연 때 시작한 가장 최근 회차 — 고르는 도중 회차가 시작해도 그대로, 선택을 풀고 다시 고르면 그때 기준', async () => {
    // Date 만 멈춘다 — 타이머까지 멈추면 React Query · userEvent 가 기다린다
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const opened = Date.parse('2030-01-08T11:30:00.000Z');
      vi.setSystemTime(opened);
      server.state.meetings = [
        { id: 10, groupId: 1, type: 'KICKOFF', scheduledAt: '2029-12-25T11:00:00.000Z', title: '킥오프' },
        { id: 11, groupId: 1, scheduledAt: '2030-01-01T11:00:00.000Z' },
        // 연 뒤 한 시간 뒤에 시작하는 회차
        { id: 12, groupId: 1, scheduledAt: '2030-01-08T12:30:00.000Z' },
      ];
      mount();
      await rowOf('김크루');
      const column = screen.getByRole('combobox', { name: '바꿀 회차' });
      expect(column).toHaveValue('11');

      await userEvent.click(screen.getByRole('checkbox', { name: '김크루 선택' }));
      vi.setSystemTime(opened + 2 * 3_600_000);
      await userEvent.click(screen.getByRole('checkbox', { name: '이크루 선택' }));
      expect(column).toHaveValue('11');

      await userEvent.click(screen.getByRole('button', { name: '선택 해제' }));
      await userEvent.click(screen.getByRole('checkbox', { name: '김크루 선택' }));
      expect(column).toHaveValue('12');
    } finally {
      vi.useRealTimers();
    }
  });

  it('중단 예정 줄은 체크박스가 없고 전체 선택에 들지 않는다 — 그 줄의 칸은 하나씩 고친다', async () => {
    seedMeetings();
    mount();
    await rowOf('김크루');
    await userEvent.click(screen.getByRole('checkbox', { name: '김크루 선택' }));
    await userEvent.click(screen.getByRole('button', { name: '참여 중단' }));

    const kim = await rowOf('김크루');
    expect(within(kim).queryByRole('checkbox')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: '전체 선택' }));
    expect(screen.getByText('1명 선택')).toBeVisible();
    await userEvent.click(cellsOf(kim)[1]);
    expect(cellsOf(kim)[1]).toHaveAccessibleName('김크루 1회 출석 · 저장되지 않음');
  });

  it('닉네임이 겹치면 체크박스 · 확인 창 이름에 디스코드 닉네임을 붙인다 — 표 칸에는 닉네임만', async () => {
    seedMeetings();
    server.state.participants.participants.push(participant(4, '김크루', 'ACTIVE', 'kim_pm'));
    mount();
    await screen.findAllByTitle('김크루');

    expect(screen.getByRole('checkbox', { name: '김크루 (kim_dev) 선택' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: '김크루 (kim_pm) 선택' }));
    await userEvent.click(screen.getByRole('button', { name: '참여 중단' }));
    await userEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(
      within(screen.getByRole('dialog')).getByText('김크루 (kim_pm) 님의 참여를 중단하고 저장할까요?'),
    ).toBeVisible();
  });

  it('저장하는 동안 확인 창은 열린 채 잠기고, 실패하면 창 · 고친 칸 · 중단 예정을 그대로 두고 그 자리에서 알린다', async () => {
    seedMeetings();
    let release: (r: Response) => void = () => {};
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string | URL | Request, init?: RequestInit) =>
        init?.method === 'POST' ? new Promise<Response>((r) => (release = r)) : server.fetch(input, init),
      ),
    );
    mount();
    const kim = await rowOf('김크루');
    await userEvent.click(cellsOf(kim)[1]);
    await userEvent.click(screen.getByRole('checkbox', { name: '김크루 선택' }));
    await userEvent.click(screen.getByRole('button', { name: '참여 중단' }));
    await userEvent.click(screen.getByRole('button', { name: '저장' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: '저장' }));

    // 저장 중 — 창이 남고 취소는 잠긴다. 창 뒤 표도 잠긴다(창이 표를 가려 접근성 트리에서 빠지므로 hidden 까지 찾는다)
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '취소' })).toBeDisabled();
    const lee = await rowOf('이크루');
    expect(within(lee).getByRole('button', { hidden: true, name: '이크루 1회 미체크' })).toBeDisabled();
    expect(within(lee).getByRole('checkbox', { hidden: true, name: '이크루 선택' })).toBeDisabled();

    release(new Response(JSON.stringify({ errorCode: 'INTERNAL', errorMessage: '서버 오류' }), { status: 500 }));
    expect(await within(dialog).findByText('저장하지 못했습니다. 다시 시도하세요.')).toBeVisible();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: '취소' }));
    expect(screen.getByText('중단 예정 1명')).toBeVisible();
    expect(cellsOf(await rowOf('김크루'))[1]).toHaveAccessibleName('김크루 1회 출석 · 저장되지 않음');
  });

  it('저장이 실패하면 출석부를 다시 읽지 않는다 — 그 사이 다른 곳에서 바뀐 출석이 있어도 고친 칸이 남는다', async () => {
    seedMeetings();
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string | URL | Request, init?: RequestInit) => {
        if (init?.method !== 'POST') return server.fetch(input, init);
        // 저장은 전부 아니면 전무다(attendance 스펙 「배치 전체를 하나의 트랜잭션」) — 실패하면 서버 값은 그대로다.
        // 그 사이 디스코드 자동 출석이 이크루 1회를 찍었다
        server.state.attendance['2:11'] = 'PRESENT';
        return Promise.resolve(
          new Response(JSON.stringify({ errorCode: 'INTERNAL', errorMessage: '서버 오류' }), { status: 500 }),
        );
      }),
    );
    mount();
    await userEvent.click(cellsOf(await rowOf('김크루'))[1]);
    await userEvent.click(screen.getByRole('button', { name: '저장' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('저장하지 못했습니다. 다시 시도하세요.');
    // 다시 읽기가 끝날 틈을 준다 — 다시 읽었다면 출석부가 새 값으로 열려 고친 칸이 사라진다
    await new Promise((r) => setTimeout(r, 50));
    expect(server.calls.filter((c) => c.method === 'GET' && c.path.endsWith('/attendances'))).toHaveLength(1);
    expect(cellsOf(await rowOf('김크루'))[1]).toHaveAccessibleName('김크루 1회 출석 · 저장되지 않음');
  });

  it('서버가 거절하면(4xx) 그 이유를 작업 바에 보인다 — 칸을 다시 고치면 걷힌다', async () => {
    seedMeetings();
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string | URL | Request, init?: RequestInit) =>
        init?.method === 'POST'
          ? Promise.resolve(
              new Response(JSON.stringify({ errorCode: 'FORBIDDEN', errorMessage: '권한이 없습니다.' }), {
                status: 403,
              }),
            )
          : server.fetch(input, init),
      ),
    );
    mount();
    const kim = await rowOf('김크루');
    await userEvent.click(cellsOf(kim)[1]);
    await userEvent.click(screen.getByRole('button', { name: '저장' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('권한이 없습니다.');
    expect(cellsOf(await rowOf('김크루'))[1]).toHaveAccessibleName('김크루 1회 출석 · 저장되지 않음');
    await userEvent.click(cellsOf(await rowOf('김크루'))[1]);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('이유 없는 4xx(서버 앞단의 거절 등)는 상태 코드 문구 대신 일반 실패 문구를 보인다', async () => {
    seedMeetings();
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string | URL | Request, init?: RequestInit) =>
        init?.method === 'POST'
          ? Promise.resolve(new Response('<html>413 Request Entity Too Large</html>', { status: 413 }))
          : server.fetch(input, init),
      ),
    );
    mount();
    await userEvent.click(cellsOf(await rowOf('김크루'))[1]);
    await userEvent.click(screen.getByRole('button', { name: '저장' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('저장하지 못했습니다. 다시 시도하세요.');
    expect(screen.queryByText(/요청에 실패했습니다/)).not.toBeInTheDocument();
  });

  it('끝난 스터디의 참여자를 고르면 참여 중단이 잠긴다 — 출석 일괄 변경은 된다', async () => {
    seedMeetings();
    for (const p of server.state.participants.participants) if (p.status === 'ACTIVE') p.status = 'COMPLETED';
    mount();
    await rowOf('김크루');
    await userEvent.click(screen.getByRole('checkbox', { name: '김크루 선택' }));
    expect(screen.getByRole('button', { name: '참여 중단' })).toBeDisabled();
    expect(screen.getByText('끝난 스터디에서는 참여 중단할 수 없습니다.')).toBeVisible();
    expect(screen.getByRole('combobox', { name: '바꿀 출석 상태' })).toBeEnabled();
  });

  it('출석부를 못 읽으면 실패와 다시 시도를 보인다 — 네트워크 오류 문구를 그대로 보이지 않는다', async () => {
    seedMeetings();
    let down = true;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string | URL | Request, init?: RequestInit) => {
        const path = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
          .pathname;
        if (down && path.endsWith('/meetings')) return Promise.reject(new TypeError('Failed to fetch'));
        return server.fetch(input, init);
      }),
    );
    mount();
    expect(await screen.findByText('출석부를 불러오지 못했습니다.')).toBeVisible();
    expect(screen.queryByText('Failed to fetch')).not.toBeInTheDocument();
    down = false;
    // 다시 받는 동안은 「다시 시도」 대신 불러오는 중 카드가 선다 — 두 번 눌러 두 번 부르지 않는다
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const passthrough = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      await gate;
      return passthrough(input, init);
    });
    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(screen.getByRole('status')).toHaveTextContent('출석부를 불러오는 중입니다.');
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument();
    release();
    expect(await rowOf('김크루')).toBeInTheDocument();
  });

  it('이유 없는 4xx 로 못 읽으면 상태 코드 문구 대신 「출석부를 불러오지 못했습니다.」', async () => {
    seedMeetings();
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string | URL | Request, init?: RequestInit) => {
        const path = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
          .pathname;
        if (path.endsWith('/meetings')) return Promise.resolve(new Response('', { status: 404 }));
        return server.fetch(input, init);
      }),
    );
    mount();
    expect(await screen.findByText('출석부를 불러오지 못했습니다.')).toBeVisible();
    expect(screen.queryByText(/요청에 실패했습니다/)).not.toBeInTheDocument();
  });
});
