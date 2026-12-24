import { DayAttendanceBoard, applyMarkdown } from '@studyclub/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import { detailToForm } from '@/features/studies/form-schema';
import { StudyCreateDialog } from '@/features/studies/StudyCreateDialog';
import type { ApiStudyDetail } from '@/features/studies/types';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
afterEach(() => vi.restoreAllMocks());

const open = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <StudyCreateDialog open onClose={vi.fn()} />
    </QueryClientProvider>,
  );

it('클럽을 고르면 서버의 기본 기간을 채우고, 스터디로 돌아가면 비운다', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
    String(input).includes('club-period')
      ? Response.json({ startDate: '2027-01-04', endDate: '2027-01-31' })
      : Response.json({ items: [], total: 0 }),
  );
  open();
  await userEvent.click(screen.getByRole('radio', { name: '클럽' }));

  await waitFor(() => expect(screen.getByRole('textbox', { name: /진행 시작일/ })).toHaveValue('2027-01-04'));
  expect(screen.getByRole('textbox', { name: /진행 종료일/ })).toHaveValue('2027-01-31');
  expect(screen.getByRole('textbox', { name: /프로그램 제목/ })).toBeRequired();

  await userEvent.click(screen.getByRole('radio', { name: '스터디' }));
  expect(screen.getByRole('textbox', { name: /진행 시작일/ })).toHaveValue('');
});

it('상세 설명은 미리보기에서 마크다운으로 보인다', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ items: [], total: 0 }));
  open();
  fireEvent.change(screen.getByRole('textbox', { name: '상세 설명' }), { target: { value: '## 목표' } });
  await userEvent.click(screen.getByRole('tab', { name: '미리보기' }));

  expect(screen.getByRole('heading', { level: 2, name: '목표' })).toBeInTheDocument();
});

it('서식 단추는 고른 구간을 감싸고 줄 서식은 줄 머리에 붙인다', () => {
  expect(applyMarkdown('안녕 하세요', 0, 2, 'bold')).toEqual({ value: '**안녕** 하세요', start: 2, end: 4 });
  expect(applyMarkdown('하나\n둘', 0, 4, 'ordered').value).toBe('1. 하나\n2. 둘');
  expect(applyMarkdown('', 0, 0, 'heading')).toEqual({ value: '## ', start: 3, end: 3 });
});

it('클럽 기수의 날짜는 운영자 시간대와 관계없이 한국 날짜다', () => {
  const detail = {
    studyKind: 'CLUB',
    startAt: '2027-01-03T15:00:00Z',
    endAt: '2027-01-31T15:00:00Z',
    recruitDeadlineAt: null,
    kickoffAt: null,
    recruitmentTimeZones: { mode: 'unset', zones: [] },
  } as unknown as ApiStudyDetail;

  expect(detailToForm(detail, 'America/Los_Angeles')).toMatchObject({ startAt: '2027-01-04', endAt: '2027-01-31' });
});

it('출석 판은 넘겨받은 날짜를 열로 둔다 — 다음 달 날짜는 달을 함께 적는다', () => {
  render(
    <DayAttendanceBoard
      month='2027-03'
      days={['2027-03-31', '2027-04-01']}
      today='2027-04-02'
      members={[]}
      book={{}}
      note='안내'
    />,
  );
  expect(screen.getByText('4/1')).toBeInTheDocument();
  expect(screen.getByText('31')).toBeInTheDocument();
});
