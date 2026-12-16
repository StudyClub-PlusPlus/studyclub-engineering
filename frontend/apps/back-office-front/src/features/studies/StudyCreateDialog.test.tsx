import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import { StudyConsole } from './StudyConsole';
import type { ApiStudyDetail } from './types';
import { EMPTY_FORM } from '@/features/studies/form-schema';
import { StudyCreateDialog } from '@/features/studies/StudyCreateDialog';

vi.mock('@/features/schedule/ScheduleTab', () => ({
  ScheduleTab: ({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) => (
    <>
      <input aria-label='일정 임시 입력' defaultValue='저장 전 일정' />
      <button onClick={() => onDirtyChange(true)}>일정 수정 시작</button>
    </>
  ),
}));

const legacyDetail: ApiStudyDetail = {
  id: 7,
  programId: 3,
  programTitle: '프로그램',
  title: '스터디',
  oneLineSummary: '소개',
  description: null,
  category: 'AI_ML',
  studyKind: 'STUDY',
  thumbnailUrl: null,
  status: 'ENDED',
  recruitStatus: null,
  curriculum: null,
  capacity: null,
  schedule: null,
  recruitmentTimeZones: { mode: 'unset', zones: [] },
  recruitmentTimeZoneLabel: '미정',
  recruitDeadlineFormatted: null,
  startAtFormatted: null,
  recruitDeadlineAt: null,
  startAt: null,
  endAt: null,
  endDate: null,
  canChangeEndAt: false,
  canClose: true,
  closeBlockedReason: null,
  discordLinked: false,
  discordChannelUrl: null,
  driveUrl: null,
  kickoffAt: null,
};

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/studies/7',
  useSearchParams: () => new URLSearchParams('tab=schedule'),
}));
afterEach(() => vi.restoreAllMocks());

it('복제 등록에 성공하면 서버가 Location으로 반환한 새 상세를 연다', async () => {
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input) =>
      String(input).includes('statuses=') || String(input).includes('study-programs')
        ? Response.json({ items: [], total: 0 })
        : new Response(null, { status: 201, headers: { Location: '/api/admin/studies/92' } }),
    );
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <StudyCreateDialog
        open
        onClose={onClose}
        initial={{
          ...EMPTY_FORM,
          sourceStudyId: 22,
          keepSourceThumbnail: false,
          title: '새 스터디',
          summary: '소개',
          category: 'AI_ML',
          deadline: '2030-12-01',
          endAt: '2030-12-31',
          kickoffAt: '2030-12-05',
          kickoffTime: '09:00',
        }}
      />
    </QueryClientProvider>,
  );

  await userEvent.click(screen.getByRole('button', { name: '등록' }));
  await waitFor(() => expect(push).toHaveBeenCalledWith('/studies/92?tab=form'));
  expect(onClose).toHaveBeenCalledOnce();
  const request = fetch.mock.calls.find(([, init]) => init?.method === 'POST');
  expect(JSON.parse(String(request?.[1]?.body))).toMatchObject({
    sourceStudyId: 22,
    keepSourceThumbnail: false,
    endAt: '2030-12-31',
    kickoffAt: '2030-12-05T00:00:00.000Z',
  });
});

const copiedForm = {
  ...EMPTY_FORM,
  sourceStudyId: 22,
  title: '작성 중인 스터디',
  summary: '소개',
  category: 'AI_ML',
  deadline: '2030-12-01',
  kickoffAt: '2030-12-05',
  kickoffTime: '09:00',
};

function renderCopyDialog() {
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <StudyCreateDialog open initial={copiedForm} onClose={onClose} />
    </QueryClientProvider>,
  );
  return onClose;
}

it('덮어쓰기 확인에서 Esc를 누르면 등록 입력을 유지한다', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ items: [], total: 0 }));
  const onClose = renderCopyDialog();
  await userEvent.selectOptions(screen.getByRole('combobox', { name: '종료 스터디 재활용' }), '');
  expect(screen.getByRole('dialog', { name: '입력한 내용을 바꿀까요?' })).toBeInTheDocument();

  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  expect(screen.queryByRole('textbox', { name: '제목' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: '취소' })).toHaveFocus();
  await userEvent.keyboard('{Escape}');
  expect(screen.getByRole('combobox', { name: '종료 스터디 재활용' })).toHaveFocus();

  expect(screen.queryByRole('dialog', { name: '입력한 내용을 바꿀까요?' })).not.toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: '제목' })).toHaveValue(copiedForm.title);
  expect(onClose).not.toHaveBeenCalled();
});

it.each([
  [404, 'NOT_FOUND', '스터디를 찾을 수 없습니다.', '원본 스터디를 찾을 수 없습니다. 다른 스터디를 선택해 주세요.'],
  [
    503,
    'STUDY_COPY_THUMBNAIL_FAILED',
    '썸네일을 교체하거나 제거한 뒤 다시 시도해 주세요.',
    '썸네일을 교체하거나 제거한 뒤 다시 시도해 주세요.',
  ],
])('복제 등록 오류 %s에서 오류별 안내와 입력을 유지한다', async (status, errorCode, errorMessage, notice) => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) =>
    init?.method === 'POST'
      ? Response.json({ errorCode, errorMessage }, { status })
      : Response.json({ items: [], total: 0 }),
  );
  const onClose = renderCopyDialog();
  await userEvent.click(screen.getByRole('button', { name: '등록' }));
  expect(await screen.findByText(notice)).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: '제목' })).toHaveValue(copiedForm.title);
  expect(onClose).not.toHaveBeenCalled();
});

it('늦게 완료된 클럽 조회가 새 프로그램 입력을 덮어쓰지 않는다', async () => {
  let finishClub!: (response: Response) => void;
  const club = new Promise<Response>((resolve) => {
    finishClub = resolve;
  });
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('study-programs'))
      return Response.json({ items: [{ programId: 1, title: '기존 클럽', latestStudyId: 9 }] });
    if (url.includes('/studies/9')) return club;
    return Response.json({ items: [], total: 0 });
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <StudyCreateDialog open onClose={vi.fn()} />
    </QueryClientProvider>,
  );
  await userEvent.click(screen.getByRole('radio', { name: '기존 클럽의 새 기수' }));
  await userEvent.selectOptions(screen.getByRole('combobox', { name: '프로그램 선택' }), '1');
  expect(fetch.mock.calls.some(([url]) => String(url).includes('/studies/9'))).toBe(true);
  await userEvent.click(screen.getByRole('radio', { name: '새 프로그램' }));
  const title = screen.getByRole('textbox', { name: '제목' });
  await userEvent.clear(title);
  await userEvent.type(title, '새 프로그램 입력');
  // 늦은 응답이 이전 폼으로 돌아가게 만드는 효과를 확인할 수 있도록 요청을 실제로 완료한다.
  await act(async () => {
    finishClub(Response.json({ ...legacyDetail, id: 9, title: '늦은 클럽 제목', studyKind: 'CLUB' }));
  });
  expect(title).toHaveValue('새 프로그램 입력');
  expect(screen.getByRole('radio', { name: '새 프로그램' })).toHaveAttribute('aria-checked', 'true');
});

it('일정에 미저장 입력이 있으면 복제 진입도 이탈 확인을 거친다', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ items: [], total: 0 }));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <StudyConsole detail={legacyDetail} />
    </QueryClientProvider>,
  );
  await userEvent.click(screen.getByRole('button', { name: '일정 수정 시작' }));
  await userEvent.click(screen.getByRole('button', { name: '스터디 복제' }));
  const confirmation = screen.getByRole('dialog');
  expect(confirmation).toHaveTextContent('고친 일정');
  await userEvent.click(within(confirmation).getByRole('button', { name: '이 화면에 머물기' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: '일정 임시 입력' })).toHaveValue('저장 전 일정');
});

it.each(['원본 해제', '등록 모드 전환'])('%s를 확정하면 이전 복제 오류를 지운다', async (action) => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) =>
    init?.method === 'POST'
      ? Response.json({ errorCode: 'NOT_FOUND', errorMessage: '삭제됨' }, { status: 404 })
      : Response.json({ items: [], total: 0 }),
  );
  renderCopyDialog();
  await userEvent.click(screen.getByRole('button', { name: '등록' }));
  const notice = '원본 스터디를 찾을 수 없습니다. 다른 스터디를 선택해 주세요.';
  expect(await screen.findByText(notice)).toBeVisible();
  if (action === '원본 해제') {
    await userEvent.selectOptions(screen.getByRole('combobox', { name: '종료 스터디 재활용' }), '');
  } else {
    await userEvent.click(screen.getByRole('radio', { name: '기존 클럽의 새 기수' }));
  }
  await userEvent.click(screen.getByRole('button', { name: '바꾸기' }));
  expect(screen.queryByText(notice)).not.toBeInTheDocument();
});
