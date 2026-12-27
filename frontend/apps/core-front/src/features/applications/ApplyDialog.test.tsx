import type { Study } from '@studyclub/types';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApplyDialog } from '@/features/applications/ApplyDialog';
import { syncDiscordNickname } from '@/features/profile/discord';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
const session = vi.hoisted(() => ({ user: { id: 7 } as { id: number } | null }));
vi.mock('@/features/auth/auth', () => ({
  getUser: () => session.user,
  clearSession: vi.fn(() => {
    session.user = null;
  }),
  setUser: vi.fn(),
  USER_CHANGED_EVENT: 'user-changed',
}));
vi.mock('@/features/profile/local-state', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/profile/local-state')>()),
  getRegion: () => 'KR',
}));
// 별명은 세션이 아니라 서버에서 받아 채운다
vi.mock('@/features/profile/discord', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/profile/discord')>()),
  syncDiscordNickname: vi.fn(async () => '홍길동/SWE/서울/백엔드'),
}));
vi.mock('@/features/applications/storage', () => ({
  getApplication: () => undefined,
  addApplication: vi.fn(),
}));
vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));

const study = {
  id: 'study-1',
  study_id: 1,
  title: { ko: '알고리즘 스터디', en: 'Algorithms' },
  summary: { ko: '함께 풉니다', en: 'Solve together' },
  status: 'recruiting',
  category: 'SOFTWARE',
} as unknown as Study;

const reason = { id: 'reason', label: '지원 사유', type: 'TEXT', required: true, options: null, allowOther: null };
function form(levelOptions: string[], questionVersion: string) {
  return {
    studyId: 1,
    title: '알고리즘 스터디 신청',
    description: null,
    schedule: null,
    recruitDeadline: null,
    category: 'SOFTWARE',
    summary: '함께 풉니다',
    detail: null,
    questions: [
      reason,
      { id: 'level', label: '경험 수준', type: 'CHECKBOX', required: false, options: levelOptions, allowOther: null },
    ],
    questionVersion,
  };
}

function mount(
  forms: unknown[],
  submitReplies: Response[],
  {
    myStudies,
    onClose = vi.fn(),
    onRequireStep,
  }: { myStudies?: unknown[]; onClose?: () => void; onRequireStep?: (step: string) => void } = {},
) {
  const fetch = vi.fn((url: string, init?: RequestInit) => {
    if (init?.method === 'POST') return Promise.resolve(submitReplies.shift()!);
    if (url.includes('/application-form')) {
      return Promise.resolve(new Response(JSON.stringify(forms.length > 1 ? forms.shift() : forms[0])));
    }
    if (myStudies && url.endsWith('/api/me/studies')) {
      return Promise.resolve(new Response(JSON.stringify({ items: myStudies })));
    }
    return Promise.resolve(new Response('{}', { status: 404 }));
  });
  vi.stubGlobal('fetch', fetch);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ApplyDialog
        study={study}
        locale='ko'
        open
        onClose={onClose}
        onSubmitted={vi.fn()}
        onRequireStep={onRequireStep}
      />
    </QueryClientProvider>,
  );
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  push.mockClear();
  session.user = { id: 7 };
  window.sessionStorage.clear();
});

describe('스터디 신청 — 디스코드 서버 별명', () => {
  it('계정 별명을 기본값으로 보여 주고 신청자가 직접 수정한 값을 전송한다', async () => {
    const fetch = mount([{ ...form([], 'v1'), askAvailableDays: false }], [new Response(null, { status: 201 })]);
    const nickname = await screen.findByRole('textbox', { name: /디스코드 서버 별명/ });
    expect(nickname).toHaveValue('홍길동/SWE/서울/백엔드');
    expect(nickname).toHaveAccessibleDescription(/직접 입력.*새로고침.*홍길동\/SWE\/산호세/);
    await userEvent.clear(nickname);
    await userEvent.type(nickname, '파랑새');
    await userEvent.type(screen.getByRole('textbox', { name: /지원 사유/ }), '함께해요');
    await userEvent.click(screen.getByRole('button', { name: '신청' }));

    await waitFor(() => expect(fetch.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true));
    const body = JSON.parse(fetch.mock.calls.find(([, init]) => init?.method === 'POST')![1]!.body as string);
    expect(body.discordNickname).toBe('파랑새');
  });

  it.each(['초기 조회', '새로고침'])('%s 응답이 늦어도 직접 입력한 별명을 덮어쓰지 않는다', async (step) => {
    let resolve!: (value: string) => void;
    const pending = new Promise<string>((done) => {
      resolve = done;
    });
    if (step === '초기 조회') vi.mocked(syncDiscordNickname).mockReturnValueOnce(pending);
    mount([form([], 'v1')], []);
    const nickname = await screen.findByRole('textbox', { name: /디스코드 서버 별명/ });
    if (step === '새로고침') {
      vi.mocked(syncDiscordNickname).mockReturnValueOnce(pending);
      await userEvent.click(screen.getByRole('button', { name: '새로고침' }));
    }
    await userEvent.clear(nickname);
    await userEvent.type(nickname, '직접입력');
    await act(async () => resolve('계정별명'));

    expect(nickname).toHaveValue('직접입력');
    expect(screen.getByRole('button', { name: '새로고침' })).toBeEnabled();
  });

  it('계정 별명이 없으면 직접 입력할 수 있고 새로고침으로 계정 값을 다시 읽을 수 있다', async () => {
    vi.mocked(syncDiscordNickname).mockResolvedValueOnce(null).mockResolvedValueOnce('새별명');
    mount([form([], 'v1')], []);
    const nickname = await screen.findByRole('textbox', { name: /디스코드 서버 별명/ });
    expect(nickname).toHaveValue('');
    await userEvent.type(nickname, '직접입력');
    expect(nickname).toHaveValue('직접입력');
    await userEvent.click(screen.getByRole('button', { name: '새로고침' }));
    expect(nickname).toHaveValue('새별명');
  });
});

describe('스터디 신청 — 일정 확인 문항', () => {
  it('서버가 요구하지 않으면(클럽) 진행 일정이 있어도 묻지 않는다', async () => {
    mount([{ ...form(['a'], 'v1'), schedule: '매일 인증', scheduleConfirmRequired: false }], []);

    await screen.findByText('지원 사유');
    expect(screen.queryByText('매일 인증 참여 가능합니다')).not.toBeInTheDocument();
  });

  it('서버가 요구하면 묻는다', async () => {
    mount([{ ...form(['a'], 'v1'), schedule: '매주 수', scheduleConfirmRequired: true }], []);

    expect(await screen.findByText('매주 수 참여 가능합니다')).toBeInTheDocument();
  });
});

describe('스터디 신청 — 신청서를 쓰는 동안 폼이 바뀌면', () => {
  it('조회한 질문 버전을 보내고, 409 를 받으면 폼을 다시 읽어 바뀐 질문의 답만 지운다', async () => {
    const fetch = mount(
      [form(['처음', '경험 있음'], 'v1'), form(['처음', '1년 이상'], 'v2')],
      [
        new Response(
          JSON.stringify({
            errorCode: 'APPLICATION_FORM_CHANGED',
            errorMessage: '신청 폼이 변경되었습니다. 변경된 질문을 확인해 주세요.',
          }),
          { status: 409 },
        ),
        new Response(null, { status: 201 }),
      ],
    );
    const posts = () =>
      fetch.mock.calls
        .filter(([, init]) => init?.method === 'POST')
        .map(([, init]) => JSON.parse(init!.body as string));

    await userEvent.type(await screen.findByRole('textbox', { name: /지원 사유/ }), '같이 풀고 싶어요');
    await userEvent.click(screen.getByRole('checkbox', { name: '경험 있음' }));
    await userEvent.click(screen.getByRole('checkbox', { name: '월요일' }));
    await userEvent.click(screen.getByRole('button', { name: '신청' }));

    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]).toMatchObject({ questionVersion: 'v1', answers: { level: ['경험 있음'] } });

    expect(await screen.findByRole('alert')).toHaveTextContent('신청 폼이 변경되었어요');
    expect(await screen.findByRole('checkbox', { name: '1년 이상' })).not.toBeChecked();
    expect(screen.getByRole('textbox', { name: /지원 사유/ })).toHaveValue('같이 풀고 싶어요');
    expect(screen.getByRole('checkbox', { name: '월요일' })).toBeChecked();

    await userEvent.click(screen.getByRole('button', { name: '신청' }));
    await waitFor(() => expect(posts()).toHaveLength(2));
    expect(posts()[1]).toMatchObject({ questionVersion: 'v2', answers: { reason: '같이 풀고 싶어요' } });
    expect(posts()[1].answers).not.toHaveProperty('level');
  });

  it('질문 버전을 주지 않는 옛 서버에는 질문 버전 없이 신청한다', async () => {
    const legacy = { ...form(['처음'], 'unused'), questionVersion: undefined };
    const fetch = mount([legacy], [new Response(null, { status: 201 })]);

    await userEvent.type(await screen.findByRole('textbox', { name: /지원 사유/ }), '같이 풀고 싶어요');
    await userEvent.click(screen.getByRole('checkbox', { name: '월요일' }));
    await userEvent.click(screen.getByRole('button', { name: '신청' }));

    await waitFor(() => expect(fetch.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true));
    const body = JSON.parse(fetch.mock.calls.find(([, init]) => init?.method === 'POST')![1]!.body as string);
    expect(body).not.toHaveProperty('questionVersion');
  });
});

describe('스터디 신청 — 스터디 소개는 접어 둔다', () => {
  const detail = '## 소개\n\n첫 문단입니다.\n\n둘째 문단은 https://example.com 을 봐요.';

  it('접힌 채 시작하고 「스터디 소개」 단추로 전문을 펼치고 접는다', async () => {
    mount([{ ...form(['처음'], 'v1'), detail }], []);
    const toggle = await screen.findByRole('button', { name: '스터디 소개' });

    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('첫 문단입니다.')).not.toBeInTheDocument();

    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/둘째 문단/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'https://example.com' })).toBeInTheDocument();

    await userEvent.click(toggle);
    expect(screen.queryByText(/둘째 문단/)).not.toBeInTheDocument();
  });

  it('소개가 없으면 단추도 없다', async () => {
    mount([form(['처음'], 'v1')], []);

    await screen.findByRole('textbox', { name: /지원 사유/ });
    expect(screen.queryByRole('button', { name: '스터디 소개' })).not.toBeInTheDocument();
  });
});

describe('스터디 신청 — 스터디 정보', () => {
  it('모집 시간대를 보여 준다', async () => {
    mount([form(['처음'], 'v1')], []);

    expect((await screen.findByText('모집 시간대')).nextElementSibling?.textContent).toBe('미정');
  });

  it('카테고리는 설문 제목 옆에 둔다', async () => {
    mount([form(['처음'], 'v1')], []);

    const title = await screen.findByRole('heading', { name: '알고리즘 스터디 신청' });
    expect(title.nextElementSibling?.textContent).toBe('SOFTWARE');
  });
});

describe('스터디 신청 — 기타 선택지', () => {
  it.each(['RADIO', 'CHECKBOX'])('%s 문항의 라벨은 콜론 없는 「기타」다', async (type) => {
    const other = { id: 'other', label: '참여 경로', type, required: false, options: ['지인'], allowOther: true };
    mount([{ ...form(['처음'], 'v1'), questions: [other] }], []);

    expect(await screen.findByText('기타')).toBeInTheDocument();
    expect(screen.queryByText('기타:')).not.toBeInTheDocument();
  });
});

describe('스터디 신청 — 요일 문항을 끈 폼', () => {
  it('참여 가능한 요일을 보이지 않고 요일을 비워 보낸다', async () => {
    const fetch = mount([{ ...form(['처음'], 'v1'), askAvailableDays: false }], [new Response(null, { status: 201 })]);

    await userEvent.type(await screen.findByRole('textbox', { name: /지원 사유/ }), '같이 풀고 싶어요');
    expect(screen.queryByRole('checkbox', { name: '월요일' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '신청' }));

    await waitFor(() => expect(fetch.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true));
    const body = JSON.parse(fetch.mock.calls.find(([, init]) => init?.method === 'POST')![1]!.body as string);
    expect(body.availableDays).toEqual([]);
  });
});

describe('스터디 신청 — 완료 창의 다음 길', () => {
  const joined = (relation: string) => ({
    studyId: 1,
    title: '알고리즘 스터디',
    category: 'SOFTWARE',
    studyKind: 'STUDY',
    startAt: null,
    endAt: null,
    relation,
    participantRole: 'MEMBER',
    captain: false,
    discordChannelUrl: null,
    driveUrl: null,
    attendanceRate: null,
    meetings: [],
  });

  async function submit(options?: Parameters<typeof mount>[2]) {
    mount(
      [{ ...form([], 'v1'), questions: [], askAvailableDays: false }],
      [new Response(null, { status: 201 })],
      options,
    );
    await screen.findByRole('textbox', { name: /디스코드 서버 별명/ });
    await userEvent.click(screen.getByRole('button', { name: '신청' }));
    await screen.findByRole('heading', { name: '스터디 신청 완료' });
  }

  it('스터디 목록은 같은 창, 내 스터디는 새 창으로 가는 링크 둘만 두고 이동할지 묻지 않는다', async () => {
    await submit();

    expect(
      screen.getByText('스터디 신청이 완료되었습니다. 내 스터디에서 일정과 공지를 볼 수 있습니다.'),
    ).toBeInTheDocument();
    const list = screen.getByRole('link', { name: '스터디 목록' });
    expect(list).toHaveAttribute('href', '/ko/studies');
    expect(list).not.toHaveAttribute('target');
    expect(screen.getByRole('link', { name: '내 스터디 (새 창)' })).toHaveAttribute('target', '_blank');
    expect(screen.getAllByRole('button', { name: '닫기' })).toHaveLength(1);
  });

  it.each([
    ['UPCOMING', 'upcoming'],
    ['ONGOING', 'active'],
  ])('서버의 relation 이 %s 면 내 스터디의 %s 탭을 연다', async (relation, tab) => {
    await submit({ myStudies: [joined(relation)] });

    await waitFor(() =>
      expect(screen.getByRole('link', { name: '내 스터디 (새 창)' })).toHaveAttribute(
        'href',
        `/ko/my/joined?status=${tab}`,
      ),
    );
  });

  it('참여 상태를 모르면 전체 탭을 연다', async () => {
    await submit();

    expect(screen.getByRole('link', { name: '내 스터디 (새 창)' })).toHaveAttribute('href', '/ko/my/joined?status=all');
  });

  it('내 스터디를 새 창으로 열면 이 창과 완료 창은 그대로 남는다', async () => {
    const opened = { opener: window } as unknown as Window;
    const open = vi.spyOn(window, 'open').mockReturnValue(opened);
    const onClose = vi.fn();
    await submit({ onClose });

    await userEvent.click(screen.getByRole('link', { name: '내 스터디 (새 창)' }));

    expect(open).toHaveBeenCalledWith('/ko/my/joined?status=all', '_blank');
    expect(opened.opener).toBeNull();
    expect(push).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: '스터디 신청 완료' })).toBeInTheDocument();
  });

  it('새 창이 차단되면 같은 창에서 내 스터디로 간다', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    await submit();

    await userEvent.click(screen.getByRole('link', { name: '내 스터디 (새 창)' }));

    expect(push).toHaveBeenCalledWith('/ko/my/joined?status=all');
  });
});

describe('스터디 신청 — 제출 중 세션 끊김', () => {
  // http() 는 401 을 받으면 갱신을 한 번 시도한다. 갱신도 401 이면 원래 401 을 돌려준다
  const expired = () => [
    new Response(JSON.stringify({ errorCode: 'UNAUTHORIZED', errorMessage: '인증이 필요합니다' }), { status: 401 }),
    new Response(null, { status: 401 }),
  ];

  async function submitExpired(onClose = vi.fn(), onRequireStep = vi.fn()) {
    const fetch = mount([{ ...form([], 'v1'), askAvailableDays: false }], expired(), { onClose, onRequireStep });
    await userEvent.type(await screen.findByRole('textbox', { name: /지원 사유/ }), '함께해요');
    await userEvent.click(screen.getByRole('button', { name: '신청' }));
    await screen.findByText('다시 로그인해 주세요.');
    return { fetch, onClose, onRequireStep };
  }

  it('로그인 안내를 보이고 서버 문장과 다시 시도는 보이지 않으며 쓰던 답은 남는다', async () => {
    await submitExpired();

    expect(screen.queryByText('인증이 필요합니다')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /지원 사유/ })).toHaveValue('함께해요');
    await userEvent.click(screen.getByRole('button', { name: '로그인 안내' }));
    expect(screen.getByText('로그인하면 신청 창이 다시 열리고 쓰던 답이 남아 있어요.')).toBeInTheDocument();
    expect(window.sessionStorage.length).toBe(0);
  });

  it('로그인을 누르면 로그인 정보가 먼저 비워졌어도 별명을 뺀 답을 쓴 회원 것으로 보관하고 로그인으로 보낸다', async () => {
    const { onRequireStep } = await submitExpired();
    session.user = null;
    await userEvent.click(screen.getByRole('button', { name: '로그인' }));

    const saved = JSON.parse(window.sessionStorage.getItem('sc_apply_draft_7_1')!);
    expect(saved.answers).toEqual({ reason: '함께해요' });
    expect(saved.discordNickname).toBe('');
    expect(session.user).toBeNull();
    expect(onRequireStep).toHaveBeenCalledWith('login');
  });

  it('로그인하고 돌아와 창이 열리면 답을 한 번 복원하고 자동으로 제출하지 않는다', async () => {
    window.sessionStorage.setItem(
      'sc_apply_draft_7_1',
      JSON.stringify({ agreed: false, days: [], answers: { reason: '함께해요' }, otherSelected: {}, otherTexts: {} }),
    );
    const fetch = mount([form([], 'v1')], []);

    expect(await screen.findByRole('textbox', { name: /지원 사유/ })).toHaveValue('함께해요');
    expect(window.sessionStorage.length).toBe(0);
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('안내에서 취소하면 답을 보관하지 않고 닫는다', async () => {
    const { onClose } = await submitExpired();
    await userEvent.click(screen.getByRole('button', { name: '취소' }));

    expect(onClose).toHaveBeenCalled();
    expect(window.sessionStorage.length).toBe(0);
  });
});
