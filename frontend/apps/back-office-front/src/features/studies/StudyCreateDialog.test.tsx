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
