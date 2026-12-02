import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import { EMPTY_FORM } from '@/features/studies/form-schema';
import { StudyCreateDialog } from '@/features/studies/StudyCreateDialog';

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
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
        }}
      />
    </QueryClientProvider>,
  );

  await userEvent.click(screen.getByRole('button', { name: '미공개로 등록' }));
  await waitFor(() => expect(push).toHaveBeenCalledWith('/studies/92'));
  expect(onClose).toHaveBeenCalledOnce();
  const request = fetch.mock.calls.find(([, init]) => init?.method === 'POST');
  expect(JSON.parse(String(request?.[1]?.body))).toMatchObject({ sourceStudyId: 22, keepSourceThumbnail: false });
});

const copiedForm = {
  ...EMPTY_FORM,
  sourceStudyId: 22,
  title: '작성 중인 스터디',
  summary: '소개',
  category: 'AI_ML',
  deadline: '2030-12-01',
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
  await userEvent.selectOptions(screen.getByRole('combobox', { name: '지난 스터디 불러오기' }), '');
  expect(screen.getByRole('dialog', { name: '입력한 내용을 바꿀까요?' })).toBeInTheDocument();

  await userEvent.keyboard('{Escape}');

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
  await userEvent.click(screen.getByRole('button', { name: '미공개로 등록' }));
  expect(await screen.findByText(notice)).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: '제목' })).toHaveValue(copiedForm.title);
  expect(onClose).not.toHaveBeenCalled();
});
