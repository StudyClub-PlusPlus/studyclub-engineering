import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { StudyConsole } from '@/features/studies/StudyConsole';
import type { ApiStudyDetail } from '@/features/studies/types';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/studies/7',
  useSearchParams: () => new URLSearchParams(),
}));
// 헤더만 본다 — 기본 탭(정보)은 자체 테스트가 있다
vi.mock('@/features/studies/StudyInfoTab', () => ({ StudyInfoTab: () => null }));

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
  endAtFormatted: null,
  canChangeEndAt: true,
  discordLinked: false,
  discordChannelUrl: null,
  driveUrl: null,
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
  vi.unstubAllGlobals();
});

const renderConsole = (d: ApiStudyDetail) =>
  render(
    <QueryClientProvider client={client}>
      <StudyConsole detail={d} />
    </QueryClientProvider>,
  );

it('진행 일정 아래에 서버가 포맷한 종료 시각을 그대로 보인다', () => {
  renderConsole({
    ...detail,
    endAt: '2026-12-15T15:00:00Z',
    endAtFormatted: {
      displayTimeZone: 'Asia/Seoul',
      localDate: '2026-12-16',
      localTime: '00:00',
      abbreviation: 'KST',
      offsetLabel: 'UTC+09:00',
    },
  });
  expect(screen.getByText('2026-12-16 00:00 KST 종료')).toBeInTheDocument();
});

it('종료일이 없으면 「종료일 없음」을 보인다', () => {
  renderConsole(detail);
  expect(screen.getByText('종료일 없음')).toBeInTheDocument();
});
