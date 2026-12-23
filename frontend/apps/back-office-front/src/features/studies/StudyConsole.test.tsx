import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { applicationFormKeys } from '@/features/application-form/queries';
import { participantKeys } from '@/features/participants/queries';
import { StudyConsole } from '@/features/studies/StudyConsole';
import type { ApiStudyDetail } from '@/features/studies/types';
import { clearZoneChange, markZoneChange } from '@/lib/zone-flash';

const nav = vi.hoisted(() => ({ query: '', replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  usePathname: () => '/studies/7',
  useSearchParams: () => new URLSearchParams(nav.query),
}));
// 정보 탭과 신청 폼은 자체 테스트가 있다
vi.mock('@/features/studies/StudyInfoTab', () => ({ StudyInfoTab: () => null }));
vi.mock('@/features/application-form/ApplicationFormTab', () => ({ ApplicationFormTab: () => null }));

const detail: ApiStudyDetail = {
  id: 7,
  programId: 3,
  programTitle: '프로그램',
  title: '스터디',
  oneLineSummary: '소개',
  description: null,
  category: 'AI_ML',
  studyKind: 'STUDY',
  thumbnailUrl: null,
  status: 'OPEN',
  recruitStatus: 'RECRUIT_CLOSED',
  curriculum: null,
  capacity: null,
  schedule: '매주 목 20:00',
  recruitmentTimeZones: { mode: 'unset', zones: [] },
  recruitmentTimeZoneLabel: '미정',
  recruitDeadlineFormatted: null,
  startAtFormatted: null,
  recruitDeadlineAt: null,
  startAt: '2026-12-01T15:00:00Z',
  endAt: null,
  endDate: null,
  canChangeEndAt: true,
  canClose: false,
  closeBlockedReason: 'NOT_ENDED',
  discordLinked: false,
  canLinkDiscord: true,
  closesOnPublish: false,
  creatorNickname: null,
  createdAtFormatted: null,
  discordChannelUrl: null,
  driveUrl: null,
  kickoffAt: null,
};

let client: QueryClient;
beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>(() => {})),
  );
});
afterEach(() => {
  cleanup();
  client.clear();
  nav.query = '';
  nav.replace.mockClear();
  vi.unstubAllGlobals();
});

const renderConsole = (d: ApiStudyDetail) =>
  render(
    <QueryClientProvider client={client}>
      <StudyConsole detail={d} />
    </QueryClientProvider>,
  );

it('진행 일정 아래에 서버가 준 마지막 진행일을 보인다 — 종료일 칸과 같은 날', () => {
  renderConsole({ ...detail, endAt: '2026-12-15T15:00:00Z', endDate: '2026-12-15' });
  expect(screen.getByText('2026-12-15까지')).toBeInTheDocument();
});

it.each([
  ['STUDY', '2027-02-01까지', true],
  ['CLUB', '2027-01-31까지', false],
] as const)('%s 의 마지막 진행일: %s, 시간대를 바꾸면 빛남 %s', (studyKind, text, flashes) => {
  // endDate 는 서버가 헤더 시간대로 준다(여기서는 서울보다 동쪽). 클럽은 서울 날짜를 보인다
  renderConsole({ ...detail, studyKind, endAt: '2027-01-31T15:00:00Z', endDate: '2027-02-01' });

  act(() => markZoneChange());

  expect(screen.getByText(text).closest('.sc-flash') !== null).toBe(flashes);
  act(() => clearZoneChange());
});

it('종료일이 없으면 「종료일 없음」을 보인다', () => {
  renderConsole(detail);
  expect(screen.getByText('종료일 없음')).toBeInTheDocument();
});

it('머리에 「운영 종료」 버튼을 서버 판정대로 그린다 — 잠그면 이유를 보이고, 이미 운영 종료면 그리지 않는다', () => {
  renderConsole(detail);
  expect(screen.getByRole('button', { name: '운영 종료' })).toHaveAccessibleDescription(
    '종료일이 지나 종료된 뒤에 운영 종료할 수 있습니다.',
  );
  cleanup();

  renderConsole({ ...detail, status: 'CLOSED', canClose: false, closeBlockedReason: 'ALREADY_CLOSED' });
  expect(screen.queryByRole('button', { name: '운영 종료' })).not.toBeInTheDocument();
});

it('헤더 액션 버튼은 같은 가로 줄에 배치되고, 잠김 이유는 버튼 줄 아래에 연결된다', () => {
  client.setQueryDefaults(applicationFormKeys.detail(7), { staleTime: Infinity });
  client.setQueryData(applicationFormKeys.detail(7), { questions: [] });
  renderConsole({
    ...detail,
    studyKind: 'CLUB',
    status: 'OPEN',
    canCreateNextCohort: true,
    recruitStatus: 'RECRUIT_CLOSED',
    canClose: false,
    closeBlockedReason: 'NOT_ENDED',
  });

  const unpublish = screen.getByRole('button', { name: '비공개 전환' });
  const nextCohort = screen.getByRole('button', { name: '다음 달 기수 만들기' });
  const reopen = screen.getByRole('button', { name: '추가 모집 열기' });
  const close = screen.getByRole('button', { name: '운영 종료' });

  expect(unpublish.parentElement).toBe(nextCohort.parentElement);
  expect(nextCohort.parentElement).toBe(reopen.parentElement);
  expect(reopen.parentElement).toBe(close.parentElement);
  expect(close).toHaveAccessibleDescription('종료일이 지나 종료된 뒤에 운영 종료할 수 있습니다.');
});

it('비공개 스터디는 질문 없는 신청 폼 탭에서 나가려 하면 모집을 시작할 수 없다고 알린다', () => {
  const pushState = vi.spyOn(window.history, 'pushState');
  nav.query = 'tab=form';
  client.setQueryDefaults(applicationFormKeys.detail(7), { staleTime: Infinity });
  client.setQueryData(applicationFormKeys.detail(7), { questions: [] });
  renderConsole({ ...detail, status: 'DRAFT' });

  fireEvent.click(screen.getByRole('tab', { name: '정보' }));
  expect(screen.getByText('신청 폼을 등록하지 않으면 스터디 모집을 시작할 수 없습니다.')).toBeInTheDocument();
  expect(nav.replace).not.toHaveBeenCalled();

  pushState.mockClear();
  fireEvent.click(screen.getByRole('button', { name: '나가기' }));
  expect(nav.replace).toHaveBeenCalledWith('/studies/7', { scroll: false });
  // 비동기 탭 이동이 끝나기 전에 history.pushState 로 주소를 덮어쓰지 않아야 한다
  expect(pushState).not.toHaveBeenCalled();
  pushState.mockRestore();
});

const emptyRoster = {
  studyId: 7,
  participantCount: 0,
  recruitmentCapacity: null,
  ownerCaptain: null,
  captainCandidates: [],
  groups: [],
  participants: [],
};

function openCrewNotification(roster: Response) {
  nav.query = 'tab=crew&notification=31';
  const read = vi.fn(() => new Promise<Response>(() => {}));
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    if (url.endsWith('/api/admin/studies/7/participants')) return Promise.resolve(roster);
    if (url.endsWith('/api/me/notifications/31/read') && init.method === 'PUT') return read();
    return new Promise<Response>(() => {});
  });
  renderConsole(detail);
  return read;
}

it('신청자가 0명이어도 명단을 정상 표시하면 읽음을 한 번 요청하고 응답을 기다리지 않고 주소를 정리한다', async () => {
  const read = openCrewNotification(Response.json(emptyRoster));
  expect(read).not.toHaveBeenCalled();
  expect(await screen.findByRole('heading', { name: '참여 크루 0' })).toBeInTheDocument();
  expect(read).toHaveBeenCalledTimes(1);
  expect(nav.replace).toHaveBeenCalledWith('/studies/7?tab=crew', { scroll: false });
});

it('신청자 명단이 null이면 권한 없음이 표시되고 읽음 처리하지 않는다', async () => {
  const read = openCrewNotification(Response.json(null));
  expect(await screen.findByText('이 스터디의 참여 명단을 볼 권한이 없습니다.')).toBeInTheDocument();
  expect(read).not.toHaveBeenCalled();
  expect(nav.replace).not.toHaveBeenCalled();
});

it.each([403, 404])('캐시된 명단이 있어도 최신 신청자 조회가 %i로 실패하면 읽음 처리하지 않는다', async (status) => {
  const key = participantKeys.list(7);
  client.setQueryData(key, emptyRoster);
  const read = openCrewNotification(Response.json({ errorMessage: '신청자 조회 불가' }, { status }));
  await waitFor(() => expect(client.getQueryState(key)?.status).toBe('error'));
  expect(read).not.toHaveBeenCalled();
  expect(nav.replace).not.toHaveBeenCalled();
});

it('클럽 기수의 신청자 탭은 스터디 종류(studyKind)를 보고 반 없이 명단만 보인다', () => {
  nav.query = 'tab=crew';
  client.setQueryDefaults(participantKeys.list(7), { staleTime: Infinity });
  client.setQueryData(participantKeys.list(7), {
    studyId: 7,
    participantCount: 0,
    recruitmentCapacity: null,
    ownerCaptain: null,
    captainCandidates: [],
    groups: [
      {
        groupId: 1,
        name: '기본반',
        isDefault: true,
        canDelete: false,
        daysOfWeek: [],
        startTime: null,
        timezone: 'Asia/Seoul',
      },
    ],
    participants: [],
  });
  renderConsole(detail);
  expect(screen.getByRole('button', { name: '반 추가' })).toBeInTheDocument();
  cleanup();

  renderConsole({ ...detail, studyKind: 'CLUB' });
  expect(screen.getByRole('heading', { name: '참여 크루 0' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '반 추가' })).not.toBeInTheDocument();
});
