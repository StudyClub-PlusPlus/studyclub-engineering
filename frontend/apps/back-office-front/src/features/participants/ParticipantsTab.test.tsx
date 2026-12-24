import { toast } from '@studyclub/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

// 토스트는 DOM 이 아니라 호출로 확인한다 (Toaster 를 마운트하지 않는다).
vi.mock('@studyclub/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@studyclub/ui')>();
  return { ...actual, toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) };
});

import { ParticipantsTab } from '@/features/participants/ParticipantsTab';
import { participantKeys } from '@/features/participants/queries';
import type { ParticipantsResponse } from '@/features/participants/types';

/** 반별 스터디 시간을 정하지 않은 반 */
const NO_SCHEDULE = { daysOfWeek: [], startTime: null, timezone: 'Asia/Seoul' };

const memoryUrl = vi.hoisted(() => {
  let search = '';
  const listeners = new Set<() => void>();
  return {
    get: () => search,
    set: (value: string) => {
      search = value;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    push: vi.fn(),
  };
});
// 참여 가능 시간 표의 기준 시간대 = 백오피스 표시 시간대. 테스트에서 바꿔 본다
const displayZone = vi.hoisted(() => ({ value: 'Asia/Seoul' }));
vi.mock('@/lib/use-display-timezone', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/use-display-timezone')>()),
  useDisplayTimeZone: () => displayZone.value,
}));

vi.mock('next/navigation', async () => {
  const { useMemo, useSyncExternalStore } = await import('react');
  const router = { push: memoryUrl.push, replace: (url: string) => memoryUrl.set(url.split('?')[1] ?? '') };
  return {
    useRouter: () => router,
    usePathname: () => '/studies/20',
    useSearchParams: () => {
      const search = useSyncExternalStore(memoryUrl.subscribe, memoryUrl.get);
      return useMemo(() => new URLSearchParams(search), [search]);
    },
  };
});

const data: ParticipantsResponse = {
  studyId: 20,
  participantCount: 2,
  recruitmentCapacity: 10,
  ownerCaptain: null,
  captainCandidates: [],
  groups: [
    { groupId: 1, name: '기본반', isDefault: true, canDelete: false, ...NO_SCHEDULE },
    { groupId: 2, name: '목요일반', isDefault: false, canDelete: false, ...NO_SCHEDULE },
    { groupId: 3, name: '빈반', isDefault: false, canDelete: true, ...NO_SCHEDULE },
  ],
  participants: [
    {
      participantId: 41,
      accountId: 1,
      nickname: '한국크루',
      discordNickname: null,
      timeZone: 'Asia/Seoul',
      availableDays: ['mon', 'thu'],
      groupId: 1,
      participantRole: 'MEMBER',
      status: 'ACTIVE',
      captain: false,
      joinedAt: '2026-10-01T00:00:00Z',
    },
    {
      participantId: 42,
      accountId: 2,
      nickname: '북미캡틴',
      discordNickname: 'captain',
      timeZone: 'America/Vancouver',
      availableDays: ['mon'],
      groupId: 1,
      participantRole: 'LEADER',
      status: 'ACTIVE',
      captain: true,
      joinedAt: '2026-10-01T00:00:00Z',
    },
  ],
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
function mount(
  response = data,
  write: (url: string, init: RequestInit) => Promise<Response> = async () => reply({ participants: [] }),
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }),
  { club = false, status = 200 }: { club?: boolean; status?: number } = {},
) {
  const fetch = vi.fn((url: string, init: RequestInit) =>
    init.method ? write(url, init) : Promise.resolve(reply(response, status)),
  );
  vi.stubGlobal('fetch', fetch);
  render(
    <QueryClientProvider client={client}>
      <ParticipantsTab studyId={20} club={club} />
    </QueryClientProvider>,
  );
  return fetch;
}
const toastSuccessMock = vi.mocked(toast.success);
afterEach(() => {
  act(() => memoryUrl.set(''));
  memoryUrl.push.mockClear();
  toastSuccessMock.mockClear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** 시간대 필터 — 열고 그 줄을 누른다. 'all' 은 「전체 시간대」. */
async function pickZoneFilter(zone: string) {
  const place: Record<string, string> = {
    all: '전체 시간대',
    'Asia/Seoul': '한국 · 서울',
    'America/New_York': '미국 · 뉴욕',
    'America/Vancouver': '캐나다 · 밴쿠버',
    'America/Los_Angeles': '미국 · 로스앤젤레스',
  };
  await userEvent.click(screen.getByLabelText('시간대 필터'));
  await userEvent.click(screen.getByRole('option', { name: new RegExp(place[zone]!) }));
}
describe('참여자 반 편성', () => {
  it('백그라운드 재조회 중에도 반 편집을 유지하고 다른 스터디 캐시는 무효화하지 않는다', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const otherKey = participantKeys.list(99);
    client.setQueryData(otherKey, data);
    const fetch = mount(data, async () => reply({ participants: [] }), client);
    await screen.findByRole('combobox', { name: '한국크루 반' });
    let finish!: (response: Response) => void;
    fetch.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    let refreshed!: Promise<void>;
    act(() => {
      refreshed = client.invalidateQueries({ queryKey: participantKeys.list(20) });
    });
    await userEvent.selectOptions(screen.getByRole('combobox', { name: '한국크루 반' }), '2');
    expect(screen.getByRole('button', { name: /저장/ })).toBeEnabled();
    await act(async () => {
      finish(reply(data));
      await refreshed;
    });
    await userEvent.click(screen.getByRole('button', { name: /저장/ }));
    await waitFor(() => expect(toastSuccessMock).toHaveBeenCalledWith('저장되었습니다.'));
    expect(client.getQueryState(otherKey)?.isInvalidated).toBe(false);
  });
  it('서버 목록 순서 · 반 이름과 무관하게 서버가 기본으로 표시한 반에 「기본반」 배지를 표시한다', async () => {
    mount({
      ...data,
      groups: [...data.groups].reverse().map((g) => (g.isDefault ? { ...g, name: '수요일반' } : g)),
    });
    const badge = await screen.findByText('기본반');
    expect(badge.closest('.card')).toHaveTextContent('수요일반');
  });
  it('기본반 이름이 그대로 「기본반」이면 「기본반」 표시를 겹쳐 달지 않는다', async () => {
    mount();
    const groups = await screen.findByRole('region', { name: '반 편성' });
    expect(await within(groups).findAllByText('기본반', { exact: true })).toHaveLength(1);
  });

  it('반 삭제를 취소하면 요청하지 않는다', async () => {
    const fetch = mount();
    await userEvent.click(await screen.findByRole('button', { name: '빈반 삭제' }));
    // 묻는 말을 먼저, 알아야 할 사실을 뒤에 (POL-0011 §3.3)
    expect(screen.getByRole('dialog', { name: '반 삭제' })).toHaveTextContent(
      '이 반을 삭제하시겠습니까? 「빈반」에 연결된 회차도 삭제되며 되돌릴 수 없습니다.',
    );
    await userEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(fetch.mock.calls.filter(([, init]) => init.method)).toHaveLength(0);
  });

  it('오류 메시지의 HTTP 상태와 반 번호를 실패한 참여자로 오인하지 않는다', async () => {
    const response = structuredClone(data);
    response.participants[0]!.participantId = 500;
    response.participants[1]!.participantId = 7;
    mount(response, async () => reply({ errorMessage: '요청에 실패했습니다 (500), groupId 7' }, 500));
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: '한국크루 반' }), '2');
    await userEvent.click(screen.getByRole('button', { name: /저장/ }));
    await screen.findByRole('alert');
    expect(screen.queryByText('저장 실패')).not.toBeInTheDocument();
  });

  it('저장 충돌 후 재조회된 비활성 크루의 변경을 제거한다', async () => {
    const response = structuredClone(data);
    mount(response, async () => {
      response.participants[0]!.status = 'WITHDRAWN';
      return reply({ errorMessage: 'participantId 41: 참여 상태가 변경되었습니다.' }, 409);
    });
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: '한국크루 반' }), '2');
    await userEvent.click(screen.getByRole('button', { name: /저장/ }));
    await waitFor(() => expect(screen.getByRole('combobox', { name: '한국크루 반' })).toBeDisabled());
    expect(screen.getByRole('button', { name: /저장/ })).toBeDisabled();
    expect(screen.queryByRole('button', { name: '변경 취소' })).not.toBeInTheDocument();
  });

  it('필터 안 전체 선택과 해제가 다른 필터의 선택을 유지한다', async () => {
    mount();
    await userEvent.click(await screen.findByRole('checkbox', { name: '북미캡틴 선택' }));
    await pickZoneFilter('Asia/Seoul');
    expect(screen.queryByRole('button', { name: '선택 해제' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: '보이는 크루 전체 선택' }));
    await userEvent.click(screen.getByRole('checkbox', { name: '보이는 크루 전체 선택' }));
    await pickZoneFilter('all');
    expect(screen.getByRole('checkbox', { name: '북미캡틴 선택' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: '한국크루 선택' })).not.toBeChecked();
  });
  it('반 삭제 요청 중에는 삭제 대상 반으로 크루를 배정할 수 없다', async () => {
    let finish!: (response: Response) => void;
    mount(data, () => new Promise<Response>((resolve) => (finish = resolve)));
    await userEvent.click(await screen.findByRole('button', { name: '빈반 삭제' }));
    await userEvent.click(screen.getByRole('button', { name: '삭제' }));
    try {
      expect(screen.getByRole('combobox', { name: '한국크루 반' })).toBeDisabled();
      expect(screen.getByRole('checkbox', { name: '보이는 크루 전체 선택' })).toBeDisabled();
    } finally {
      await act(async () => finish(new Response(null, { status: 204 })));
    }
  });
  it.each(['배정', '반 생성', '반 삭제'])('%s 요청에서 권한이 회수되면 명단을 숨긴다', async (action) => {
    mount(data, async () => reply({ errorMessage: '권한이 없습니다.' }, 403));
    await screen.findByRole('combobox', { name: '한국크루 반' });
    if (action === '배정') {
      await userEvent.selectOptions(screen.getByRole('combobox', { name: '한국크루 반' }), '2');
      await userEvent.click(screen.getByRole('button', { name: /저장/ }));
    } else if (action === '반 생성') {
      await userEvent.click(screen.getByRole('button', { name: '반 추가' }));
      await userEvent.type(screen.getByRole('textbox', { name: '반 제목' }), '새반{Enter}');
    } else {
      await userEvent.click(screen.getByRole('button', { name: '빈반 삭제' }));
      await userEvent.click(screen.getByRole('button', { name: '삭제' }));
    }
    expect(await screen.findByRole('alert')).toHaveTextContent('이 스터디의 참여 명단을 볼 권한이 없습니다.');
    expect(screen.queryByRole('combobox', { name: '한국크루 반' })).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument();
  });
  it('명단을 처음 읽을 때 권한이 없으면(403) 「다시 시도」 없이 알린다', async () => {
    mount({ errorMessage: '권한이 없습니다.' } as never, undefined, undefined, { status: 403 });
    expect(await screen.findByRole('alert')).toHaveTextContent('이 스터디의 참여 명단을 볼 권한이 없습니다.');
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument();
  });
  it('명단을 못 읽은 서버 오류(500)는 「다시 시도」로 다시 읽는다', async () => {
    const fetch = mount({ errorMessage: '서버 오류가 발생했습니다.' } as never, undefined, undefined, { status: 500 });
    await userEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  });
  it('담당 캡틴이 맡는 일은 늘 펼쳐 두지 않고 「?」 안에 둔다', async () => {
    mount();
    const duty = '신청 폼 수정 · 참여 중단 · 사이트 일정 관리를 맡습니다. 참여하지 않아도 됩니다.';
    await userEvent.click(await screen.findByRole('button', { name: '담당 캡틴 설명' }));
    expect(await screen.findByText(duty)).toBeVisible();
  });
  it('서버 삭제 판정을 사용하고 기본반·신청한 캡틴·역할을 표시한다', async () => {
    mount();
    expect(await screen.findByRole('heading', { name: '참여 크루 2' })).toBeVisible();
    expect(screen.getByText('캡틴')).toBeVisible();
    expect(screen.getByRole('combobox', { name: '북미캡틴 역할' })).toHaveValue('LEADER');
    expect(screen.getByRole('combobox', { name: '한국크루 역할' })).toHaveValue('MEMBER');
    expect(screen.getByRole('button', { name: '기본반 삭제' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '목요일반 삭제' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '빈반 삭제' })).toBeEnabled();
    expect(screen.queryByText('승인')).not.toBeInTheDocument();
  });

  it('끝난 스터디의 완료 크루를 반 인원으로 세고, 반 · 역할은 고치지 못하게 잠근다', async () => {
    const response = structuredClone(data);
    for (const p of response.participants) p.status = 'COMPLETED';
    mount(response);

    expect(await screen.findByRole('heading', { name: '참여 크루 2' })).toBeVisible();
    const defaultGroup = screen.getByRole('button', { name: '기본반 수정' }).closest('.card') as HTMLElement;
    expect(within(defaultGroup).getByText('2명')).toBeVisible();
    expect(screen.getByRole('checkbox', { name: '한국크루 선택' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: '북미캡틴 선택' })).toBeDisabled();
  });

  it('변경을 모아 변경한 행만 한 요청으로 저장한다', async () => {
    const fetch = mount(data, async (_, init) => {
      const { changes } = JSON.parse(init.body as string);
      return reply({ participants: changes.map((c: object) => ({ ...c, participantRole: 'MEMBER' })) });
    });
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: '한국크루 반' }), '2');
    expect(fetch.mock.calls.filter(([, init]) => init.method)).toHaveLength(0);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: '북미캡틴 반' }), '3');
    await userEvent.click(screen.getByRole('button', { name: /저장/ }));
    await waitFor(() => expect(toastSuccessMock).toHaveBeenCalledWith('저장되었습니다.'));
    expect(fetch.mock.calls.filter(([, init]) => init.method)).toEqual([
      [
        expect.stringContaining('/studies/20/participants'),
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({
            changes: [
              { participantId: 41, groupId: 2 },
              { participantId: 42, groupId: 3 },
            ],
          }),
        }),
      ],
    ]);
  });

  it('행 역할 드롭다운 변경을 모았다가 저장 응답으로 화면을 맞춘다', async () => {
    const fetch = mount();
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: '한국크루 역할' }), 'LEADER');
    // 저장 뒤 재조회가 실패해도 PATCH 응답만으로 화면이 맞아야 한다
    fetch.mockImplementation(async (_, init) =>
      init.method
        ? reply({ participants: [{ participantId: 41, groupId: 1, participantRole: 'LEADER' }] })
        : reply({ errorMessage: '서버 오류가 발생했습니다.' }, 500),
    );
    expect(fetch.mock.calls.filter(([, init]) => init.method)).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: /저장/ }));
    await waitFor(() => expect(toastSuccessMock).toHaveBeenCalledWith('저장되었습니다.'));
    expect(fetch.mock.calls.filter(([, init]) => init.method)[0]?.[1]).toMatchObject({
      method: 'PATCH',
      body: JSON.stringify({ changes: [{ participantId: 41, participantRole: 'LEADER' }] }),
    });
    expect(screen.getByRole('combobox', { name: '한국크루 역할' })).toHaveValue('LEADER');
    expect(screen.getByRole('button', { name: /저장/ })).toBeDisabled();
  });

  it('고른 크루의 반과 역할을 이어서 일괄 변경하고 이미 같은 값인 칸은 보내지 않는다', async () => {
    const fetch = mount();
    await userEvent.click(await screen.findByRole('checkbox', { name: '보이는 크루 전체 선택' }));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: '바꿀 역할' }), 'LEADER');
    expect(screen.getByRole('combobox', { name: '바꿀 역할' })).toHaveValue('');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: '바꿀 반' }), '2');
    expect(screen.getByRole('combobox', { name: '한국크루 역할' })).toHaveValue('LEADER');
    await userEvent.click(screen.getByRole('button', { name: /저장/ }));
    await waitFor(() =>
      expect(JSON.parse(fetch.mock.calls.filter(([, init]) => init.method)[0]?.[1].body as string)).toEqual({
        changes: [
          { participantId: 41, participantRole: 'LEADER', groupId: 2 },
          { participantId: 42, groupId: 2 },
        ],
      }),
    );
  });

  it('역할 변경을 취소하거나 원래 역할로 되돌리면 저장할 것이 없다', async () => {
    mount();
    const role = await screen.findByRole('combobox', { name: '북미캡틴 역할' });
    await userEvent.selectOptions(role, 'MEMBER');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: '북미캡틴 반' }), '2');
    await userEvent.click(screen.getByRole('button', { name: '변경 취소' }));
    expect(role).toHaveValue('LEADER');
    expect(screen.getByRole('combobox', { name: '북미캡틴 반' })).toHaveValue('1');
    expect(screen.getByRole('button', { name: /저장/ })).toBeDisabled();
    await userEvent.selectOptions(role, 'MEMBER');
    expect(screen.getByRole('button', { name: /저장/ })).toBeEnabled();
    await userEvent.selectOptions(role, 'LEADER');
    expect(screen.getByRole('button', { name: /저장/ })).toBeDisabled();
  });

  it('필터에 숨은 선택 행은 일괄 변경하지 않는다', async () => {
    const fetch = mount();
    await userEvent.click(await screen.findByRole('checkbox', { name: '보이는 크루 전체 선택' }));
    await pickZoneFilter('Asia/Seoul');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: '바꿀 반' }), '2');
    await userEvent.click(screen.getByRole('button', { name: /저장/ }));
    await waitFor(() =>
      expect(fetch.mock.calls.filter(([, init]) => init.method)[0]?.[1].body).toBe(
        JSON.stringify({ changes: [{ participantId: 41, groupId: 2 }] }),
      ),
    );
  });

  it('저장 실패 시 입력을 유지하고 원래 반으로 되돌리면 저장을 잠근다', async () => {
    mount(data, async () => reply({ errorMessage: 'participantId 41: 참여 상태가 변경되었습니다.' }, 409));
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: '한국크루 반' }), '2');
    await userEvent.click(screen.getByRole('button', { name: /저장/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('41');
    expect(screen.getByText('저장 실패')).toBeVisible();
    expect(screen.getByRole('combobox', { name: '한국크루 반' })).toHaveValue('2');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: '한국크루 반' }), '1');
    expect(screen.getByRole('button', { name: /저장/ })).toBeDisabled();
  });

  it('제목 검증·중복 오류는 카드 안에 남기고 Esc로 닫는다', async () => {
    const fetch = mount(data, async () => reply({ errorMessage: '같은 이름의 반이 있습니다.' }, 409));
    await userEvent.click(await screen.findByRole('button', { name: '반 추가' }));
    const section = within(screen.getByRole('region', { name: '반 편성' }));
    await userEvent.click(section.getByRole('button', { name: '저장' }));
    expect(await screen.findByText('반 제목을 입력하세요.')).toBeVisible();
    await userEvent.type(screen.getByRole('textbox', { name: '반 제목' }), '새반{Enter}');
    expect(await screen.findByText('같은 이름의 반이 있습니다.')).toBeVisible();
    expect(fetch.mock.calls.filter(([, init]) => init.method)[0]?.[1]).toMatchObject({
      method: 'POST',
      body: '{"name":"새반"}',
    });
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('생성·제목 수정·삭제 후 서버 목록을 다시 표시한다', async () => {
    const response = structuredClone(data);
    const fetch = mount(response, async (url, init) => {
      if (init.method === 'POST') {
        response.groups.push({
          groupId: 4,
          name: JSON.parse(init.body as string).name,
          isDefault: false,
          canDelete: true,
          ...NO_SCHEDULE,
        });
        return reply({ groupId: 4, name: '새반' }, 201);
      }
      if (init.method === 'PATCH') {
        response.groups[3]!.name = JSON.parse(init.body as string).name;
        return reply({ groupId: 4, name: response.groups[3]!.name });
      }
      response.groups = response.groups.filter((group) => !url.endsWith(`/${group.groupId}`));
      return new Response(null, { status: 204 });
    });
    await userEvent.click(await screen.findByRole('button', { name: '반 추가' }));
    await userEvent.type(screen.getByRole('textbox', { name: '반 제목' }), '  새반  {Enter}');
    await userEvent.click(await screen.findByRole('button', { name: '새반 수정' }));
    await userEvent.clear(screen.getByRole('textbox', { name: '반 제목' }));
    await userEvent.type(screen.getByRole('textbox', { name: '반 제목' }), '금요일반{Enter}');
    await userEvent.click(await screen.findByRole('button', { name: '금요일반 삭제' }));
    await userEvent.click(screen.getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: '금요일반 삭제' })).not.toBeInTheDocument());
    expect(fetch.mock.calls.filter(([, init]) => init.method).map(([, init]) => init.method)).toEqual([
      'POST',
      'PATCH',
      'DELETE',
    ]);
    expect(fetch.mock.calls.find(([, init]) => init.method === 'POST')?.[1].body).toBe('{"name":"새반"}');
  });

  it('반 삭제가 409이면 서버 오류를 보여주고 명단을 갱신한다', async () => {
    const fetch = mount(data, async () => reply({ errorMessage: '출석 기록이 있는 반은 삭제할 수 없습니다.' }, 409));
    await userEvent.click(await screen.findByRole('button', { name: '빈반 삭제' }));
    await userEvent.click(screen.getByRole('button', { name: '삭제' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('출석 기록');
    expect(fetch.mock.calls.filter(([, init]) => !init.method).length).toBeGreaterThan(1);
  });

  it('반 필터는 「참여 크루」 제목 줄이 아니라 그 아래 줄에 둔다 — 시간대 필터만 제목 줄 오른쪽', async () => {
    mount();
    const titleRow = (await screen.findByRole('heading', { name: '참여 크루 2' })).parentElement!;
    expect(within(titleRow).getByLabelText('시간대 필터')).toBeVisible();
    expect(within(titleRow).queryByRole('combobox', { name: '반 필터' })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: '반 필터' })).toBeVisible();
  });

  it('고친 것이 있어도 작업 바의 저장 버튼 이름은 「저장」이다', async () => {
    mount();
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: '한국크루 반' }), '2');
    expect(screen.getByRole('button', { name: '저장' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /명 저장/ })).not.toBeInTheDocument();
  });

  it('명단을 고치면 반 추가 · 수정 · 삭제가 잠기고 이유를 설명으로 잇는다', async () => {
    mount();
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: '한국크루 반' }), '2');
    const add = screen.getByRole('button', { name: '반 추가' });
    expect(add).toBeDisabled();
    expect(add).toHaveAccessibleDescription('저장하지 않은 변경 있음');
    for (const edit of screen.getAllByRole('button', { name: / 수정$/ })) expect(edit).toBeDisabled();
    for (const remove of screen.getAllByRole('button', { name: / 삭제$/ })) expect(remove).toBeDisabled();
  });

  it('반 하나면 반 선택을 숨긴다', async () => {
    mount({ ...data, groups: [data.groups[0]!] });
    await screen.findByRole('heading', { name: '참여 크루 2' });
    expect(screen.queryByRole('combobox', { name: '한국크루 반' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: '바꿀 반' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: '반 필터' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('시간대 필터')).toBeVisible();
  });

  it('일부 선택 상태는 보이는 크루를 기준으로 표시하고 전체 선택·해제로 전환한다', async () => {
    mount();
    const all = await screen.findByRole('checkbox', { name: '보이는 크루 전체 선택' });
    await userEvent.click(screen.getByRole('checkbox', { name: '한국크루 선택' }));
    expect(all).toBePartiallyChecked();
    await pickZoneFilter('Asia/Seoul');
    expect(all).toBeChecked();
    expect(all).not.toBePartiallyChecked();
    await pickZoneFilter('all');
    expect(all).toBePartiallyChecked();
    await userEvent.click(all);
    expect(all).toBeChecked();
    expect(all).not.toBePartiallyChecked();
    await userEvent.click(all);
    expect(all).not.toBeChecked();
    expect(all).not.toBePartiallyChecked();
  });

  it('URL 필터를 복원하고 변경할 때 기존 쿼리를 보존한다', async () => {
    memoryUrl.set('tab=crew&tz=Asia%2FSeoul&group=1');
    mount();
    await screen.findByRole('combobox', { name: '한국크루 반' });
    expect(screen.queryByRole('combobox', { name: '북미캡틴 반' })).not.toBeInTheDocument();
    await pickZoneFilter('all');
    expect(memoryUrl.get()).toBe('tab=crew&group=1');
    expect(screen.getByRole('combobox', { name: '북미캡틴 반' })).toBeVisible();
    act(() => memoryUrl.set('tab=crew&tz=INVALID&group=999'));
    expect(screen.getByLabelText('시간대 필터')).toHaveTextContent('전체 시간대');
    expect(screen.getByRole('combobox', { name: '반 필터' })).toHaveValue('all');
  });

  it('참여 크루의 시간대를 국가·도시로 보여 주고 시간대로 거른다', async () => {
    memoryUrl.set('');
    mount({
      ...data,
      participants: [
        ...data.participants,
        {
          ...data.participants[0],
          participantId: 43,
          accountId: 3,
          nickname: '시간대없음',
          discordNickname: 'tz-none',
          timeZone: null,
        },
      ],
    });
    const table = within(await screen.findByRole('table'));
    expect(table.getByRole('columnheader', { name: '시간대' })).toBeVisible();
    expect(table.queryByRole('columnheader', { name: '지역' })).not.toBeInTheDocument();
    const cellOf = (nickname: string) => table.getByText(nickname).closest('tr')!;
    expect(within(cellOf('한국크루')).getByText('한국 · 서울')).toBeVisible();
    expect(within(cellOf('북미캡틴')).getByText('캐나다 · 밴쿠버')).toBeVisible();
    expect(within(cellOf('시간대없음')).getByText('미설정')).toBeVisible();

    await pickZoneFilter('America/Vancouver');
    expect(memoryUrl.get()).toBe('tz=America%2FVancouver');
    expect(table.queryByText('한국크루')).not.toBeInTheDocument();
    expect(table.getByText('북미캡틴')).toBeVisible();
  });

  it('링크 이동을 공통 모달로 확인하고 이 화면에 머물면 변경을 유지한다', async () => {
    mount();
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: '한국크루 반' }), '2');
    const link = document.createElement('a');
    link.href = '/studies';
    link.textContent = '목록으로';
    document.body.append(link);
    await userEvent.click(link);
    expect(screen.getByRole('dialog', { name: '저장하지 않은 변경이 있습니다' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: '이 화면에 머물기' }));
    expect(memoryUrl.push).not.toHaveBeenCalled();
    expect(screen.getByRole('combobox', { name: '한국크루 반' })).toHaveValue('2');
    await userEvent.click(link);
    await userEvent.click(screen.getByRole('button', { name: '저장하지 않고 나가기' }));
    expect(memoryUrl.push).toHaveBeenCalledWith('/studies');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    link.remove();
  });

  it('미저장 변경이 있으면 페이지 종료 경고를 등록하고 취소하면 해제한다', async () => {
    mount();
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: '한국크루 반' }), '2');
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: '변경 취소' }));
    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);
  });

  it('배정 변경 없이 반 제목을 저장하는 중에는 이동을 막지 않는다', async () => {
    let finish!: (response: Response) => void;
    mount(data, () => new Promise<Response>((resolve) => (finish = resolve)));
    await userEvent.click(await screen.findByRole('button', { name: '반 추가' }));
    await userEvent.type(screen.getByRole('textbox', { name: '반 제목' }), '새반{Enter}');
    try {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    } finally {
      await act(async () => finish(reply({ groupId: 4, name: '새반' }, 201)));
    }
  });

  it('배정 저장 중 링크를 누르면 모달을 띄우고 저장이 끝나야 이동할 수 있다', async () => {
    let finish!: (response: Response) => void;
    mount(data, () => new Promise<Response>((resolve) => (finish = resolve)));
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: '한국크루 반' }), '2');
    await userEvent.click(screen.getByRole('button', { name: /저장/ }));
    const link = document.createElement('a');
    link.href = '/studies';
    document.body.append(link);
    try {
      await userEvent.click(link);
      expect(screen.getByRole('dialog', { name: '저장하지 않은 변경이 있습니다' })).toBeVisible();
      expect(screen.getByRole('button', { name: '저장하지 않고 나가기' })).toBeDisabled();
    } finally {
      await act(async () => finish(reply({ participants: [{ participantId: 41, groupId: 2 }] })));
      link.remove();
    }
    await waitFor(() => expect(screen.getByRole('button', { name: '저장하지 않고 나가기' })).toBeEnabled());
  });
});

describe('참여 가능 시간', () => {
  afterEach(() => {
    displayZone.value = 'Asia/Seoul';
  });

  // 표는 처음에 접혀 있다(간단히 보기) — 칸을 보는 테스트는 펼치고 시작한다
  async function mountOpen(res: ParticipantsResponse) {
    mount(res);
    await userEvent.click(await screen.findByRole('button', { name: '표 펼치기' }));
  }

  const withDays: ParticipantsResponse = {
    ...data,
    participants: [
      ...data.participants,
      {
        ...data.participants[0]!,
        participantId: 43,
        accountId: 3,
        nickname: '신청서없음',
        availableDays: [],
      },
    ],
  };

  it('명단에 크루가 고른 현지 요일을 월 → 일 순서로 보이고, 없으면 「-」', async () => {
    mount({
      ...withDays,
      participants: withDays.participants.map((p) =>
        p.participantId === 41 ? { ...p, availableDays: ['thu', 'mon', 'sun'] } : p,
      ),
    });
    const table = within(await screen.findByRole('table'));
    expect(table.getByRole('columnheader', { name: '참여 가능 요일' })).toBeVisible();
    const col = table.getAllByRole('columnheader').findIndex((h) => h.textContent === '참여 가능 요일');
    const daysOf = (nickname: string) => table.getByText(nickname).closest('tr')!.querySelectorAll('td')[col];
    expect(daysOf('한국크루')).toHaveTextContent(/^월 · 목 · 일$/);
    expect(daysOf('북미캡틴')).toHaveTextContent(/^월$/);
    expect(daysOf('신청서없음')).toHaveTextContent(/^-$/);
  });

  it('응답에 availableDays 가 없으면 빈 요일로 읽는다', async () => {
    mount({
      ...data,
      participants: data.participants.map((p) =>
        Object.fromEntries(Object.entries(p).filter(([k]) => k !== 'availableDays')),
      ),
    } as unknown as ParticipantsResponse);
    const table = within(await screen.findByRole('table'));
    const col = table.getAllByRole('columnheader').findIndex((h) => h.textContent === '참여 가능 요일');
    expect(table.getByText('한국크루').closest('tr')!.querySelectorAll('td')[col]).toHaveTextContent(/^-$/);
  });

  it('크루 현지 요일을 기준 시간대로 옮겨 세고, 칸을 누르면 그 시각에 되는 크루만 명단에 남는다', async () => {
    await mountOpen(withDays);
    // 직장인 가정 — 고른 평일은 크루 현지 17 ~ 24시. KST 월 20시 = 밴쿠버 월요일 새벽 → 한국크루만.
    // KST 화 12시 = 밴쿠버 월요일 저녁 → 북미캡틴만. KST 월 12시는 한국크루 낮이라 아무도 없다
    const mon = await screen.findByRole('button', { name: '월 20시 KST · 1명' });
    expect(screen.getByRole('button', { name: '월 12시 KST · 0명' })).toBeVisible();
    expect(screen.getByRole('button', { name: '화 12시 KST · 1명' })).toBeVisible();
    // 요일이 없는 사람은 세지 않는다
    expect(within(screen.getByRole('heading', { name: /^참여 가능 시간/ })).getByText('2명')).toBeVisible();

    await userEvent.click(mon);
    expect(mon).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('월 20시 KST에 되는 크루 1명')).toBeVisible();
    const table = within(screen.getByRole('table'));
    expect(table.getByText('한국크루')).toBeVisible();
    expect(table.queryByText('북미캡틴')).not.toBeInTheDocument();
    expect(table.queryByText('신청서없음')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '시각 필터 풀기' }));
    expect(table.getByText('북미캡틴')).toBeVisible();
    expect(mon).toHaveAttribute('aria-pressed', 'false');
  });

  it('기준 시간대는 백오피스 표시 시간대를 따르고, 참여 가능 시간 표에 따로 고르는 칸은 없다', async () => {
    displayZone.value = 'America/Vancouver';
    await mountOpen(withDays);
    expect(screen.getByRole('grid', { name: '참여 가능 인원 · 시각 × 요일 (PCT)' })).toBeVisible();
    expect(screen.queryByRole('tablist', { name: '기준 시간대' })).not.toBeInTheDocument();
  });

  it('기준 시간대에 약칭이 없으면 도시 이름으로 적는다 — 반 편성안의 반 시간대와 같은 표기', async () => {
    displayZone.value = 'Australia/Sydney';
    await mountOpen(withDays);
    expect(screen.getByText('Sydney 기준')).toBeVisible();
    expect(screen.getByRole('grid', { name: '참여 가능 인원 · 시각 × 요일 (Sydney)' })).toBeVisible();
  });

  it('표기가 같은 시간대(뉴욕 · 토론토)는 칸 설명에서 한 번에 센다', async () => {
    const [korea, other] = data.participants as [
      ParticipantsResponse['participants'][number],
      ParticipantsResponse['participants'][number],
    ];
    await mountOpen({
      ...data,
      participants: [
        { ...korea, availableDays: ['sat'] },
        { ...other, timeZone: 'America/New_York', availableDays: ['sat'] },
        {
          ...other,
          participantId: 44,
          accountId: 4,
          nickname: '토론토크루',
          timeZone: 'America/Toronto',
          availableDays: ['sat'],
        },
      ],
    });
    // 토 23시 KST = 북미 동부 토요일 아침 — 주말은 종일이라 셋 다 된다
    expect(screen.getByRole('button', { name: '토 23시 KST · 3명 (ET 2 · KST 1)' })).toBeVisible();
  });

  it('크루 새벽 빼기를 끄면 크루 현지 새벽 칸도 센다', async () => {
    // 평일은 현지 17시부터라 새벽이 원래 빠진다 — 종일 되는 주말로 본다
    await mountOpen({
      ...withDays,
      participants: withDays.participants.map((p) => (p.participantId === 41 ? { ...p, availableDays: ['sat'] } : p)),
    });
    // 기준 시간대 0 ~ 6시 줄은 처음엔 숨기고, 「0~6시 줄 보기」로 펼친다
    expect(await screen.findByRole('button', { name: '토 7시 KST · 1명' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /^토 3시 KST/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('switch', { name: '0~6시 줄 보기' }));
    // KST 토 3시 — 한국크루 현지 새벽
    expect(screen.getByRole('button', { name: '토 3시 KST · 0명' })).toBeVisible();
    await userEvent.click(screen.getByRole('switch', { name: '크루 새벽 빼기' }));
    expect(screen.getByRole('button', { name: '토 3시 KST · 1명' })).toBeVisible();
  });

  it('가장 많이 되는 시간을 누르면 그 구간 내내 되는 크루만 남기고, 「명단에서 보기」로 명단에 간다', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    // 북미 시간대는 서머타임 규칙(Node 의 시간대 데이터 버전)에 따라 칸 경계가 달라진다 — 이 테스트는 둘 다 KST 로 둔다
    mount({
      ...withDays,
      participants: withDays.participants.map((p) =>
        p.participantId === 42 ? { ...p, timeZone: 'Asia/Seoul', availableDays: ['mon', 'tue'] } : p,
      ),
    });
    const best = within(await screen.findByRole('group', { name: '가장 많이 되는 시간' }));
    // 많이 되는 순 — 월은 둘, 화는 북미캡틴 하나
    const chips = best.getAllByRole('button');
    expect(chips[0]).toHaveTextContent('월 17~24시 KST · 2명');
    expect(chips[1]).toHaveTextContent('화 17~24시 KST · 1명');
    await userEvent.click(chips[1]!);
    expect(chips[1]).toHaveAttribute('aria-pressed', 'true');
    const table = within(screen.getByRole('table'));
    expect(table.getByText('북미캡틴')).toBeVisible();
    expect(table.queryByText('한국크루')).not.toBeInTheDocument();
    expect(screen.getByText('화 17~24시 KST에 되는 크루 1명')).toBeVisible();

    await userEvent.click(screen.getByRole('button', { name: '명단에서 보기' }));
    expect(scroll).toHaveBeenCalled();
  });

  it('표는 처음에 접혀 있고(간단히 보기), 펼치고 접을 수 있다 — 가장 많이 되는 시간은 늘 보인다', async () => {
    mount(withDays);
    const open = await screen.findByRole('button', { name: '표 펼치기' });
    expect(open).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('grid', { name: /^참여 가능 인원/ })).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: '가장 많이 되는 시간' })).toBeVisible();
    await userEvent.click(open);
    expect(screen.getByRole('grid', { name: /^참여 가능 인원/ })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: '표 접기' }));
    expect(screen.queryByRole('grid', { name: /^참여 가능 인원/ })).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: '가장 많이 되는 시간' })).toBeVisible();
  });

  it('반 · 시간대 필터를 바꾸면 고른 시각을 푼다', async () => {
    await mountOpen(withDays);
    await userEvent.click(await screen.findByRole('button', { name: '월 20시 KST · 1명' }));
    await pickZoneFilter('Asia/Seoul');
    expect(screen.queryByText(/에 되는 크루 \d+명/)).not.toBeInTheDocument();
  });

  it('시간대가 없는 크루는 KST 로 세고, 따로 알리지 않는다', async () => {
    await mountOpen({
      ...withDays,
      participants: withDays.participants.map((p) => (p.participantId === 42 ? { ...p, timeZone: null } : p)),
    });
    // 북미캡틴이 KST 월요일로 들어가 한국크루와 겹친다
    expect(await screen.findByRole('button', { name: '월 20시 KST · 2명' })).toBeVisible();
    expect(screen.queryByText(/시간대가 없는/)).not.toBeInTheDocument();
  });

  it('칸에 올리면 그 시각에 되는 크루 닉네임을 말풍선으로 보인다', async () => {
    await mountOpen(withDays);
    await userEvent.hover(await screen.findByRole('button', { name: '월 20시 KST · 1명' }));
    const tip = screen.getByRole('tooltip');
    expect(tip).toHaveTextContent('월 20시 KST · 1명');
    expect(tip).toHaveTextContent('한국크루');
    expect(tip).not.toHaveTextContent('북미캡틴');
  });
});

describe('담당 캡틴', () => {
  const captainCandidates = [
    { accountId: 5, nickname: '소라', onboarded: true },
    { accountId: 6, nickname: '민준', onboarded: true },
    { accountId: 7, nickname: 'account_0123456789ab', onboarded: false },
  ];

  const nicknames: Record<number, string> = { 5: '소라', 6: '민준' };
  /** 서버처럼 PATCH 가 성공하면 다음 GET 의 ownerCaptain 이 바뀐다. */
  function mountWithCaptains(write: (url: string, init: RequestInit) => Promise<Response>) {
    let owner = 5;
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      if (init.method) {
        const response = await write(url, init);
        if (response.ok) owner = (JSON.parse(String(init.body)) as { accountId: number }).accountId;
        return response;
      }
      return reply({ ...data, captainCandidates, ownerCaptain: { accountId: owner, nickname: nicknames[owner] } });
    });
    vi.stubGlobal('fetch', fetch);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <ParticipantsTab studyId={20} />
      </QueryClientProvider>,
    );
    return fetch;
  }
  async function ownerSelect() {
    const select = await screen.findByRole('combobox', { name: '담당 캡틴' });
    await waitFor(() => expect(select).toBeEnabled());
    return select;
  }

  it('캡틴 계정 중에서 고르면 바로 PATCH …/owner-captain 을 보내고, 저장 중에는 잠갔다가 새 값으로 바뀐다', async () => {
    let finish!: () => void;
    const fetch = mountWithCaptains(
      () =>
        new Promise<Response>((resolve) => {
          finish = () => resolve(reply({ studyId: 20, ownerCaptain: { accountId: 6, nickname: '민준' } }));
        }),
    );
    const select = await ownerSelect();
    expect(select).toHaveValue('5');

    await userEvent.selectOptions(select, '6');
    await waitFor(() => expect(select).toBeDisabled());
    expect(screen.getByRole('status')).toHaveTextContent('저장 중');
    const patch = fetch.mock.calls.find(([url, init]) => init.method === 'PATCH' && url.includes('/owner-captain'));
    expect(patch?.[1].body).toBe(JSON.stringify({ accountId: 6 }));

    await act(async () => finish());
    await waitFor(() => expect(toastSuccessMock).toHaveBeenCalledWith('담당 캡틴을 바꿨습니다.'));
    await waitFor(() => expect(select).toHaveValue('6'));
    expect(select).toBeEnabled();
  });

  it('캡틴이 아니게 된 사람을 고르면(409) 오류를 알리고 지금 값을 그대로 둔다', async () => {
    mountWithCaptains(async () =>
      reply({ errorCode: 'OWNER_CAPTAIN_NOT_ADMIN', errorMessage: '캡틴만 담당 캡틴이 될 수 있습니다.' }, 409),
    );
    const select = await ownerSelect();
    await userEvent.selectOptions(select, '6');
    await waitFor(() => expect(vi.mocked(toast.error)).toHaveBeenCalledWith('캡틴만 담당 캡틴이 될 수 있습니다.'));
    await waitFor(() => expect(select).toBeEnabled());
    expect(select).toHaveValue('5');
    expect(toastSuccessMock).not.toHaveBeenCalled();
  });

  it('후보는 닉네임 전체를 보이고, 온보딩 전 캡틴에는 「온보딩 전」을 붙인다', async () => {
    mountWithCaptains(async () => reply({}));
    const select = await ownerSelect();
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['소라', '민준', 'account_0123456789ab · 온보딩 전']);
  });

  it('같은 사람을 고르면 요청하지 않는다', async () => {
    const fetch = mountWithCaptains(async () => reply({}));
    const select = await ownerSelect();
    await userEvent.selectOptions(select, '5');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(fetch.mock.calls.filter(([, init]) => init.method)).toHaveLength(0);
    expect(select).toBeEnabled();
  });
});

describe('클럽 기수', () => {
  it('반 · 참여 가능 시간 · 반 · 역할 · 요일 열 · 선택 칸 없이 명단만 보인다', async () => {
    mount(data, undefined, undefined, { club: true });
    const table = await screen.findByRole('table');
    expect(within(table).getByText('한국크루')).toBeVisible();
    expect(screen.getByRole('combobox', { name: '담당 캡틴' })).toBeVisible();
    expect(screen.queryByRole('button', { name: '반 추가' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '반 편성안 만들기' })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: '가장 많이 되는 시간' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: '반 필터' })).not.toBeInTheDocument();
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).toEqual(['닉네임', '시간대', '디스코드 닉네임']);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '저장' })).not.toBeInTheDocument();
  });

  it('주소에 반 필터(?group=)가 남아 있어도 거르지 않는다 — 클럽에는 반 필터가 없다', async () => {
    act(() => memoryUrl.set('group=2'));
    mount(
      { ...data, participants: data.participants.map((p, i) => ({ ...p, groupId: i === 0 ? 2 : 1 })) },
      undefined,
      undefined,
      { club: true },
    );
    const table = await screen.findByRole('table');
    expect(within(table).getByText('한국크루')).toBeVisible();
    expect(within(table).getByText('북미캡틴')).toBeVisible();
  });
});
