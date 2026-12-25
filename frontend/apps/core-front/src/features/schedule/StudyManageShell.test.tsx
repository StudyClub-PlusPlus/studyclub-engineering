import { studies } from '@studyclub/mock';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { StudyManageShell, useManage } from './StudyManageShell';
import { useClubRoster } from '@/features/attendance/queries';
import { useStudyGroupInfo, useStudyMeetings } from '@/features/schedule/queries';
import { ApiError } from '@/lib/http';

const nav = vi.hoisted(() => ({
  pathname: '/ko/my/joined/20/schedule',
  search: '',
  push: vi.fn(),
  replace: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useParams: () => ({ locale: 'ko', id: '20' }),
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock('@/features/auth/auth', () => ({
  getUser: () => ({ id: 1, onboardingCompletedAt: '2026-01-01T00:00:00Z', profileCompleted: true }),
  USER_CHANGED_EVENT: 'sc:user-changed',
}));
const detail = vi.hoisted(() => ({ kind: 'study' as 'study' | 'club', error: null as Error | null, refetch: vi.fn() }));
vi.mock('@/features/studies/queries', () => ({
  useStudyDetail: () =>
    detail.error
      ? { data: undefined, isPending: false, isError: true, error: detail.error, refetch: detail.refetch }
      : { data: { ...studies[0], id: '20', kind: detail.kind }, isPending: false, isError: false, refetch: detail.refetch },
}));
vi.mock('@/features/attendance/queries', () => ({ useClubRoster: vi.fn(() => ({ data: undefined })) }));
vi.mock('@/features/my-studies/queries', () => ({
  useJoinedStudyMemberships: () => ({ data: { items: [{ studyId: 20, captain: false }] } }),
}));
vi.mock('@/features/meeting-retro/queries', () => ({ useRetroStatus: () => ({ data: undefined }) }));
vi.mock('@/features/schedule/queries', () => ({ useStudyGroupInfo: vi.fn(), useStudyMeetings: vi.fn() }));
// 정보 카드는 따로 테스트한다 — 여기서는 어느 반 정보가 들어왔는지만 본다
vi.mock('@/features/schedule/StudyInfoCard', () => ({
  StudyInfoCard: (p: { navigatorName: string | null; canEdit: boolean; captainName?: string | null }) => (
    <div data-testid='info'>
      {p.captainName !== undefined ? `캡틴 ${p.captainName}` : p.navigatorName} · {p.canEdit ? '편집' : '보기'}
    </div>
  ),
}));

const GROUPS = [
  { id: 10, name: '수요일반' },
  { id: 11, name: '토요일반' },
];

function info(id: number, name: string, navigatorName: string, canEdit: boolean) {
  return {
    study: { id: 20, title: 'DDIA', discordChannelUrl: null, driveUrl: null },
    studyGroup: { id, name, timezone: 'Asia/Seoul', startTime: '20:30', navigatorName, rules: null },
    me: { participantId: 1, canEdit },
    participants: [],
    meetings: [],
    groups: GROUPS,
  };
}

/** 내 반(수요일반)의 네비게이터로 들어온다. 토요일반은 다른 네비게이터 반 — 서버는 canEdit false 로 내린다 */
function mockGroups(groups = GROUPS) {
  vi.mocked(useStudyGroupInfo).mockReturnValue({
    data: { ...info(10, '수요일반', '홍길동', true), groups },
    isPending: false,
    isError: false,
  } as unknown as ReturnType<typeof useStudyGroupInfo>);
  vi.mocked(useStudyMeetings).mockImplementation(
    (_studyId, groupId) =>
      (groupId === 11
        ? { data: info(11, '토요일반', '하람', false), isPending: false }
        : { data: undefined, isPending: true }) as unknown as ReturnType<typeof useStudyMeetings>,
  );
}

function Probe() {
  const m = useManage();
  return (
    <div>
      <p data-testid='probe'>
        {m.groupId} · {m.role} · {m.canEdit ? '편집' : '보기'} · {m.ownGroup ? '내 반' : '다른 반'}
      </p>
      <button type='button' onClick={() => m.setDirty(true)}>
        고침
      </button>
    </div>
  );
}

function setup() {
  return render(
    <StudyManageShell>
      <Probe />
    </StudyManageShell>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  detail.kind = 'study';
  detail.error = null;
  nav.pathname = '/ko/my/joined/20/schedule';
  nav.search = '';
  mockGroups();
});
afterEach(cleanup);

describe('StudyManageShell 반 고르기', () => {
  it('일정 탭에서 이 스터디의 반을 모두 칩으로 보이고, 내 반이 기본으로 골라져 있다', () => {
    setup();
    const mine = screen.getByRole('button', { name: '수요일반 (내 반)' });
    const other = screen.getByRole('button', { name: '토요일반' });
    expect(mine).toHaveAttribute('aria-pressed', 'true');
    expect(other).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('info')).toHaveTextContent('홍길동 · 편집');
    expect(screen.getByTestId('probe')).toHaveTextContent('10 · navigator · 편집 · 내 반');
  });

  it('다른 반 칩을 누르면 같은 탭에 ?group= 을 붙여 옮긴다', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: '토요일반' }));
    expect(nav.push).toHaveBeenCalledWith('/ko/my/joined/20/schedule?group=11');
  });

  it('다른 반을 보면 그 반 회차 · 네비게이터를 보이고, 내 반 네비게이터여도 크루처럼 보기만 한다', () => {
    nav.search = 'group=11';
    setup();
    expect(useStudyMeetings).toHaveBeenCalledWith(20, 11);
    expect(screen.getByRole('button', { name: '토요일반' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('info')).toHaveTextContent('하람 · 보기');
    expect(screen.getByTestId('probe')).toHaveTextContent('11 · crew · 보기 · 다른 반');
  });

  it('다른 반을 보는 동안 일정 · 출석 탭은 그 반을 이어 가고, 회고 · 공지 탭은 내 반으로 간다', () => {
    nav.search = 'group=11';
    setup();
    const tab = (name: string) => screen.getByRole('link', { name });
    expect(tab('일정')).toHaveAttribute('href', '/ko/my/joined/20/schedule?group=11');
    expect(tab('출석')).toHaveAttribute('href', '/ko/my/joined/20/schedule/attendance?group=11');
    expect(tab('회고')).toHaveAttribute('href', '/ko/my/joined/20/schedule/retro');
    // 공지 탭은 내 반에서 쓸 수 있는지로 정한다 — 다른 반을 보는 중에도 내 반 네비게이터에게 남는다
    expect(tab('공지')).toHaveAttribute('href', '/ko/my/joined/20/schedule/notice');
  });

  it('내 반 칩을 누르면 ?group= 을 떼고 돌아온다', () => {
    nav.pathname = '/ko/my/joined/20/schedule/attendance';
    nav.search = 'group=11';
    setup();
    fireEvent.click(screen.getByRole('button', { name: '수요일반 (내 반)' }));
    expect(nav.push).toHaveBeenCalledWith('/ko/my/joined/20/schedule/attendance');
  });

  it('회고 탭에서는 반 칩이 없고 ?group= 이 있어도 내 반이다', () => {
    nav.pathname = '/ko/my/joined/20/schedule/retro';
    nav.search = 'group=11';
    setup();
    expect(screen.queryByRole('navigation', { name: '반' })).not.toBeInTheDocument();
    expect(screen.getByTestId('probe')).toHaveTextContent('10 · navigator · 편집');
  });

  it('이 스터디에 없는 반 id 는 무시하고 내 반을 보인다', () => {
    nav.search = 'group=999';
    setup();
    expect(useStudyMeetings).toHaveBeenCalledWith(20, Number.NaN);
    expect(screen.getByTestId('probe')).toHaveTextContent('10 · navigator · 편집');
  });

  it('반이 하나뿐이면 칩 줄을 보이지 않는다', () => {
    mockGroups([GROUPS[0]]);
    setup();
    expect(screen.queryByRole('navigation', { name: '반' })).not.toBeInTheDocument();
  });

  it('저장하지 않은 변경이 있으면 반을 바꾸기 전에 묻는다', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: '고침' }));
    fireEvent.click(screen.getByRole('button', { name: '토요일반' }));
    expect(nav.push).not.toHaveBeenCalled();
    expect(screen.getByText('저장하지 않은 변경이 있습니다')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '저장하지 않고 나가기' }));
    expect(nav.push).toHaveBeenCalledWith('/ko/my/joined/20/schedule?group=11');
  });
});

describe('StudyManageShell 클럽 기수', () => {
  it('탭은 「출석 · 공지」 — 첫 탭(주소 그대로)이 출석이고 일정 · 회고가 없다', () => {
    detail.kind = 'club';
    mockGroups([GROUPS[0]]);
    setup();
    const tabs = screen
      .getAllByRole('link')
      .filter((a) => a.getAttribute('href')?.startsWith('/ko/my/joined/20/schedule'));
    expect(tabs.map((a) => a.textContent)).toEqual(['출석', '공지']);
    expect(screen.getByRole('link', { name: '출석' })).toHaveAttribute('href', '/ko/my/joined/20/schedule');
  });

  it('정보 카드의 네비게이터 자리에 명부의 담당 캡틴을 보인다', () => {
    detail.kind = 'club';
    vi.mocked(useClubRoster).mockReturnValue({
      data: {
        participants: [
          { displayName: '새벽세시', captain: false },
          { displayName: '얼리캡틴', captain: true },
        ],
      },
    } as unknown as ReturnType<typeof useClubRoster>);
    setup();
    expect(useClubRoster).toHaveBeenCalledWith(20, 10, false);
    expect(screen.getByTestId('info')).toHaveTextContent('캡틴 얼리캡틴');
  });

  it('스터디면 명부를 부르지 않고 네비게이터를 보인다', () => {
    setup();
    expect(useClubRoster).toHaveBeenCalledWith(20, undefined, false);
    expect(screen.getByTestId('info')).toHaveTextContent('홍길동 · 편집');
  });
});

describe('StudyManageShell 열지 못할 때', () => {
  function groupInfoFails(error: Error, refetch = vi.fn()) {
    vi.mocked(useStudyGroupInfo).mockReturnValue({
      data: undefined,
      isPending: false,
      isError: true,
      error,
      refetch,
    } as unknown as ReturnType<typeof useStudyGroupInfo>);
    return refetch;
  }

  it('참여하지 않은 스터디(403)는 볼 수 없다고 알리고 내 스터디로 보낸다', () => {
    groupInfoFails(new ApiError(403, '권한이 없습니다.', { errorCode: 'FORBIDDEN' }));
    setup();
    expect(screen.getByText('이 스터디의 일정을 볼 수 없습니다.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '내 스터디로' })).toHaveAttribute('href', '/ko/my/joined');
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument();
  });

  it('없는 스터디(404)도 볼 수 없다고 알린다', () => {
    detail.error = new ApiError(404, '스터디를 찾을 수 없습니다.', { errorCode: 'NOT_FOUND' });
    setup();
    expect(screen.getByText('이 스터디의 일정을 볼 수 없습니다.')).toBeInTheDocument();
  });

  it('네트워크 · 서버 오류는 볼 수 없다고 하지 않고 다시 시도하게 한다', () => {
    const refetch = groupInfoFails(new TypeError('Failed to fetch'));
    setup();
    expect(screen.getByText('일정을 불러오지 못했습니다.')).toBeInTheDocument();
    expect(screen.queryByText('이 스터디의 일정을 볼 수 없습니다.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(refetch).toHaveBeenCalled();
  });

  it('스터디 정보를 서버 오류로 못 받아도 다시 시도하게 한다', () => {
    detail.error = new ApiError(500, '서버 오류가 발생했습니다.', { errorCode: 'INTERNAL_ERROR' });
    setup();
    expect(screen.getByText('일정을 불러오지 못했습니다.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(detail.refetch).toHaveBeenCalled();
  });

  // React Query 는 다시 받기에 실패해도 받아 둔 data 를 두고 isError 를 켠다. 화면을 갈아엎으면 고치던 칸이 사라진다
  it('다시 받기만 실패하고 받아 둔 정보가 있으면 화면을 그대로 둔다', () => {
    nav.search = '?group=11';
    vi.mocked(useStudyGroupInfo).mockReturnValue({
      data: info(10, '수요일반', '홍길동', true),
      isPending: false,
      isError: true,
      error: new TypeError('Failed to fetch'),
    } as unknown as ReturnType<typeof useStudyGroupInfo>);
    vi.mocked(useStudyMeetings).mockReturnValue({
      data: info(11, '토요일반', '하람', false),
      isPending: false,
      isError: true,
      error: new TypeError('Failed to fetch'),
    } as unknown as ReturnType<typeof useStudyMeetings>);
    setup();
    expect(screen.getByTestId('probe')).toHaveTextContent('11 · crew · 보기 · 다른 반');
    expect(screen.queryByText('일정을 불러오지 못했습니다.')).not.toBeInTheDocument();
    expect(screen.queryByText('이 스터디의 일정을 볼 수 없습니다.')).not.toBeInTheDocument();
  });
});
