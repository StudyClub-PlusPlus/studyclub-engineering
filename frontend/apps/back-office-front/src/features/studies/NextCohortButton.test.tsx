import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NextCohortButton } from '@/features/studies/NextCohortButton';
import { nextCohortDates } from '@/features/studies/NextCohortDialog';
import type { ApiStudyDetail } from '@/features/studies/types';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

/** 12월 기수 — 한국 시간 12월 1일 0시에 시작한다. */
const cohort = (patch: Partial<ApiStudyDetail> = {}) =>
  ({
    id: 3,
    programTitle: '얼리버드',
    studyKind: 'CLUB',
    status: 'OPEN',
    phase: 'ONGOING',
    capacity: 20,
    canCreateNextCohort: true,
    startAt: '2026-11-30T15:00:00Z',
    endAt: '2026-12-31T15:00:00Z',
    ...patch,
  }) as ApiStudyDetail;

const participant = (accountId: number, nickname: string, status: string) => ({
  participantId: accountId,
  accountId,
  nickname,
  discordNickname: null,
  timeZone: null,
  groupId: 1,
  captain: false,
  participantRole: 'MEMBER',
  status,
  joinedAt: '2026-12-01T00:00:00Z',
});

const roster = {
  studyId: 3,
  participantCount: 3,
  recruitmentCapacity: 20,
  ownerCaptain: null,
  captainCandidates: [],
  groups: [],
  participants: [
    participant(1, '바다', 'ACTIVE'),
    participant(2, '노을', 'COMPLETED'),
    participant(3, '구름', 'WITHDRAWN'),
  ],
};

function renderButton(detail: ApiStudyDetail, onGoAttendance = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <NextCohortButton detail={detail} onGoAttendance={onGoAttendance} />
    </QueryClientProvider>,
  );
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => {
  vi.restoreAllMocks();
  push.mockClear();
});

describe('클럽 「다음 달 기수 만들기」 (ST-021)', () => {
  it('기간은 다음 달 1일~말일, 모집 마감은 이번 달 말일 — 달은 시작 시각을 한국 시간으로 읽는다', () => {
    // UTC 로는 11월 30일이지만 한국 시간으로 12월 기수다
    expect(nextCohortDates('2026-11-30T15:00:00Z')).toEqual({
      start: '2027/1/1(금)',
      end: '2027/1/31(일)',
      deadline: '2026/12/31(목)',
    });
    expect(nextCohortDates('2027-12-31T15:00:00Z').end).toBe('2028/2/29(화)');
  });

  it('버튼은 서버 판정 canCreateNextCohort 를 따른다', () => {
    // 스터디에는 없다
    let view = renderButton(cohort({ studyKind: 'STUDY', canCreateNextCohort: false }));
    expect(view.container).toBeEmptyDOMElement();
    view.unmount();

    // 진행 중이 아닌 클럽 기수(작성 중 · 시작 전 · 종료)에도 없다
    view = renderButton(cohort({ status: 'ENDED', phase: 'CLOSED', canCreateNextCohort: false }));
    expect(view.container).toBeEmptyDOMElement();
    view.unmount();

    // 진행 중인데 만들 수 없으면 다음 달 기수가 이미 있다
    view = renderButton(cohort({ canCreateNextCohort: false }));
    expect(screen.getByRole('button', { name: '다음 달 기수 만듦' })).toBeDisabled();
    view.unmount();

    renderButton(cohort());
    expect(screen.getByRole('button', { name: '다음 달 기수 만들기' })).toBeEnabled();
  });

  it('이어서 참여할 사람을 보이고, 그보다 작은 정원은 막고, 정원만 보낸다', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (_input, init) =>
        init?.method === 'POST' ? json({ studyId: 10, carried: 2 }, 201) : json(roster),
      );
    const user = userEvent.setup();
    renderButton(cohort());
    await user.click(screen.getByRole('button', { name: '다음 달 기수 만들기' }));

    // 참여 중 · 완료만 넘어간다 — 참여 중단한 구름은 없다
    expect(await screen.findByText('바다 · 노을')).toBeInTheDocument();
    expect(screen.getByText('2027/1/1(금) ~ 2027/1/31(일)')).toBeInTheDocument();
    const capacity = screen.getByLabelText('정원');
    expect(capacity).toHaveValue('20');

    await user.clear(capacity);
    await user.type(capacity, '1');
    expect(screen.getByText('이어서 참여하는 2명보다 작을 수 없습니다.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '미공개로 만들기' })).toBeDisabled();

    await user.clear(capacity);
    await user.type(capacity, '25');
    await user.click(screen.getByRole('button', { name: '미공개로 만들기' }));

    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(String(post[0])).toContain('/api/admin/studies/3/next-cohort');
    expect(JSON.parse(String(post[1]!.body))).toEqual({ capacity: 25 });
    expect(push).toHaveBeenCalledWith('/studies/10');
  });

  it('정원을 비우면 제한 없음 — 빈 객체를 보낸다 (본문이 없으면 400)', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (_input, init) =>
        init?.method === 'POST' ? json({ studyId: 10, carried: 2 }, 201) : json(roster),
      );
    const user = userEvent.setup();
    renderButton(cohort({ capacity: null }));
    await user.click(screen.getByRole('button', { name: '다음 달 기수 만들기' }));
    await screen.findByText('바다 · 노을');
    await user.click(screen.getByRole('button', { name: '미공개로 만들기' }));

    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(String(post[1]!.body)).toBe('{}');
  });

  it('그 사이 다음 달 기수가 생겼으면(409) 서버 문구를 보이고 창을 닫지 않는다', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) =>
      init?.method === 'POST'
        ? json({ errorCode: 'CONFLICT', errorMessage: '다음 달 기수가 이미 있습니다.' }, 409)
        : json(roster),
    );
    const user = userEvent.setup();
    renderButton(cohort());
    await user.click(screen.getByRole('button', { name: '다음 달 기수 만들기' }));
    await screen.findByText('바다 · 노을');
    await user.click(screen.getByRole('button', { name: '미공개로 만들기' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('다음 달 기수가 이미 있습니다.');
    expect(push).not.toHaveBeenCalled();
  });

  it('복사 항목은 「?」를 눌러야 펼쳐진다', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(roster));
    const user = userEvent.setup();
    renderButton(cohort());
    await user.click(screen.getByRole('button', { name: '다음 달 기수 만들기' }));
    expect(screen.queryByText(/한 줄 소개 · 상세 설명/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '복사 항목 설명' }));

    const help = screen.getByRole('dialog', { name: '복사 항목 설명' });
    expect(help).toHaveTextContent(
      '한 줄 소개 · 상세 설명 · 카테고리 · 신청 폼 · 디스코드 · 자료실을 이번 기수에서 가져옵니다.',
    );
    expect(help).toHaveTextContent('썸네일 · 진행 일정 · 모집 시간대는 가져오지 않습니다.');
  });

  it('「출석 탭으로」는 창을 닫고 출석 탭으로 간다', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(roster));
    const onGoAttendance = vi.fn();
    const user = userEvent.setup();
    renderButton(cohort(), onGoAttendance);
    await user.click(screen.getByRole('button', { name: '다음 달 기수 만들기' }));
    await user.click(screen.getByRole('button', { name: '출석 탭으로' }));

    expect(onGoAttendance).toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
