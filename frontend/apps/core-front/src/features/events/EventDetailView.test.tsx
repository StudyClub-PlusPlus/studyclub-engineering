import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { EventDetailView } from './EventDetailView';
import type { ApiEventDetail } from './repository';
import { viewerSchedule, eventSchedule } from './schedule.fixture';
import { track } from '@/lib/analytics';

const routerReplace = vi.fn();
const routerPush = vi.fn();
const detailQuery: { data?: ApiEventDetail; isPlaceholderData: boolean; isFetching: boolean } = {
  isPlaceholderData: false,
  isFetching: false,
};

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, replace: routerReplace }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));
vi.mock('./queries', () => ({
  useEventDetail: (_id: number, initial: ApiEventDetail) => ({
    data: detailQuery.data ?? initial,
    refetch: vi.fn(),
    isFetching: detailQuery.isFetching,
    isPlaceholderData: detailQuery.isPlaceholderData,
  }),
  useSubmitEventRegistration: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCancelEventRegistration: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useMyEventRegistration: () => ({ data: undefined, refetch: vi.fn() }),
}));

beforeEach(() => {
  routerReplace.mockClear();
  routerPush.mockClear();
  detailQuery.data = undefined;
  detailQuery.isPlaceholderData = false;
  detailQuery.isFetching = false;
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.history.replaceState({}, '', '/');
});

const event: ApiEventDetail = {
  eventId: 1,
  title: '온라인 밋업',
  summary: '소개',
  description: '본문',
  timeZone: 'Europe/London',
  viewerSchedule,
  eventSchedule,
  startsAt: '2027-01-15T19:00:00Z',
  endsAt: null,
  effectiveEndsAt: '2027-01-16T00:00:00Z',
  deadlineAt: '2027-01-14T19:00:00Z',
  format: 'HYBRID',
  offline: { location: '테스트 장소' },
  online: {},
  confirmation: 'AUTO',
  displayStatus: 'RECRUITING',
  seats: [{ channel: 'ONLINE', capacity: 10, remaining: 9 }],
  questions: [],
  questionVersion: '1',
  canApply: false,
  applyBlockedReason: 'ALREADY_REGISTERED',
  myRegistration: {
    registrationId: 3,
    status: 'CONFIRMED',
    channel: 'ONLINE',
    createdAt: '2026-11-28T12:00:00Z',
    canCancel: true,
    cancelBlockedReason: null,
    canAddToCalendar: false,
    onlineLinkVisible: true,
    onlineUrl: 'https://example.com/event',
  },
};

describe('참가 상태에 맞는 온라인 참여 안내', () => {
  it.each([
    ['ko', '내 신청 내역에서 온라인 참여 링크를 확인해 주세요.', '온라인 참여 링크 열기'],
    ['en', 'Find your online join link under My application.', 'Open join link'],
  ] as const)('확정된 온라인 참가자는 링크 위치를 안내받는다 (%s)', (locale, guidance, linkLabel) => {
    render(<EventDetailView eventId={1} locale={locale} initial={event} />);
    expect(screen.getByText(guidance)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: linkLabel })).toHaveAttribute('href', 'https://example.com/event');
    expect(screen.queryByText('참가 확정 후 참여 링크를 확인할 수 있어요.')).not.toBeInTheDocument();
  });

  it('확정됐어도 링크가 아직 없으면 추후 안내를 표시한다', () => {
    const initial = {
      ...event,
      myRegistration: { ...event.myRegistration!, onlineLinkVisible: false, onlineUrl: null },
    };
    render(<EventDetailView eventId={1} locale='ko' initial={initial} />);
    expect(screen.getAllByText('참여 링크는 운영진이 추후 안내해 드려요.')).toHaveLength(2);
    expect(screen.queryByText('참가 확정 후 참여 링크를 확인할 수 있어요.')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '온라인 참여 링크 열기' })).not.toBeInTheDocument();
  });

  it.each(['PENDING', 'CANCELLED', 'DECLINED'] as const)(
    '%s 신청자는 링크 위치 안내와 링크를 받지 않는다',
    (status) => {
      const initial = {
        ...event,
        myRegistration: { ...event.myRegistration!, status, onlineLinkVisible: false, onlineUrl: null },
      };
      render(<EventDetailView eventId={1} locale='ko' initial={initial} />);
      expect(screen.getByText('참가 확정 후 참여 링크를 확인할 수 있어요.')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: '온라인 참여 링크 열기' })).not.toBeInTheDocument();
    },
  );

  it('오프라인 확정자는 온라인 링크 대신 장소를 확인한다', () => {
    const initial = {
      ...event,
      myRegistration: {
        ...event.myRegistration!,
        channel: 'OFFLINE' as const,
        onlineLinkVisible: false,
        onlineUrl: null,
      },
    };
    render(<EventDetailView eventId={1} locale='ko' initial={initial} />);
    expect(screen.getByText('장소: 테스트 장소')).toBeInTheDocument();
    expect(screen.queryByText('내 신청 내역에서 온라인 참여 링크를 확인해 주세요.')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '온라인 참여 링크 열기' })).not.toBeInTheDocument();
  });
});

it('서울 일정과 마감을 표시하고 안내를 열면 런던 기준 시각을 보여준다', () => {
  render(<EventDetailView eventId={1} locale='ko' initial={event} />);
  expect(screen.getByText(/1월 16일.*04:00 KST/)).toBeInTheDocument();
  expect(screen.queryByText(/19:00 GMT/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '행사 기준 시간' }));
  expect(screen.getByText(/1월 15일.*19:00 GMT/)).toBeInTheDocument();
  expect(screen.getByText(/신청 마감.*1월 14일.*19:00 GMT/)).toBeInTheDocument();
});

it('약칭이 없는 시각에는 서버가 보낸 UTC 오프셋을 표시한다', () => {
  const startsAt = { ...viewerSchedule.startsAt, abbreviation: null, offsetLabel: 'UTC+05:45' };
  const initial = { ...event, viewerSchedule: { ...viewerSchedule, startsAt } };
  render(<EventDetailView eventId={1} locale='en' initial={initial} />);
  expect(screen.getByText(/04:00 UTC\+05:45/)).toBeInTheDocument();
});

describe('구글 캘린더에 추가', () => {
  const addable = { ...event, myRegistration: { ...event.myRegistration!, canAddToCalendar: true } };

  it('서버가 canAddToCalendar 를 false 로 주면 버튼을 두지 않는다', () => {
    render(<EventDetailView eventId={1} locale='ko' initial={event} />);
    expect(screen.queryByRole('link', { name: '구글 캘린더에 추가' })).not.toBeInTheDocument();
  });

  it('true 면 내 신청 내역 옆에 새 탭 일정 만들기 링크를 둔다', () => {
    render(<EventDetailView eventId={1} locale='ko' initial={addable} />);
    const link = screen.getByRole('link', { name: '구글 캘린더에 추가' });
    expect(link).toHaveAttribute('target', '_blank');
    const url = new URL(link.getAttribute('href')!);
    expect(url.searchParams.get('text')).toBe('온라인 밋업');
    expect(url.searchParams.get('dates')).toBe('20270115T190000Z/20270115T200000Z');
    expect(url.searchParams.get('location')).toBe('https://example.com/event');
    expect(url.searchParams.get('details')).toBe(
      `${window.location.origin}${window.location.pathname}\n\n종료 시각은 아직 정해지지 않았어요.`,
    );
  });

  it('영문 화면은 영문 이름으로 보인다', () => {
    render(<EventDetailView eventId={1} locale='en' initial={addable} />);
    expect(screen.getByRole('link', { name: 'Add to Google Calendar' })).toBeInTheDocument();
  });

  it('누르면 행사 번호와 함께 계측한다', () => {
    render(<EventDetailView eventId={1} locale='ko' initial={addable} />);
    fireEvent.click(screen.getByRole('link', { name: '구글 캘린더에 추가' }));
    expect(track).toHaveBeenCalledWith({
      name: 'Calendar Event Add Clicked',
      props: { surface: 'event', event_id: '1' },
    });
  });
});

describe('비로그인 행사 신청 — 로그인 주소에 신청 의도를 남긴다 (리뷰 8)', () => {
  it('신청하기를 누르면 로그인으로 보내며 돌아올 주소에 apply=1 이 붙는다', () => {
    window.history.replaceState({}, '', '/ko/events/1');
    const applicable: ApiEventDetail = { ...event, canApply: true, applyBlockedReason: null, myRegistration: null };
    render(<EventDetailView eventId={1} locale='ko' initial={applicable} />);

    fireEvent.click(screen.getAllByRole('button', { name: '행사 신청하기' })[0]!);

    expect(routerPush).toHaveBeenCalledWith(`/ko/login?next=${encodeURIComponent('/ko/events/1?apply=1')}`);
  });
});

describe('프로필 보충 입력을 마치고 돌아오면 신청 창을 연다 (?apply=1)', () => {
  const applicable: ApiEventDetail = { ...event, canApply: true, applyBlockedReason: null, myRegistration: null };

  function signIn() {
    window.localStorage.setItem(
      'sc_user',
      JSON.stringify({
        id: 7,
        email: 'member@example.com',
        nickname: '크루',
        picture: null,
        role: 'MEMBER',
        timeZone: 'Asia/Seoul',
        onboardingCompletedAt: '2026-01-01T00:00:00Z',
        profileCompleted: true,
      }),
    );
    window.history.replaceState({}, '', '/ko/events/1?apply=1');
  }

  it('로그인 없이 미리 그린 값(placeholder)일 때는 의도를 쓰지 않고 기다렸다가, 회원 기준 응답이 오면 연다', () => {
    signIn();
    detailQuery.isPlaceholderData = true;
    const view = render(<EventDetailView eventId={1} locale='ko' initial={{ ...applicable, canApply: false }} />);
    expect(routerReplace).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    detailQuery.data = applicable;
    detailQuery.isPlaceholderData = false;
    view.rerender(<EventDetailView eventId={1} locale='ko' initial={{ ...applicable, canApply: false }} />);
    expect(routerReplace).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('보충 입력 전의 옛 조회가 캐시에 남아 있어도, 돌아온 뒤 최신 조회가 끝나야 신청 창을 연다', () => {
    signIn();
    const stale: ApiEventDetail = { ...applicable, canApply: false, applyBlockedReason: 'PROFILE_REQUIRED' };
    // 캐시된 옛 결과(placeholder 가 아니다)를 보여 주는 동안 최신 조회가 진행 중이다
    detailQuery.data = stale;
    detailQuery.isFetching = true;
    const view = render(<EventDetailView eventId={1} locale='ko' initial={stale} />);
    expect(routerReplace).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    detailQuery.data = applicable;
    detailQuery.isFetching = false;
    view.rerender(<EventDetailView eventId={1} locale='ko' initial={stale} />);
    expect(routerReplace).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('최신 조회가 끝났는데도 신청할 수 없으면 창 없이 apply 만 지운다 — 기존 신청·마감 상태가 우선이다', () => {
    signIn();
    const closed: ApiEventDetail = { ...applicable, canApply: false, applyBlockedReason: 'RECRUITMENT_CLOSED' };
    detailQuery.data = closed;
    detailQuery.isFetching = true;
    const view = render(<EventDetailView eventId={1} locale='ko' initial={closed} />);
    expect(routerReplace).not.toHaveBeenCalled();

    detailQuery.isFetching = false;
    view.rerender(<EventDetailView eventId={1} locale='ko' initial={closed} />);
    expect(routerReplace).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('회원 기준 응답이 신청할 수 없다고 하면 창을 열지 않고 주소의 apply 만 지운다', () => {
    signIn();
    render(<EventDetailView eventId={1} locale='ko' initial={{ ...applicable, canApply: false }} />);
    expect(routerReplace).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
