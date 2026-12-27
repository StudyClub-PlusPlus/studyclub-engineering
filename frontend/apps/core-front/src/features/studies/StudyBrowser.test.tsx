import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { StudyBrowser } from './StudyBrowser';

const setFilters = vi.fn();
const scrollTo = vi.fn();
const DEFAULTS = { q: '', status: 'all', category: 'all', tz: 'all', page: '1' };
let filters = DEFAULTS;
let result: { data: { study_id: number }[] | undefined; isFetching: boolean; isError: boolean };
const studiesOf = (count: number) => Array.from({ length: count }, (_, i) => ({ study_id: i + 1 }));

vi.mock('@/lib/use-url-state', () => ({ useUrlState: () => [filters, setFilters] }));
vi.mock('@/features/studies/queries', () => ({
  useStudies: () => result,
  useRecruitmentZones: () => ({ isSuccess: false, isError: false }),
}));
vi.mock('@/features/feedback/StudyFeedbackButton', () => ({ StudyFeedbackButton: () => null }));
vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));
vi.mock('./StudyListCard', () => ({
  StudyListCard: ({ study, index }: { study: { study_id: number }; index: number }) => (
    <article data-index={index}>스터디 {study.study_id}</article>
  ),
}));

beforeEach(() => {
  vi.useFakeTimers();
  setFilters.mockClear();
  scrollTo.mockClear();
  vi.stubGlobal('scrollTo', scrollTo);
  filters = DEFAULTS;
  result = { data: [], isFetching: false, isError: false };
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const cards = () => screen.queryAllByRole('article').map((card) => card.textContent);

it('버튼 없이, 입력이 멈추면 검색한다', () => {
  render(<StudyBrowser locale='ko' />);
  const box = screen.getByRole('searchbox');

  fireEvent.change(box, { target: { value: '리' } });
  fireEvent.change(box, { target: { value: '리트코드' } });
  expect(setFilters).not.toHaveBeenCalled();

  act(() => vi.advanceTimersByTime(300));
  expect(setFilters).toHaveBeenCalledTimes(1);
  expect(setFilters).toHaveBeenCalledWith({ q: '리트코드', page: '1' });
});

it('검색어 지우기는 다른 필터를 남긴다', () => {
  filters = { ...DEFAULTS, q: '리트코드', status: 'recruiting' };
  render(<StudyBrowser locale='ko' />);

  fireEvent.click(screen.getAllByRole('button', { name: '검색어 지우기' })[0]!);

  expect(setFilters).toHaveBeenCalledWith({ q: '', page: '1' });
});

it('한 페이지에 12개씩 보이고, 주소의 페이지를 그린다', () => {
  result.data = studiesOf(30);
  filters = { ...DEFAULTS, page: '3' };
  render(<StudyBrowser locale='ko' />);

  expect(cards()).toEqual(['스터디 25', '스터디 26', '스터디 27', '스터디 28', '스터디 29', '스터디 30']);
  expect(screen.getAllByRole('article')[0]!.getAttribute('data-index')).toBe('24');
  expect(screen.getByRole('button', { name: '3' }).getAttribute('aria-current')).toBe('page');
  expect(setFilters).not.toHaveBeenCalled();
});

it('페이지를 고르면 주소에 쓰고 맨 위로 올라간다', () => {
  result.data = studiesOf(30);
  render(<StudyBrowser locale='ko' />);
  expect(cards()).toHaveLength(12);

  fireEvent.click(screen.getByRole('button', { name: '다음 페이지' }));

  expect(setFilters).toHaveBeenCalledWith({ page: '2' });
  expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
});

it('한 페이지에 다 들어가면 페이지 번호가 없다', () => {
  result.data = studiesOf(12);
  render(<StudyBrowser locale='ko' />);

  expect(screen.queryByRole('navigation')).toBeNull();
});

it.each(['4', '0', 'abc', '1.5', '2.0', '02', '0x2', '1e0', ' 2', '2 '])('없는 페이지(%s)는 1페이지를 그리고 주소에서 뺀다', (page) => {
  result.data = studiesOf(30);
  filters = { ...DEFAULTS, page };
  render(<StudyBrowser locale='ko' />);

  expect(cards()[0]).toBe('스터디 1');
  expect(setFilters).toHaveBeenCalledWith({ page: '1' });
});

it.each([
  ['첫 응답 전', { data: undefined, isFetching: true, isError: false }],
  ['다시 받는 중', { data: studiesOf(12), isFetching: true, isError: false }],
  ['조회 실패', { data: undefined, isFetching: false, isError: true }],
])('%s에는 주소의 페이지를 지우지 않는다', (_, state) => {
  result = state;
  filters = { ...DEFAULTS, page: '3' };
  render(<StudyBrowser locale='ko' />);

  expect(setFilters).not.toHaveBeenCalled();
});

it('상태·카테고리를 바꾸면 1페이지로 돌아간다', () => {
  result.data = studiesOf(30);
  filters = { ...DEFAULTS, page: '2' };
  render(<StudyBrowser locale='ko' />);

  fireEvent.click(screen.getByText('모집 중'));
  expect(setFilters).toHaveBeenLastCalledWith({ status: 'recruiting', page: '1' });

  fireEvent.click(screen.getByText('알고리즘'));
  expect(setFilters).toHaveBeenLastCalledWith({ category: 'ALGORITHM', page: '1' });
});

it('검색어가 그대로면 Enter 를 눌러도 보던 페이지다', () => {
  result.data = studiesOf(30);
  filters = { ...DEFAULTS, q: '리트코드', page: '2' };
  render(<StudyBrowser locale='ko' />);

  fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Enter' });

  expect(setFilters).toHaveBeenCalledWith({ q: '리트코드' });
});

const saved = () => sessionStorage.getItem('sc_study_list');

it('보고 있는 목록 조건을 저장한다', () => {
  result.data = studiesOf(30);
  filters = { q: '리트 코드', status: 'recruiting', category: 'ALGORITHM', tz: 'Asia/Seoul', page: '2' };
  render(<StudyBrowser locale='ko' />);

  expect(Object.fromEntries(new URLSearchParams(saved()!))).toEqual(filters);
});

it('기본값과 없는 페이지는 저장하지 않는다', () => {
  result.data = studiesOf(30);
  filters = { ...DEFAULTS, page: '9' };
  render(<StudyBrowser locale='ko' />);

  expect(saved()).toBe('');
});

it('저장소가 막혀 있어도 목록을 그린다', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('blocked', 'SecurityError');
  });
  result.data = studiesOf(3);
  render(<StudyBrowser locale='ko' />);

  expect(cards()).toHaveLength(3);
});
