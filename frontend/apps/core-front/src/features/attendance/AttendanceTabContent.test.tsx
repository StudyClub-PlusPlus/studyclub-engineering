import type { Study } from '@studyclub/types';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AttendanceTabContent } from './AttendanceTabContent';
import type { ApiAttendance } from './types';

const group = { id: '31', name: '기본반', timeZone: 'Asia/Seoul', startAt: '2026-10-01T11:00:00Z' };

const attendance: ApiAttendance = {
  study: { id: 7, title: '끝난 스터디', participantCount: 2, totalMeetings: 1, avgAttendanceRate: null },
  meetings: [{ id: 501, scheduledAt: '2026-10-08T11:00:00Z' }],
  participants: [
    {
      participantId: 11,
      displayName: '네비',
      participantRole: 'LEADER',
      captain: false,
      participantStatus: 'COMPLETED',
      leftAt: null,
      attendances: [{ meetingId: 501, status: 'PRESENT' }],
      attendanceRate: 1,
    },
    {
      participantId: 12,
      displayName: '크루',
      participantRole: 'MEMBER',
      captain: false,
      participantStatus: 'COMPLETED',
      leftAt: null,
      attendances: [{ meetingId: 501, status: 'ABSENT' }],
      attendanceRate: 0,
    },
  ],
};

describe('AttendanceTabContent', () => {
  beforeEach(() => {
    // 표 가로 스크롤 그림자를 재는 데 쓴다 — jsdom 에는 없다
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
  });

  it('끝난 스터디의 완료 크루도 골라서 일괄 변경할 수 있지만, 참여 중단은 잠근다', async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AttendanceTabContent
          study={{ id: '7' } as Study}
          groupId={31}
          group={group}
          attendanceData={attendance}
          refetchAttendance={async () => undefined}
          canEdit
        />
      </QueryClientProvider>,
    );

    await user.click(screen.getByRole('checkbox', { name: '크루 선택' }));

    expect(screen.getByRole('combobox', { name: '바꿀 출석 상태' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '참여 중단' })).toBeDisabled();
    expect(screen.getByText('끝난 스터디에서는 참여 중단할 수 없습니다.')).toBeInTheDocument();
  });

  it('킥오프 칸은 출석 API 의 type 으로 판정한다 — 회차 목록과 시각을 맞추지 않아도', () => {
    const withKickoff: ApiAttendance = {
      ...attendance,
      meetings: [
        { id: 500, scheduledAt: '2026-10-01T11:00:00Z', type: 'KICKOFF' },
        { id: 501, scheduledAt: '2026-10-08T11:00:00Z', type: 'REGULAR' },
      ],
    };
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AttendanceTabContent
          study={{ id: '7' } as Study}
          groupId={31}
          group={group}
          attendanceData={withKickoff}
          refetchAttendance={async () => undefined}
          canEdit
        />
      </QueryClientProvider>,
    );

    expect(screen.getAllByText('킥오프').length).toBeGreaterThan(0);
  });
});
