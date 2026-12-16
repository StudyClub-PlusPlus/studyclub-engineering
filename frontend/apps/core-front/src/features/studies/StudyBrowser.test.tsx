import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { StudyBrowser } from './StudyBrowser';

const setFilters = vi.fn();
let filters = { q: '', status: 'all', category: 'all', tz: 'all' };

vi.mock('@/lib/use-url-state', () => ({ useUrlState: () => [filters, setFilters] }));
vi.mock('@/features/studies/queries', () => ({
  useStudies: () => ({ data: [], isFetching: false, isError: false }),
  useRecruitmentZones: () => ({ isSuccess: false, isError: false }),
}));
vi.mock('@/features/feedback/StudyFeedbackButton', () => ({ StudyFeedbackButton: () => null }));
vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));

beforeEach(() => {
  vi.useFakeTimers();
  setFilters.mockClear();
  filters = { q: '', status: 'all', category: 'all', tz: 'all' };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('버튼 없이, 입력이 멈추면 검색한다', () => {
  render(<StudyBrowser locale='ko' />);
  const box = screen.getByRole('searchbox');

  fireEvent.change(box, { target: { value: '리' } });
  fireEvent.change(box, { target: { value: '리트코드' } });
  expect(setFilters).not.toHaveBeenCalled();

  act(() => vi.advanceTimersByTime(300));
  expect(setFilters).toHaveBeenCalledTimes(1);
  expect(setFilters).toHaveBeenCalledWith({ q: '리트코드' });
});

it('검색어 지우기는 다른 필터를 남긴다', () => {
  filters = { q: '리트코드', status: 'recruiting', category: 'all', tz: 'all' };
  render(<StudyBrowser locale='ko' />);

  fireEvent.click(screen.getAllByRole('button', { name: '검색어 지우기' })[0]!);

  expect(setFilters).toHaveBeenCalledWith({ q: '' });
});
