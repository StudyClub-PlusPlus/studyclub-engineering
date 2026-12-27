import type { Study } from '@studyclub/types';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApplyDialog } from '@/features/applications/ApplyDialog';
import { syncDiscordNickname } from '@/features/profile/discord';

vi.mock('@/features/auth/auth', () => ({
  getUser: () => ({ id: 7 }),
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

function mount(forms: unknown[], submitReplies: Response[]) {
  const fetch = vi.fn((url: string, init?: RequestInit) => {
    if (init?.method === 'POST') return Promise.resolve(submitReplies.shift()!);
    if (url.includes('/application-form')) {
      return Promise.resolve(new Response(JSON.stringify(forms.length > 1 ? forms.shift() : forms[0])));
    }
    return Promise.resolve(new Response('{}', { status: 404 }));
  });
  vi.stubGlobal('fetch', fetch);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ApplyDialog study={study} locale='ko' open onClose={vi.fn()} onSubmitted={vi.fn()} />
    </QueryClientProvider>,
  );
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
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
