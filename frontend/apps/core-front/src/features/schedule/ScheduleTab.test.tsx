import { studies } from '@studyclub/mock';
import { fireEvent, render, screen, waitFor, within, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ScheduleTab } from './ScheduleTab';
import { setUser } from '@/features/auth/auth';
import {
  createStudyMeetings,
  registerPresenter,
  unregisterPresenter,
  updateStudyMeeting,
} from '@/features/schedule/repository';
import { type ApiMeetingList } from '@/features/schedule/types';
import { track } from '@/lib/analytics';
import { ApiError } from '@/lib/http';

vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));
vi.mock('@/features/schedule/repository', () => ({
  createStudyMeetings: vi.fn().mockResolvedValue(undefined),
  updateStudyMeeting: vi.fn().mockResolvedValue(undefined),
  deleteStudyMeetings: vi.fn().mockResolvedValue(undefined),
  registerPresenter: vi.fn().mockResolvedValue(undefined),
  unregisterPresenter: vi.fn().mockResolvedValue(undefined),
}));
const group = { id: '10', name: '수요일반', timeZone: 'Asia/Seoul', startAt: '20:30' };
const data: ApiMeetingList = {
  study: { id: 20, title: 'DDIA', discordChannelUrl: null, driveUrl: null },
  studyGroup: {
    id: 10,
    name: group.name,
    timezone: group.timeZone,
    startTime: group.startAt,
    navigatorName: '홍길동',
    rules: null,
  },
  me: { participantId: 1, canEdit: true },
  participants: [],
  meetings: [4, 11, 18].map((day, index) => ({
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
type Scope = Pick<typeof screen, 'getByRole'>;
function timeInput(name: string | RegExp, scope: Scope) {
  return scope.getByRole('textbox', { name }) as HTMLInputElement;
}
function timeValue(name: string | RegExp, scope: Scope = screen) {
  return timeInput(name, scope).value;
}
function setTime(name: string | RegExp, value: string, scope: Scope = screen) {
  fireEvent.change(timeInput(name, scope), { target: { value } });
}
function setup(canEdit = true, meetingData = data, inputGroup = group) {
  return render(
    <ScheduleTab
      study={{ ...studies[0], id: '20', study_id: 20 }}
      group={inputGroup}
      groupId={10}
      meetingData={meetingData}
      refetchMeetings={vi.fn().mockResolvedValue(undefined)}
      canEdit={canEdit}
      onDirty={vi.fn()}
    />,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-30T12:00:00Z'));
  setUser({
    id: 1,
    nickname: '테스트',
    email: 'test@example.com',
    picture: null,
    role: 'MEMBER',
    timeZone: 'America/New_York',
  });
});
/** 표 위 시간대 고르기 — 열고 그 지역 줄을 누른다. */
function pickZone(zone: string) {
  const place: Record<string, string> = { 'Asia/Seoul': '서울', 'America/Los_Angeles': '로스앤젤레스' };
  fireEvent.click(screen.getByLabelText('일정 표시 시간대'));
  fireEvent.click(screen.getByRole('option', { name: new RegExp(place[zone]!) }));
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
});

describe('schedule timezone interaction', () => {
  it('추가 입력 아래에 내 시각과 서머타임 변경 회차를 구체적으로 안내한다', () => {
    vi.setSystemTime(new Date('2027-03-10T12:00:00Z'));
    setUser({ id: 1, nickname: '테스트', email: 'test@example.com', picture: null, role: 'MEMBER', timeZone: 'America/Toronto' });
    setup(true, { ...data, meetings: [] }, { ...group, startAt: '20:00' });
    fireEvent.click(screen.getByRole('button', { name: '회차 추가' }));
    const modal = within(screen.getByRole('dialog'));
    fireEvent.change(modal.getByRole('textbox', { name: /일자/ }), { target: { value: '2027-03-11' } });
    const hint = modal.getByText('토론토(ET) 기준 · 2027-03-11 (목) 06:00');
    expect(hint.compareDocumentPosition(modal.getByRole('group', { name: '반복' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(modal.getByRole('button', { name: '매일' }));
    fireEvent.change(modal.getByRole('textbox', { name: /종료일/ }), { target: { value: '2027-03-18' } });
    expect(modal.getByRole('status')).toHaveTextContent('2027-03-14 (일) 회차부터 토론토(ET) 기준 06:00 → 07:00 · 서머타임');
    fireEvent.change(modal.getByRole('textbox', { name: /종료일/ }), { target: { value: '' } });
    expect(hint).toBeVisible();
  });

  it('starts from the profile, lets editors switch regions without saving, and preserves UTC on title-only edits', async () => {
    setup();
    expect(timeValue('1회차 시작 시각 (EST)', screen)).toBe('06:30');
    pickZone('America/Los_Angeles');
    expect(timeValue('1회차 시작 시각 (PST)', screen)).toBe('03:30');
    expect(updateStudyMeeting).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('1회차 제목'), { target: { value: '새 제목' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(updateStudyMeeting).toHaveBeenCalledWith(
        20,
        1,
        expect.objectContaining({ scheduledAt: '2026-11-04T11:30:00Z', title: '새 제목' }),
      ),
    );
  });

  it('opens additions in the group zone independently of the table selection and sends UTC', async () => {
    setup();
    pickZone('America/Los_Angeles');
    fireEvent.click(screen.getByRole('button', { name: '회차 추가' }));
    const modal = within(screen.getByRole('dialog'));
    expect(timeValue(/시작 시각/, modal)).toBe('20:30');
    expect(modal.getByText(/뉴욕\(ET\) 기준 · .*06:30/)).toBeInTheDocument();
    fireEvent.click(modal.getByRole('button', { name: '추가' }));
    fireEvent.click(await screen.findByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(createStudyMeetings).toHaveBeenCalledWith(
        20,
        expect.objectContaining({ studyGroupId: 10, scheduledAts: ['2026-11-25T11:30:00.000Z'] }),
      ),
    );
  });

  it('converts an edited profile time into the UTC request', async () => {
    setup();
    setTime('1회차 시작 시각 (EST)', '07:30', screen);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(updateStudyMeeting).toHaveBeenCalledWith(
        20,
        1,
        expect.objectContaining({ scheduledAt: '2026-11-04T12:30:00.000Z' }),
      ),
    );
  });

  it('preserves the second occurrence of a repeated autumn hour on title-only edits', async () => {
    setup(
      true,
      { ...data, meetings: [{ ...data.meetings[0], scheduledAt: '2026-11-01T09:30:00Z' }] },
      { ...group, timeZone: 'America/Los_Angeles', startAt: '01:30' },
    );
    fireEvent.change(screen.getByLabelText('1회차 제목'), { target: { value: '시각 그대로' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(updateStudyMeeting).toHaveBeenCalledWith(
        20,
        1,
        expect.objectContaining({ scheduledAt: '2026-11-01T09:30:00Z' }),
      ),
    );
  });

  it('keeps an empty wall time visible and prevents saving or switching until it is valid', () => {
    setup();
    setTime('1회차 시작 시각 (EST)', '', screen);
    expect(timeValue('1회차 시작 시각 (EST)', screen)).toBe('');
    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
    expect(screen.getByLabelText('일정 표시 시간대')).toBeDisabled();
  });

  it('shows participant schedules in the profile timezone without a selector', () => {
    setup(false);
    expect(screen.queryByLabelText('일정 표시 시간대')).not.toBeInTheDocument();
    expect(screen.getByText('내 시간대: 뉴욕(ET)')).toBeInTheDocument();
    expect(screen.getAllByText('06:30')).toHaveLength(3);
  });
});

describe('google calendar link', () => {
  it('다음 회차를 구글 캘린더 일정 만들기 화면으로 새 탭에 연다', () => {
    setup(false);
    const link = screen.getByRole('link', { name: '구글 캘린더에 추가' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('title', '다음 회차: 1회차');
    const url = new URL(link.getAttribute('href')!);
    expect(url.searchParams.get('text')).toBe('DDIA 1회차');
    expect(url.searchParams.get('dates')).toBe('20261104T113000Z/20261104T123000Z');
  });

  it('누르면 스터디 번호와 함께 계측한다', () => {
    setup(false);
    fireEvent.click(screen.getByRole('link', { name: '구글 캘린더에 추가' }));
    expect(track).toHaveBeenCalledWith({
      name: 'Calendar Event Add Clicked',
      props: { surface: 'study_next_meeting', study_id: '20' },
    });
  });

  it('남은 회차가 없으면 링크를 두지 않는다', () => {
    vi.setSystemTime(new Date('2026-12-01T00:00:00Z'));
    setup(false);
    expect(screen.queryByRole('link', { name: '구글 캘린더에 추가' })).not.toBeInTheDocument();
  });
});

describe('서버만 아는 회차 거절', () => {
  const afterEnd = '스터디 종료(11/15(일) 00:00 KST) 전으로만 회차를 잡을 수 있습니다.';
  const ended = '끝난 스터디의 회차는 바꿀 수 없습니다.';

  it('저장이 종료일 뒤라서 거절되면 서버 문구를 보인다', async () => {
    vi.mocked(updateStudyMeeting).mockRejectedValueOnce(
      new ApiError(400, afterEnd, { errorCode: 'MEETING_AFTER_STUDY_END', errorMessage: afterEnd }),
    );
    setup();
    fireEvent.change(screen.getByLabelText('3회차 제목'), { target: { value: '보충' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByRole('status')).toHaveTextContent(afterEnd);
  });

  it('끝난 스터디라서 발표 신청이 거절되면 서버 문구를 보인다', async () => {
    vi.mocked(registerPresenter).mockRejectedValueOnce(
      new ApiError(409, ended, { errorCode: 'STUDY_ENDED', errorMessage: ended }),
    );
    setup(false);
    fireEvent.click(screen.getByRole('button', { name: '1회차 발표자1 신청' }));
    expect(await screen.findByRole('status')).toHaveTextContent(ended);
  });

  it('다른 저장 실패는 다시 저장하라는 문구 그대로다', async () => {
    vi.mocked(updateStudyMeeting).mockRejectedValueOnce(
      new ApiError(500, '서버 오류가 발생했습니다.', { errorCode: 'INTERNAL_ERROR' }),
    );
    setup();
    fireEvent.change(screen.getByLabelText('1회차 제목'), { target: { value: '보충' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByRole('status')).toHaveTextContent('일정을 저장하지 못했습니다. 다시 저장해 주세요.');
  });
});

describe('저장이 일부만 거절될 때', () => {
  const afterEnd = '스터디 종료(11/30(월) 00:00 KST) 전으로만 회차를 잡을 수 있습니다.';

  async function addPending(date: string, title: string) {
    fireEvent.click(screen.getByRole('button', { name: '회차 추가' }));
    const modal = within(screen.getByRole('dialog'));
    fireEvent.change(modal.getByRole('textbox', { name: /일자/ }), { target: { value: date } });
    fireEvent.change(modal.getByRole('textbox', { name: /^제목/ }), { target: { value: title } });
    fireEvent.click(modal.getByRole('button', { name: '추가' }));
    // 폼 제출은 비동기다 — 모달이 닫혀야 저장 전 줄이 생긴다
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  }

  it('제목이 다른 추가 중 하나만 거절되면 만든 회차는 다시 보내지 않는다', async () => {
    vi.mocked(createStudyMeetings).mockImplementation(async (_studyId, body) => {
      if (body.title === '뒤 회차') {
        throw new ApiError(400, afterEnd, { errorCode: 'MEETING_AFTER_STUDY_END', errorMessage: afterEnd });
      }
      return null;
    });
    // 실제 반에는 킥오프가 늘 있다 — 킥오프가 없으면 저장 전 줄이 킥오프로 그려진다
    const kickoff = { ...data.meetings[0]!, id: 9, type: 'KICKOFF', number: 0, scheduledAt: '2026-11-01T11:30:00Z', title: '킥오프' };
    setup(true, { ...data, meetings: [kickoff, ...data.meetings] });
    await addPending('2026-11-25', '앞 회차');
    // 저장 전 줄 ID 는 추가한 시각으로 만든다 — 멈춘 시계에서 두 번 추가하면 ID 가 겹친다
    vi.setSystemTime(new Date('2026-10-30T12:00:01Z'));
    await addPending('2026-12-02', '뒤 회차');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    // 추가 안내도 status 라 문구로 찾는다
    expect(await screen.findByText(afterEnd)).toBeInTheDocument();
    expect(createStudyMeetings).toHaveBeenCalledTimes(2);

    vi.mocked(createStudyMeetings).mockResolvedValue(null);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(createStudyMeetings).toHaveBeenCalledTimes(3));
    expect(createStudyMeetings).toHaveBeenLastCalledWith(20, expect.objectContaining({ title: '뒤 회차' }));
    expect(
      vi.mocked(createStudyMeetings).mock.calls.filter(([, body]) => body.title === '앞 회차'),
    ).toHaveLength(1);
  });
});

describe('발표 취소 실패', () => {
  it('취소가 거절되면 다른 크루가 신청했다는 문구 대신 취소하지 못했다고 알린다', async () => {
    vi.mocked(unregisterPresenter).mockRejectedValueOnce(
      new ApiError(409, '내가 신청한 칸이 아닙니다.', { errorCode: 'PRESENTER_NOT_ME' }),
    );
    const mine = {
      ...data,
      meetings: data.meetings.map((m, i) =>
        i === 0 ? { ...m, presenter1: { participantId: 1, name: '테스트', active: true } } : m,
      ),
    };
    setup(false, mine);
    fireEvent.click(screen.getByRole('button', { name: '1회차 발표자1 신청 취소' }));
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('1회차 발표자1 신청을 취소하지 못했습니다.');
    expect(status).not.toHaveTextContent('다른 크루가');
  });
});

describe('발표 신청 처리', () => {
  it('요청하는 동안 누른 칩을 잠근다', async () => {
    let finish!: () => void;
    vi.mocked(registerPresenter).mockReturnValueOnce(new Promise((resolve) => (finish = () => resolve(null))));
    setup(false);
    const chip = screen.getByRole('button', { name: '1회차 발표자1 신청' });
    fireEvent.click(chip);
    expect(chip).toBeDisabled();
    expect(screen.getByRole('button', { name: '2회차 발표자1 신청' })).toBeEnabled();
    finish();
    await waitFor(() => expect(screen.getByRole('button', { name: '1회차 발표자1 신청' })).toBeEnabled());
  });

  it('누른 칸을 다른 크루가 먼저 가져갔으면 밀렸다고 알린다', async () => {
    vi.mocked(registerPresenter).mockRejectedValueOnce(
      new ApiError(409, '이미 다른 사람이 신청했습니다.', { errorCode: 'PRESENTER_SLOT_TAKEN' }),
    );
    setup(false);
    fireEvent.click(screen.getByRole('button', { name: '1회차 발표자1 신청' }));
    expect(await screen.findByRole('status')).toHaveTextContent('방금 다른 크루가 1회차 발표자1로 신청했습니다.');
  });

  it('그사이 회차가 시작했으면 시작해서 바꿀 수 없다고 알린다', async () => {
    vi.mocked(registerPresenter).mockRejectedValueOnce(
      new ApiError(409, '이미 시작한 회차입니다.', { errorCode: 'MEETING_ALREADY_STARTED' }),
    );
    setup(false);
    fireEvent.click(screen.getByRole('button', { name: '1회차 발표자1 신청' }));
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('이미 시작한 회차라 바꿀 수 없습니다.');
    expect(status).not.toHaveTextContent('다른 크루가');
  });

  it('같은 회차 다른 칸에 이미 들어가 있으면 서버 문구를 보인다', async () => {
    vi.mocked(registerPresenter).mockRejectedValueOnce(
      new ApiError(409, '이 회차에는 이미 발표자로 들어가 있습니다.', { errorCode: 'PRESENTER_ALREADY_ASSIGNED' }),
    );
    setup(false);
    fireEvent.click(screen.getByRole('button', { name: '1회차 발표자1 신청' }));
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('이 회차에는 이미 발표자로 들어가 있습니다.');
    expect(status).not.toHaveTextContent('다시 시도');
  });

  it('그 밖의 실패는 다른 크루 탓으로 돌리지 않고 다시 시도하라고 알린다', async () => {
    vi.mocked(registerPresenter).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    setup(false);
    fireEvent.click(screen.getByRole('button', { name: '1회차 발표자1 신청' }));
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('신청하지 못했습니다. 다시 시도해 주세요.');
    expect(status).not.toHaveTextContent('다른 크루가');
  });

  it('신청 취소 단추는 24px 이상 누를 자리를 둔다', () => {
    const mine = {
      ...data,
      meetings: data.meetings.map((m, i) =>
        i === 0 ? { ...m, presenter1: { participantId: 1, name: '테스트', active: true } } : m,
      ),
    };
    setup(false, mine);
    expect(screen.getByRole('button', { name: '1회차 발표자1 신청 취소' })).toHaveAttribute('data-size', 'xs');
  });
});

describe('일정 표 모양', () => {
  const kickoff = {
    ...data.meetings[0]!,
    id: 9,
    type: 'KICKOFF',
    number: 0,
    scheduledAt: '2026-11-01T11:30:00Z',
    title: '킥오프',
  };
  const withKickoff = { ...data, meetings: [kickoff, ...data.meetings] };

  it('킥오프 줄은 회차 칸에 「킥오프」를 쓰고, 제목 칸에는 따로 적은 제목만 둔다', () => {
    setup(false, withKickoff);
    const row = screen.getAllByRole('row').find((r) => within(r).queryByText('킥오프'))!;
    const cells = within(row).getAllByRole('cell');
    expect(cells[0]).toHaveTextContent('킥오프');
    expect(within(row).getAllByText('킥오프')).toHaveLength(1);
  });

  it('제목 열이 있어도 킥오프의 기본 제목은 「-」로 둔다', () => {
    setup(true, withKickoff);
    const row = screen.getAllByRole('row').find((r) => within(r).queryByText('킥오프'))!;
    const cells = within(row).getAllByRole('cell');
    // 체크박스 · 회차 · 일자 · 시각 · 제목
    expect(cells[4]).toHaveTextContent(/^-$/);
    expect(within(row).getAllByText('킥오프')).toHaveLength(1);
  });

  it('정규 회차의 제목이 「킥오프」여도 킥오프로 보지 않는다', () => {
    setup(false, {
      ...withKickoff,
      meetings: withKickoff.meetings.map((m) => (m.id === 2 ? { ...m, title: '킥오프' } : m)),
    });
    const second = screen.getAllByRole('row').find((r) => within(r).queryByText('2'))!;
    expect(within(second).getByText('킥오프')).toBeInTheDocument();
    expect(screen.getAllByText('킥오프')).toHaveLength(2);
  });

  it('보기만 하는 표에 적은 제목이 하나도 없으면 제목 열을 두지 않는다', () => {
    setup(false, withKickoff);
    expect(screen.queryByRole('columnheader', { name: '제목' })).not.toBeInTheDocument();
  });

  it('제목이 하나라도 있으면 제목 열을 둔다', () => {
    setup(false, {
      ...withKickoff,
      meetings: withKickoff.meetings.map((m) => (m.id === 2 ? { ...m, title: '2장 데이터 모델' } : m)),
    });
    expect(screen.getByRole('columnheader', { name: '제목' })).toBeInTheDocument();
    expect(screen.getByText('2장 데이터 모델')).toBeInTheDocument();
  });

  it('고칠 수 있는 사람에게는 제목이 비어도 제목 열을 둔다', () => {
    setup(true, withKickoff);
    expect(screen.getByRole('columnheader', { name: '제목' })).toBeInTheDocument();
  });

  it('발표자 이름에는 마이크 표시를 붙이지 않는다', () => {
    const { container } = setup(false, {
      ...data,
      meetings: data.meetings.map((m, i) =>
        i === 0 ? { ...m, started: true, presenter1: { participantId: 2, name: '건우', active: true } } : m,
      ),
    });
    expect(screen.getByText('건우')).toBeInTheDocument();
    expect(container.querySelector('.lucide-mic')).toBeNull();
  });

  it('삭제 확인 창은 버튼과 같은 말 「삭제할까요?」로 묻는다', () => {
    setup();
    fireEvent.click(screen.getByRole('checkbox', { name: '1회차 선택' }));
    fireEvent.click(screen.getByRole('button', { name: '삭제' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText(/1회차\(.+\)를 삭제할까요\?/)).toBeInTheDocument();
    expect(dialog.queryByText(/지울까요/)).not.toBeInTheDocument();
  });
});

describe('DST review regressions', () => {
  it('retains the saved second occurrence after clearing and re-entering the same date and time', async () => {
    const original = '2026-11-01T06:30:00Z';
    setup(true, { ...data, meetings: [{ ...data.meetings[0], scheduledAt: original }] });
    setTime('1회차 시작 시각 (EST)', '', screen);
    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
    setTime('1회차 시작 시각 (EST)', '01:30', screen);
    fireEvent.change(screen.getByLabelText('1회차 일자 (EST)'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('1회차 일자 (EST)'), { target: { value: '2026-11-01' } });
    pickZone('Asia/Seoul');
    expect(timeValue('1회차 시작 시각 (KST)', screen)).toBe('15:30');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(updateStudyMeeting).toHaveBeenCalledWith(
        20,
        1,
        expect.objectContaining({ scheduledAt: '2026-11-01T06:30:00.000Z' }),
      ),
    );
  });

  it('asks before saving a newly entered ambiguous time and saves the selected occurrence', async () => {
    setup(true, { ...data, meetings: [{ ...data.meetings[0], scheduledAt: '2026-11-01T07:30:00Z' }] });
    setTime('1회차 시작 시각 (EST)', '01:30', screen);
    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
    expect(screen.getByLabelText('일정 표시 시간대')).toBeDisabled();
    expect(screen.getByLabelText('1회차 시각 구분')).toHaveValue('');
    fireEvent.change(screen.getByLabelText('1회차 시각 구분'), { target: { value: '2026-11-01T06:30:00.000Z' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(updateStudyMeeting).toHaveBeenCalledWith(
        20,
        1,
        expect.objectContaining({ scheduledAt: '2026-11-01T06:30:00.000Z' }),
      ),
    );
  });

  it('shows the one-year group-calendar limit before adding and accepts the corrected end date', () => {
    setup(true, { ...data, meetings: [] });
    fireEvent.click(screen.getByRole('button', { name: '회차 추가' }));
    const modal = within(screen.getByRole('dialog'));
    fireEvent.change(modal.getByRole('textbox', { name: /일자/ }), { target: { value: '2027-11-05' } });
    setTime(/시작 시각/, '10:30', modal);
    fireEvent.click(modal.getByRole('button', { name: '매일' }));
    // 서울 반의 달력에서 1년 뒤를 넘는 날은 거부한다.
    fireEvent.change(modal.getByRole('textbox', { name: /종료일/ }), { target: { value: '2028-11-06' } });
    expect(modal.getByText(/반복은 시작 일자부터/)).toBeInTheDocument();
    expect(modal.getByRole('button', { name: '추가' })).toBeDisabled();
    expect(createStudyMeetings).not.toHaveBeenCalled();
    fireEvent.change(modal.getByRole('textbox', { name: /종료일/ }), { target: { value: '2028-11-05' } });
    // 서울 반은 윤년을 포함한 1년의 양 끝 날짜까지 하루 한 회차다.
    expect(modal.getByRole('button', { name: '회차 367개 추가' })).toBeEnabled();
  });

  it('carries an explicitly selected recurring occurrence through preview, pending rows, and the API', async () => {
    setup(true, { ...data, meetings: [] }, { ...group, timeZone: 'America/New_York' });
    fireEvent.click(screen.getByRole('button', { name: '회차 추가' }));
    const modal = within(screen.getByRole('dialog'));
    fireEvent.change(modal.getByRole('textbox', { name: /일자/ }), { target: { value: '2026-11-01' } });
    setTime(/시작 시각/, '01:30', modal);
    fireEvent.click(modal.getByRole('button', { name: '매일' }));
    fireEvent.change(modal.getByRole('textbox', { name: /종료일/ }), { target: { value: '2026-11-02' } });
    expect(modal.getByRole('button', { name: '추가' })).toBeDisabled();
    fireEvent.change(modal.getByLabelText('2026-11-01 시각 구분'), { target: { value: '2026-11-01T06:30:00.000Z' } });
    expect(modal.queryByText(/내 시간 /)).not.toBeInTheDocument();
    fireEvent.click(modal.getByRole('button', { name: '회차 2개 추가' }));
    fireEvent.click(await screen.findByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(createStudyMeetings).toHaveBeenCalledWith(
        20,
        expect.objectContaining({ scheduledAts: ['2026-11-01T06:30:00.000Z', '2026-11-02T06:30:00.000Z'] }),
      ),
    );
  });
});

describe('보충 전 회원의 쓰기 (리뷰 10)', () => {
  const assign = vi.fn();
  beforeEach(() => {
    assign.mockClear();
    vi.stubGlobal('location', { ...window.location, pathname: '/ko/my/joined/20/schedule', search: '', hash: '', assign });
    setUser({
      id: 1,
      nickname: '테스트',
      email: 'test@example.com',
      picture: null,
      role: 'MEMBER',
      timeZone: 'Asia/Seoul',
      onboardingCompletedAt: '2026-01-01T00:00:00Z',
      profileCompleted: false,
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  const backfill = `/ko/onboarding?step=profile&next=${encodeURIComponent('/ko/my/joined/20/schedule')}`;

  it('발표 신청을 누르면 요청을 보내지 않고 보충 입력으로 안내한다', () => {
    setup(false);
    fireEvent.click(screen.getByRole('button', { name: '1회차 발표자1 신청' }));

    expect(registerPresenter).not.toHaveBeenCalled();
    expect(assign).toHaveBeenCalledWith(backfill);
  });

  it('일정을 고치기 시작하는 순간 안내하고 저장 요청은 보내지 않는다', () => {
    setup();
    fireEvent.change(screen.getByLabelText('1회차 제목'), { target: { value: '보충' } });

    expect(assign).toHaveBeenCalledWith(backfill);
    expect(updateStudyMeeting).not.toHaveBeenCalled();
  });

  it('기존 일정은 그대로 읽을 수 있다 — 보기만 해서는 안내하지 않는다', () => {
    setup();

    expect(screen.getByLabelText('1회차 제목')).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
  });

  it('완성 여부를 모르는 옛 세션이 서버에서 PROFILE_REQUIRED 로 막히면 보충 입력으로 안내한다', async () => {
    setUser({ id: 1, nickname: '테스트', email: 'test@example.com', picture: null, role: 'MEMBER', timeZone: 'Asia/Seoul', onboardingCompletedAt: '2026-01-01T00:00:00Z' });
    vi.mocked(registerPresenter).mockRejectedValueOnce(
      new ApiError(403, '프로필을 입력해 주세요.', { errorCode: 'PROFILE_REQUIRED' }),
    );
    setup(false);
    fireEvent.click(screen.getByRole('button', { name: '1회차 발표자1 신청' }));

    await waitFor(() => expect(assign).toHaveBeenCalledWith(backfill));
    expect(screen.queryByText(/신청하지 못했습니다/)).not.toBeInTheDocument();
  });
});
