import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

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
  canLinkDiscord: true,
  closesOnPublish: false,
  creatorNickname: null,
  createdAtFormatted: null,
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
// jsdom 에는 scrollIntoView 가 없다
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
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
  await userEvent.click(screen.getByRole('button', { name: '선택 해제' }));
  expect(screen.getByRole('dialog', { name: '입력한 내용을 바꿀까요?' })).toBeInTheDocument();

  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  expect(screen.queryByRole('textbox', { name: '스터디 제목' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: '취소' })).toHaveFocus();
  await userEvent.keyboard('{Escape}');
  expect(screen.getByRole('button', { name: '선택 해제' })).toHaveFocus();

  expect(screen.queryByRole('dialog', { name: '입력한 내용을 바꿀까요?' })).not.toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: '스터디 제목' })).toHaveValue(copiedForm.title);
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
  expect(screen.getByRole('textbox', { name: '스터디 제목' })).toHaveValue(copiedForm.title);
  expect(onClose).not.toHaveBeenCalled();
});

it('등록 창에는 「기존 클럽의 새 기수」가 없다 — 종류만 고르고 클럽 목록을 부르지 않는다 (POL-0012)', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ items: [], total: 0 }));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <StudyCreateDialog open onClose={vi.fn()} />
    </QueryClientProvider>,
  );
  expect(screen.getByRole('radio', { name: '스터디' })).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByRole('radio', { name: '클럽' })).toBeInTheDocument();
  expect(screen.queryByRole('radio', { name: '기존 클럽의 새 기수' })).not.toBeInTheDocument();
  expect(screen.queryByRole('combobox', { name: '프로그램 선택' })).not.toBeInTheDocument();
  expect(fetch.mock.calls.some(([url]) => String(url).includes('study-programs'))).toBe(false);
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

it.each(['원본 해제', '종류 전환'])('%s를 확정하면 이전 복제 오류를 지운다', async (action) => {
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
    await userEvent.click(screen.getByRole('button', { name: '선택 해제' }));
  } else {
    await userEvent.click(screen.getByRole('radio', { name: '클럽' }));
  }
  await userEvent.click(screen.getByRole('button', { name: '바꾸기' }));
  expect(screen.queryByText(notice)).not.toBeInTheDocument();
});

function copySearchCalls(fetch: { mock: { calls: unknown[][] } }) {
  return fetch.mock.calls.map(([input]) => String(input)).filter((url) => url.includes('/api/admin/studies/search'));
}

function renderEmptyDialog() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <StudyCreateDialog open onClose={vi.fn()} />
    </QueryClientProvider>,
  );
  return screen.getByRole('combobox', { name: '복제할 스터디' });
}

const sourcesReply =
  (items: { studyId: number; title: string }[], total = items.length) =>
  (input: RequestInfo | URL) =>
    Promise.resolve(
      String(input).includes('/api/admin/studies/search')
        ? Response.json({ items, total })
        : Response.json(legacyDetail),
    );

it('검색어가 비어 있으면 원본을 찾지 않고, 더 보기 단추도 없다', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(sourcesReply([]));
  const search = renderEmptyDialog();
  await userEvent.type(search, '   ');
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(copySearchCalls(fetch)).toHaveLength(0);
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '원본 더 보기' })).not.toBeInTheDocument();
});

it('치다 멈추면 가벼운 검색 API 로 한 번 찾고, 서버가 준 순서대로 보여 준다', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(
    sourcesReply([
      { studyId: 38, title: '리액트' },
      { studyId: 52, title: '리액트 기초' },
    ]),
  );
  const search = renderEmptyDialog();
  await userEvent.type(search, ' 리액트 ');

  const list = await screen.findByRole('listbox', { name: '복제할 스터디' });
  expect(
    within(list)
      .getAllByRole('option')
      .map((option) => option.textContent),
  ).toEqual(['리액트 · #38', '리액트 기초 · #52']);
  const calls = copySearchCalls(fetch);
  expect(calls).toHaveLength(1);
  expect(new URL(calls[0], 'http://x').searchParams.get('keyword')).toBe('리액트');
  expect(calls[0]).toContain('limit=20');
  const params = new URL(calls[0], 'http://x').searchParams;
  expect(params.get('studyKind')).toBe('STUDY');
  expect(params.get('statuses')).toBe('ENDED,CLOSED');
});

it('결과가 20건을 넘거나 없으면 그 사실을 알린다', async () => {
  let total = 23;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
    Response.json({
      items: Array.from({ length: Math.min(total, 20) }, (_, i) => ({ studyId: 100 - i, title: `지난 ${i}` })),
      total,
    }),
  );
  const search = renderEmptyDialog();
  await userEvent.type(search, '지난');
  await waitFor(() =>
    expect(screen.getAllByText('23건 중 20건 · 검색어를 더 구체적으로 입력하세요.').length).toBeGreaterThan(0),
  );

  total = 0;
  await userEvent.clear(search);
  await userEvent.type(search, '없음');
  await waitFor(() =>
    expect(screen.getAllByText('종료된 스터디 중에는 검색 결과가 없습니다.').length).toBeGreaterThan(0),
  );
});

it('결과를 누르면 그 원본의 상세를 받아 폼을 채우고, 칸 아래에 가져온 원본을 보여 준다', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(sourcesReply([{ studyId: 7, title: '스터디' }]));
  const search = renderEmptyDialog();
  await userEvent.type(search, '스터디');
  await userEvent.click(await screen.findByRole('option', { name: '스터디 · #7' }));

  await waitFor(() => expect(screen.getByRole('textbox', { name: '스터디 제목' })).toHaveValue('스터디'));
  expect(fetch.mock.calls.some(([input]) => String(input).includes('/api/admin/studies/7'))).toBe(true);
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  expect(screen.getByText('가져온 원본: 스터디 · #7')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '선택 해제' })).toBeInTheDocument();
});

it('↑↓ 로 가리키기만 하면 불러오지 않고, Enter 를 쳐야 가리킨 원본을 불러온다', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(
    sourcesReply([
      { studyId: 7, title: '스터디' },
      { studyId: 6, title: '스터디 2' },
    ]),
  );
  const search = renderEmptyDialog();
  await userEvent.type(search, '스터디');
  await screen.findByRole('option', { name: '스터디 · #7' });
  await userEvent.keyboard('{ArrowDown}');

  expect(search).toHaveAttribute('aria-activedescendant', screen.getByRole('option', { name: '스터디 2 · #6' }).id);
  const detailCalls = () => fetch.mock.calls.filter(([input]) => /\/api\/admin\/studies\/\d+/.test(String(input)));
  expect(detailCalls()).toHaveLength(0);

  await userEvent.keyboard('{Enter}');
  await waitFor(() => expect(detailCalls()).toHaveLength(1));
  expect(String(detailCalls()[0][0])).toContain('/api/admin/studies/6');
});

it('Esc 는 목록 창만 닫고 등록 창은 그대로 둔다', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(sourcesReply([{ studyId: 7, title: '스터디' }]));
  const search = renderEmptyDialog();
  await userEvent.type(search, '스터디');
  await screen.findByRole('listbox');
  await userEvent.keyboard('{Escape}');

  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  expect(screen.getByRole('dialog', { name: '스터디 등록' })).toBeInTheDocument();
});

it('검색에 실패하면 목록 창의 다시 검색으로 다시 찾는다', async () => {
  let fail = true;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
    fail
      ? Response.json({ code: 'ERROR', message: '실패' }, { status: 500 })
      : Response.json({ items: [{ studyId: 9, title: '지난 스터디' }], total: 1 }),
  );
  const search = renderEmptyDialog();
  await userEvent.type(search, '지난');
  const retry = await screen.findByRole('button', { name: '다시 검색' });
  fail = false;
  await userEvent.click(retry);
  expect(await screen.findByRole('option', { name: '지난 스터디 · #9' })).toBeInTheDocument();
});

it('검색어를 바꾸면 늦게 온 앞 검색 결과는 버린다', async () => {
  const replies: Record<string, (value: Response) => void> = {};
  vi.spyOn(globalThis, 'fetch').mockImplementation(
    (input) =>
      new Promise<Response>((resolve) => {
        replies[new URL(String(input), 'http://x').searchParams.get('keyword') ?? ''] = resolve;
      }),
  );
  const search = renderEmptyDialog();
  await userEvent.type(search, '옛');
  await waitFor(() => expect(replies['옛']).toBeDefined());
  await userEvent.clear(search);
  await userEvent.type(search, '새');
  await waitFor(() => expect(replies['새']).toBeDefined());

  replies['새'](Response.json({ items: [{ studyId: 2, title: '새 스터디' }], total: 1 }));
  expect(await screen.findByRole('option', { name: '새 스터디 · #2' })).toBeInTheDocument();
  replies['옛'](Response.json({ items: [{ studyId: 1, title: '옛 스터디' }], total: 1 }));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(screen.queryByRole('option', { name: '옛 스터디 · #1' })).not.toBeInTheDocument();
});

it('입력한 내용이 있을 때 원본을 고르고 확인 창에서 취소하면 입력이 그대로다', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(sourcesReply([{ studyId: 7, title: '스터디' }]));
  const search = renderEmptyDialog();
  await userEvent.type(screen.getByRole('textbox', { name: '스터디 제목' }), '내가 쓴 제목');
  await userEvent.type(search, '스터디');
  await userEvent.click(await screen.findByRole('option', { name: '스터디 · #7' }));

  expect(screen.getByRole('dialog', { name: '입력한 내용을 바꿀까요?' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '취소' }));
  expect(screen.getByRole('textbox', { name: '스터디 제목' })).toHaveValue('내가 쓴 제목');
  expect(fetch.mock.calls.some(([input]) => String(input).includes('/api/admin/studies/7'))).toBe(false);
  expect(screen.queryByText(/가져온 원본/)).not.toBeInTheDocument();
});

it('원본을 바꾸기로 확정하면 다 받은 뒤 검색 칸으로 포커스가 돌아온다', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(sourcesReply([{ studyId: 7, title: '스터디' }]));
  const search = renderEmptyDialog();
  await userEvent.type(screen.getByRole('textbox', { name: '스터디 제목' }), '내가 쓴 제목');
  await userEvent.type(search, '스터디');
  await userEvent.click(await screen.findByRole('option', { name: '스터디 · #7' }));
  await userEvent.click(screen.getByRole('button', { name: '바꾸기' }));

  await waitFor(() => expect(screen.getByRole('textbox', { name: '스터디 제목' })).toHaveValue('스터디'));
  await waitFor(() => expect(search).toHaveFocus());
});

it('선택 해제를 확정하면 사라진 단추 대신 검색 칸으로 포커스가 간다', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(sourcesReply([]));
  renderCopyDialog();
  await userEvent.click(screen.getByRole('button', { name: '선택 해제' }));
  await userEvent.click(screen.getByRole('button', { name: '바꾸기' }));

  expect(screen.queryByRole('button', { name: '선택 해제' })).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('combobox', { name: '복제할 스터디' })).toHaveFocus());
});

it('검색어를 지워 목록 창이 안 보이면 Esc 는 등록 창을 한 번에 닫는다', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(sourcesReply([{ studyId: 7, title: '스터디' }]));
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <StudyCreateDialog open onClose={onClose} />
    </QueryClientProvider>,
  );
  const search = screen.getByRole('combobox', { name: '복제할 스터디' });
  await userEvent.type(search, '스터디');
  await screen.findByRole('listbox');
  await userEvent.clear(search);
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

  await userEvent.keyboard('{Escape}');
  expect(onClose).toHaveBeenCalledOnce();
});

it('한글 조합을 끝내는 Enter(keyCode 229) 로는 원본을 고르지 않는다', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(sourcesReply([{ studyId: 7, title: '스터디' }]));
  const search = renderEmptyDialog();
  await userEvent.type(search, '스터디');
  await screen.findByRole('option', { name: '스터디 · #7' });
  fireEvent.keyDown(search, { key: 'Enter', keyCode: 229 });

  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(fetch.mock.calls.some(([input]) => String(input).includes('/api/admin/studies/7'))).toBe(false);
  expect(screen.getByRole('listbox')).toBeInTheDocument();
});

const filled = {
  ...EMPTY_FORM,
  title: '제목',
  summary: '소개',
  category: 'AI_ML',
  deadline: '2099-12-01',
};

function openCreateDialog(initial: typeof EMPTY_FORM) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <StudyCreateDialog open onClose={vi.fn()} initial={initial} />
    </QueryClientProvider>,
  );
}

it.each([
  ['스터디 제목', { ...filled, title: '' }, () => screen.getByRole('textbox', { name: /스터디 제목/ })],
  [
    '카테고리',
    { ...filled, category: '' },
    () => within(screen.getByRole('radiogroup', { name: '카테고리' })).getAllByRole('radio')[0],
  ],
  [
    '모집 시간대',
    { ...filled, recruitmentTimeZones: { mode: 'selected' as const, zones: [] } },
    () => screen.getByRole('button', { name: '모집 시간대 선택' }),
  ],
])('검증에 실패하면 첫 오류 칸(%s)으로 화면과 포커스를 옮긴다', async (_, initial, field) => {
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  openCreateDialog(initial);
  const submit = screen.getByRole('button', { name: '등록' });

  await userEvent.click(submit);
  await waitFor(() => expect(field()).toHaveFocus());
  expect(scroll).toHaveBeenCalled();

  // 같은 오류로 다시 눌러도 옮긴다
  await userEvent.click(submit);
  await waitFor(() => expect(field()).toHaveFocus());
});

const FAILED = '등록하지 못했습니다. 잠시 후 다시 시도해 주세요.';
const reply = (body: object, status: number) => () => Promise.resolve(Response.json(body, { status }));

it.each([
  ['요청 차단', () => Promise.reject(new TypeError('Failed to fetch'))],
  ['500', reply({ errorCode: 'INTERNAL_ERROR', errorMessage: '서버 오류가 발생했습니다.' }, 500)],
  ['본문 없는 502', () => Promise.resolve(new Response('<html></html>', { status: 502 }))],
])('%s이면 입력을 둔 채 처리 실패 문구를 보이는 곳에 띄운다', async (_, respond) => {
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  vi.spyOn(globalThis, 'fetch').mockImplementation(respond);
  openCreateDialog(filled);

  await userEvent.click(screen.getByRole('button', { name: '등록' }));

  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(FAILED);
  expect(alert.textContent).toBe(FAILED);
  expect(scroll.mock.contexts).toContain(alert);
  expect(screen.getByRole('textbox', { name: /스터디 제목/ })).toHaveValue('제목');
});

it('서버가 칸을 짚은 입력 검증 안내는 그 칸에 보이고 포커스한다', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(
    reply({ errorCode: 'INVALID_INPUT', errorMessage: 'title: 쓸 수 없는 제목입니다.' }, 400),
  );
  openCreateDialog(filled);

  await userEvent.click(screen.getByRole('button', { name: '등록' }));

  expect(await screen.findByText('쓸 수 없는 제목입니다.')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('textbox', { name: /스터디 제목/ })).toHaveFocus());
});

it('썸네일을 짚은 안내는 도움말이 아니라 업로드 단추에 포커스를 준다', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(
    reply({ errorCode: 'INVALID_INPUT', errorMessage: 'thumbnailFileId: 이미지를 다시 올려 주세요.' }, 400),
  );
  openCreateDialog(filled);

  await userEvent.click(screen.getByRole('button', { name: '등록' }));

  await waitFor(() => expect(screen.getByRole('button', { name: '이미지 업로드' })).toHaveFocus());
});

it('서버가 칸을 짚지 않은 입력 검증 안내는 그대로 보인다', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(
    reply({ errorCode: 'INVALID_INPUT', errorMessage: '모집 마감일은 지금 이후여야 합니다.' }, 400),
  );
  openCreateDialog(filled);

  await userEvent.click(screen.getByRole('button', { name: '등록' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('모집 마감일은 지금 이후여야 합니다.');
});
