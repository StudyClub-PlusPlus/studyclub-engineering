import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { EventDetailView } from './EventDetailView';
import type { ApiEventDetail } from './repository';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/features/profile/use-display-timezone', () => ({ useDisplayTimeZone: () => 'Asia/Seoul' }));
vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));
vi.mock('./queries', () => ({
  useEventDetail: (_id: number, initial: ApiEventDetail) => ({ data: initial, refetch: vi.fn(), isFetching: false }),
  useSubmitEventRegistration: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCancelEventRegistration: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useMyEventRegistration: () => ({ data: undefined, refetch: vi.fn() }),
}));

afterEach(cleanup);

const event: ApiEventDetail = {
  eventId: 1,
  title: '온라인 밋업',
  summary: '소개',
  description: '본문',
  timeZone: 'Asia/Seoul',
  startsAt: '2099-12-05T10:00:00Z',
  endsAt: null,
  effectiveEndsAt: '2099-12-05T15:00:00Z',
  deadlineAt: '2099-12-03T10:00:00Z',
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
