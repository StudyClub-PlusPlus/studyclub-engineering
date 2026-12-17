import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/http';

import StudyApplicantsPage from './page';

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: '7' }),
  notFound: () => {
    throw new Error('notFound');
  },
}));
vi.mock('@/features/studies/list-return', () => ({ useStudiesListHref: () => '/studies' }));
// 탭 안은 자체 테스트가 있다 — 여기서는 무엇을 넘기는지만 본다
vi.mock('@/features/participants/ParticipantsTab', () => ({
  ParticipantsTab: ({ club }: { club?: boolean }) => <p>신청자 탭 club={String(club)}</p>,
}));
const study = vi.hoisted(() => ({
  value: { isPending: true, data: undefined, error: null } as {
    isPending: boolean;
    data?: { title: string; studyKind: 'STUDY' | 'CLUB' };
    error: Error | null;
  },
}));
vi.mock('@/features/studies/queries', () => ({ useStudyDetail: () => study.value }));

afterEach(() => {
  cleanup();
  study.value = { isPending: true, data: undefined, error: null };
});

it('스터디를 다 읽기 전에는 신청자 탭을 그리지 않는다 — 클럽 기수에서 반 화면이 잠깐 보이지 않게', () => {
  render(<StudyApplicantsPage />);
  expect(screen.getByText('불러오는 중…')).toBeInTheDocument();
  expect(screen.queryByText(/신청자 탭/)).not.toBeInTheDocument();
});

it.each([
  ['CLUB', 'true'],
  ['STUDY', 'false'],
] as const)('주소로 바로 열어도 스터디 종류(%s)를 탭에 넘긴다', (studyKind, club) => {
  study.value = { isPending: false, data: { title: '얼리버드', studyKind }, error: null };
  render(<StudyApplicantsPage />);
  expect(screen.getByText(`신청자 탭 club=${club}`)).toBeInTheDocument();
});

it('스터디를 읽지 못하면 탭 대신 이유를 보인다', () => {
  study.value = { isPending: false, data: undefined, error: new ApiError(404, 'not found') };
  render(<StudyApplicantsPage />);
  expect(screen.getByRole('alert')).toHaveTextContent('스터디를 찾을 수 없습니다.');
  expect(screen.queryByText(/신청자 탭/)).not.toBeInTheDocument();
});
