import { studies } from '@studyclub/mock';
import type { Study } from '@studyclub/types';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import StudyManageSchedulePage from './page';
import { setUser } from '@/features/auth/auth';
import { useStudyMeetings } from '@/features/schedule/queries';
import { type ApiMeetingList } from '@/features/schedule/types';

const manage = vi.hoisted(() => ({
  status: 'ongoing' as Study['status'],
  canEdit: true,
  ownGroup: true,
}));

vi.mock('@/features/schedule/StudyManageShell', () => ({
  useManage: () => ({
    study: { ...studies[0], id: '20', kind: 'study', status: manage.status },
    group: { id: '10', name: '수요일반', timeZone: 'Asia/Seoul', startAt: '20:30' },
    groupId: 10,
    locale: 'ko',
    role: manage.canEdit ? 'navigator' : 'crew',
    captain: false,
    canEdit: manage.canEdit,
    ownGroup: manage.ownGroup,
    setDirty: vi.fn(),
  }),
}));
vi.mock('@/features/schedule/queries', () => ({ useStudyMeetings: vi.fn() }));
vi.mock('@/features/attendance/queries', () => ({
  useStudyAttendance: () => ({ data: undefined, refetch: vi.fn().mockResolvedValue(undefined) }),
}));
vi.mock('@/features/attendance/ClubAttendanceSection', () => ({ ClubAttendanceSection: () => null }));
vi.mock('@/features/schedule/repository', () => ({
  createStudyMeetings: vi.fn(),
  updateStudyMeeting: vi.fn(),
  deleteStudyMeetings: vi.fn(),
  registerPresenter: vi.fn(),
  unregisterPresenter: vi.fn(),
}));

const data: ApiMeetingList = {
  study: { id: 20, title: 'DDIA', discordChannelUrl: null, driveUrl: null },
  studyGroup: { id: 10, name: '수요일반', timezone: 'Asia/Seoul', startTime: '20:30', navigatorName: '홍길동', rules: null },
  me: { participantId: 1, canEdit: true },
  participants: [],
  meetings: [4, 11].map((day, index) => ({
    id: index + 1,
    type: 'REGULAR',
    number: index + 1,
    scheduledAt: `2026-11-${String(day).padStart(2, '0')}T11:30:00Z`,
    title: '',
    presenter1: null,
    presenter2: null,
    started: false,
  })),
};

function meetingsQuery(state: { data?: ApiMeetingList; isPending?: boolean; isError?: boolean; error?: Error; refetch?: () => Promise<unknown> }) {
  vi.mocked(useStudyMeetings).mockReturnValue({
    data: undefined,
    isPending: false,
    isError: false,
    refetch: vi.fn().mockResolvedValue(undefined),
    ...state,
  } as unknown as ReturnType<typeof useStudyMeetings>);
}

beforeEach(() => {
  vi.clearAllMocks();
  manage.status = 'ongoing';
  manage.canEdit = true;
  manage.ownGroup = true;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-30T12:00:00Z'));
  setUser({ id: 1, nickname: '테스트', email: 'test@example.com', picture: null, role: 'MEMBER', timeZone: 'Asia/Seoul' });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
});

describe('일정 탭 불러오기', () => {
  it('회차를 받는 동안에는 「회차 없음」이 아니라 불러오는 중이다', () => {
    meetingsQuery({ isPending: true });
    render(<StudyManageSchedulePage />);
    expect(screen.getByText('불러오는 중…')).toBeInTheDocument();
    expect(screen.queryByText('아직 회차가 없습니다.')).not.toBeInTheDocument();
  });

  it('회차를 받지 못하면 실패를 알리고 다시 시도할 수 있다', () => {
    const refetch = vi.fn().mockResolvedValue(undefined);
    meetingsQuery({ isError: true, error: new Error('network'), refetch });
    render(<StudyManageSchedulePage />);
    expect(screen.getByText('일정을 불러오지 못했습니다.')).toBeInTheDocument();
    expect(screen.queryByText('아직 회차가 없습니다.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(refetch).toHaveBeenCalled();
  });

  it('이미 받은 표가 있으면 다시 받기가 실패해도 표를 그대로 둔다', () => {
    meetingsQuery({ data, isError: true, error: new Error('network') });
    render(<StudyManageSchedulePage />);
    expect(screen.getByLabelText('1회차 제목')).toBeInTheDocument();
    expect(screen.queryByText('일정을 불러오지 못했습니다.')).not.toBeInTheDocument();
  });
});

describe('끝난 스터디', () => {
  it('네비게이터에게도 회차 추가 · 고치기 · 삭제가 없다', () => {
    manage.status = 'closed';
    meetingsQuery({ data });
    render(<StudyManageSchedulePage />);
    expect(screen.getByText('2026-11-04 (수)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '회차 추가' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '저장' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '삭제' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('1회차 제목')).not.toBeInTheDocument();
  });

  it('크루에게 발표 신청 칩이 없다', () => {
    manage.status = 'closed';
    manage.canEdit = false;
    meetingsQuery({ data: { ...data, me: { participantId: 1, canEdit: false } } });
    render(<StudyManageSchedulePage />);
    expect(screen.getByText('2026-11-04 (수)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /신청/ })).not.toBeInTheDocument();
  });

  it('진행 중이면 크루에게 신청 칩이 있다', () => {
    manage.canEdit = false;
    meetingsQuery({ data: { ...data, me: { participantId: 1, canEdit: false } } });
    render(<StudyManageSchedulePage />);
    expect(screen.getByRole('button', { name: '1회차 발표자1 신청' })).toBeInTheDocument();
  });
});

describe('구글 캘린더에 추가', () => {
  it('내 반에서는 다음 회차를 캘린더에 넣는 링크가 있다', () => {
    meetingsQuery({ data });
    render(<StudyManageSchedulePage />);
    expect(screen.getByRole('link', { name: /구글 캘린더에 추가/ })).toBeInTheDocument();
  });

  it('다른 반을 볼 때는 링크를 두지 않는다', () => {
    manage.ownGroup = false;
    manage.canEdit = false;
    meetingsQuery({ data: { ...data, me: { participantId: null, canEdit: false } } });
    render(<StudyManageSchedulePage />);
    expect(screen.getByText('2026-11-04 (수)')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /구글 캘린더/ })).not.toBeInTheDocument();
  });
});
