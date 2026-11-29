import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AddMeetingDialog } from './AddMeetingDialog';
import type { ScheduleGroup } from './meetings';

const viewer = vi.hoisted(() => ({ zone: 'America/Toronto' }));
vi.mock('@/lib/use-display-timezone', () => ({ useDisplayTimeZone: () => viewer.zone }));
const group: ScheduleGroup = {
  id: '1',
  title: '목요일반',
  time: { weekdays: [4], time: '20:00', tz: 'Asia/Seoul' },
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-03-10T12:00:00Z'));
  viewer.zone = 'America/Toronto';
});
afterEach(() => vi.useRealTimers());

describe('회차 추가 시간대 안내', () => {
  it('입력칸 바로 아래에 내 지역 시각을 보여주고 반복 설정이 미완성이어도 유지한다', () => {
    render(<AddMeetingDialog group={group} existing={[]} onCancel={vi.fn()} onAdd={vi.fn()} />);
    const hint = screen.getByText('토론토(ET) 기준 · 2027-03-11 (목) 06:00');
    expect(hint).toHaveAttribute('aria-live', 'polite');
    expect(
      hint.compareDocumentPosition(screen.getByRole('group', { name: '반복' })) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: /종료일/ }), { target: { value: '' } });
    expect(hint).toBeVisible();
  });

  it('서머타임으로 달라지는 첫 회차 날짜와 변경 전후 시각을 보여준다', () => {
    render(<AddMeetingDialog group={group} existing={[]} onCancel={vi.fn()} onAdd={vi.fn()} />);
    expect(screen.getByRole('status')).toHaveTextContent(
      '2027-03-18 (목) 회차부터 토론토(ET) 기준 06:00 → 07:00 · 서머타임',
    );
  });

  it('반과 조회 시간대가 같으면 변환 안내와 서머타임 안내를 숨긴다', () => {
    viewer.zone = 'Asia/Seoul';
    render(<AddMeetingDialog group={group} existing={[]} onCancel={vi.fn()} onAdd={vi.fn()} />);
    expect(screen.queryByText(/기준 · 2027/)).not.toBeInTheDocument();
    expect(screen.queryByText(/회차부터/)).not.toBeInTheDocument();
  });
});
