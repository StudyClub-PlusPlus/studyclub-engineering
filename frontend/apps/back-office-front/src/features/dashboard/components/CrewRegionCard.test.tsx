import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CrewRegionCard } from './CrewRegionCard';
import type { ApiCrewTimezones } from '@/features/dashboard/types';

const data: ApiCrewTimezones = {
  asOf: '2026-11-28T12:00:00Z',
  totalCrew: 100,
  timeZoneGroups: [
    { code: 'Asia/Seoul', count: 60, percentage: 60 },
    { code: 'America/Los_Angeles', count: 20, percentage: 20 },
    {
      code: 'other',
      count: 20,
      percentage: 20,
      breakdown: [
        { code: 'America/Toronto', count: 12, percentage: 12 },
        { code: 'Europe/London', count: 8, percentage: 8 },
      ],
    },
  ],
};

describe('시간대 분포의 기타', () => {
  it('마우스와 키보드 포커스에서는 요약만 보이고 클릭으로 상세를 펼치고 접는다', () => {
    render(<CrewRegionCard query={{ data, isError: false }} />);
    const button = screen.getByRole('button', { name: /기타/ });
    fireEvent.mouseEnter(button);
    expect(screen.getByRole('tooltip')).toHaveTextContent('20명 · 20% · 2개 시간대');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: '기타 시간대 상세' })).not.toBeInTheDocument();
    fireEvent.mouseLeave(button);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    fireEvent.focus(button);
    expect(screen.getByRole('tooltip')).toBeVisible();
    fireEvent.keyDown(button, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveTextContent('⌃');
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    const details = screen.getByRole('list', { name: '기타 시간대 상세' });
    const toronto = within(details).getByText('캐나다 · 토론토').closest('li')!;
    expect(within(toronto).getByText('12%')).toBeVisible();
    expect(within(toronto).getByText('12명')).toBeVisible();
    fireEvent.click(button);
    expect(button).toHaveTextContent('⌄');
    expect(screen.queryByRole('list', { name: '기타 시간대 상세' })).not.toBeInTheDocument();
  });

  it('범례의 지역 이름을 플레이그라운드와 같은 국가·도시로 표시한다', () => {
    render(<CrewRegionCard query={{ data, isError: false }} />);
    expect(screen.getByText('한국 · 서울')).toBeVisible();
    expect(screen.getByText('미국 · 로스앤젤레스')).toBeVisible();
  });
});
