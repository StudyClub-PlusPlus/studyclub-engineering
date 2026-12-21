import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApplicationResultsTab } from '@/features/application-results/ApplicationResultsTab';
import type { ApplicationResultsResponse } from '@/features/application-results/types';

const url = vi.hoisted(() => ({ search: '', replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/studies/20',
  useSearchParams: () => new URLSearchParams(url.search),
  useRouter: () => ({ replace: url.replace }),
}));

const QUESTIONS: ApplicationResultsResponse['questions'] = [
  { id: 'choice', label: '관심 분야', type: 'CHECKBOX', options: ['백엔드', '프론트'], allowOther: true },
  { id: 'text', label: '지원 사유', type: 'TEXTAREA' },
  { id: 'empty', label: '', type: 'TEXT' },
];
const data: ApplicationResultsResponse = {
  respondentCount: 2,
  questions: QUESTIONS,
  applications: [
    {
      id: 1,
      recruitmentId: 7,
      discordNickname: '별명1',
      email: 'one@example.com',
      availableDays: ['mon', 'wed'],
      timeZone: 'Asia/Seoul',
      answers: { choice: ['백엔드', '프론트', '직접 쓴 답'], text: '첫 줄\n둘째 줄' },
      questions: QUESTIONS,
    },
    {
      id: 2,
      recruitmentId: 7,
      discordNickname: '별명2',
      email: null,
      availableDays: ['wed'],
      timeZone: null,
      answers: { choice: ['백엔드'], empty: [] },
      questions: QUESTIONS,
    },
  ],
};
const before = { id: 'choice', label: '관심 분야', type: 'RADIO', options: ['백엔드', '데브옵스'] };
const after = { ...before, options: ['백엔드', '프론트'] };
const goal = { id: 'goal', label: '목표', type: 'TEXT' };
const removed = { id: 'old', label: '지운 질문', type: 'TEXT' };
const edited: ApplicationResultsResponse = {
  respondentCount: 2,
  questions: [after, goal],
  applications: [
    {
      id: 1,
      recruitmentId: 7,
      discordNickname: '먼저 낸 사람',
      email: null,
      availableDays: [],
      timeZone: null,
      answers: { choice: '데브옵스', old: '옛 답' },
      questions: [before, removed],
    },
    {
      id: 2,
      recruitmentId: 7,
      discordNickname: '나중에 낸 사람',
      email: null,
      availableDays: [],
      timeZone: null,
      answers: { choice: '프론트', goal: '취업' },
      questions: [after, goal],
    },
  ],
};
function mount(response = data, status = 200, { club = false } = {}) {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(response), { status }));
  vi.stubGlobal('fetch', fetch);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onEditForm = vi.fn();
  const onOpenCrew = vi.fn();
  const view = render(
    <QueryClientProvider client={client}>
      <ApplicationResultsTab studyId={20} club={club} onEditForm={onEditForm} onOpenCrew={onOpenCrew} />
    </QueryClientProvider>,
  );
  return { fetch, client, onEditForm, onOpenCrew, ...view };
}
afterEach(() => {
  url.search = '';
  url.replace.mockReset();
  vi.unstubAllGlobals();
});

describe('신청 결과', () => {
  it.each(['abc', '-1', '0', '1.5', '9223372036854775808'])(
    '잘못된 회차 %s는 요청하지 않고 복구 버튼을 제공한다',
    async (id) => {
      url.search = `tab=results&recruitmentId=${id}`;
      const { fetch } = mount();
      expect(screen.getByRole('alert')).toHaveTextContent('모집 회차를 확인');
      expect(fetch).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole('button', { name: '현재 모집 회차 보기' }));
      expect(url.replace).toHaveBeenCalledWith('/studies/20?tab=results', { scroll: false });
    },
  );

  it('재조회가 실패해도 기존 표를 유지하고 다시 시도할 수 있다', async () => {
    url.search = 'resultsView=individual';
    const { fetch, client } = mount();
    await screen.findByText('one@example.com');
    fetch.mockImplementation(() => Promise.resolve(new Response('{}', { status: 500 })));
    await act(async () => {
      await client.invalidateQueries();
    });
    expect(screen.getByText('one@example.com')).toBeVisible();
    expect(await screen.findByRole('alert')).toHaveTextContent('이전 결과를 표시합니다');
    fetch.mockImplementation(() => Promise.resolve(new Response(JSON.stringify(data))));
    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('기타를 허용하지 않는 질문의 보기 밖 답변은 구분해서 표시한다', async () => {
    mount({ ...data, questions: [{ ...data.questions[0]!, allowOther: false }] });
    expect(await screen.findByText('보기에 없는 답변')).toBeVisible();
    expect(screen.getByText('직접 쓴 답')).toBeVisible();
    expect(screen.queryByText('기타 답변')).not.toBeInTheDocument();
  });

  it('폼을 고치기 전 신청의 지운 질문·선택지를 질문별로 구분해서 보인다', async () => {
    mount(edited);
    const choice = await screen.findByRole('region', { name: '1. 관심 분야' });
    expect(within(choice).getByText('삭제된 선택지')).toBeVisible();
    expect(within(choice).getByText('데브옵스').closest('li')).toHaveTextContent('1명');
    expect(
      within(screen.getByRole('region', { name: '2. 목표' })).getByText('단답형 · 이 질문을 받은 1명 중 1명 응답'),
    ).toBeVisible();
    const removedCard = screen.getByRole('region', { name: '3. 지운 질문' });
    expect(within(removedCard).getByText('삭제된 질문')).toBeVisible();
    expect(within(removedCard).getByText('옛 답')).toBeVisible();
  });

  it('응답자별은 그 신청이 받지 않은 질문 칸을 언제 냈는지로 구분한다', async () => {
    url.search = 'resultsView=individual';
    mount(edited);
    const first = (await screen.findByText('먼저 낸 사람')).closest('tr')!;
    const second = screen.getByText('나중에 낸 사람').closest('tr')!;
    expect(screen.getByRole('columnheader', { name: '지운 질문 (삭제된 질문)' })).toBeVisible();
    expect(within(first).getByText('질문 추가 전')).toBeVisible();
    expect(within(second).getByText('질문 삭제 후')).toBeVisible();
  });

  it('알 수 없는 질문 유형은 기본 라벨과 원래 답변을 표시한다', async () => {
    mount({ ...data, questions: [{ ...data.questions[1]!, type: 'DATE' as never }] });
    expect(await screen.findByText('질문 · 1명 응답')).toBeVisible();
    expect(screen.getByText('첫 줄 둘째 줄')).toBeVisible();
  });
  it('질문별 집계는 복수 선택과 기타 답을 세고 개인정보를 노출하지 않는다', async () => {
    mount();
    const section = await screen.findByRole('region', { name: '1. 관심 분야' });
    expect(within(section).getByText('체크박스 · 2명 응답')).toBeVisible();
    expect(within(section).getByText('백엔드').closest('li')).toHaveTextContent('2명');
    expect(within(section).getByText('프론트').closest('li')).toHaveTextContent('1명');
    expect(within(section).getByText('직접 쓴 답')).toBeVisible();
    expect(screen.queryByText('별명1')).not.toBeInTheDocument();
    expect(screen.queryByText('one@example.com')).not.toBeInTheDocument();
    expect(screen.getByText('아직 답이 없습니다.')).toBeVisible();
    expect(screen.getByText('첫 줄 둘째 줄')).toHaveTextContent('첫 줄 둘째 줄');
  });
  it('응답자별은 답 전체와 빈 답을 표시하고 URL 회차를 API로 보낸다', async () => {
    url.search = 'tab=results&resultsView=individual&recruitmentId=7';
    const { fetch } = mount();
    expect(await screen.findByText('별명1')).toBeVisible();
    expect(screen.getByText('백엔드, 프론트, 직접 쓴 답')).toBeVisible();
    expect(screen.getAllByText('-').length).toBeGreaterThan(0);
    expect(fetch.mock.calls[0][0]).toContain('/applications?recruitmentId=7');
    await userEvent.click(screen.getByRole('tab', { name: '질문별' }));
    expect(url.replace).toHaveBeenCalledWith('/studies/20?tab=results&recruitmentId=7', { scroll: false });
  });
  it('추가 질문이 없으면 질문 추가를 안내한다 — 고칠 수 있는지는 저장 때 서버가 판정한다', async () => {
    const { onEditForm } = mount({
      ...data,
      questions: [],
      applications: data.applications.map((application) => ({ ...application, questions: [] })),
    });
    await screen.findByText('이 스터디는 신청 폼에 추가 질문이 없습니다.');
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '신청 폼에서 질문 추가' }));
    expect(onEditForm).toHaveBeenCalledOnce();
  });
  it('신청이 없으면 빈 상태만 보이고 보기 전환 · 요일 칸은 두지 않는다', async () => {
    mount({ ...data, respondentCount: 0, applications: [] });
    expect(await screen.findByText('아직 들어온 신청이 없습니다.')).toBeVisible();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '참여 가능한 요일' })).not.toBeInTheDocument();
  });
  it('참여 가능한 요일을 요일마다 세고 가장 많은 요일을 굵게 보인다', async () => {
    const { onOpenCrew } = mount();
    const days = await screen.findByRole('region', { name: '참여 가능한 요일' });
    expect(within(days).getByText('월').closest('li')).toHaveTextContent('1명');
    expect(within(days).getByText('수').closest('li')).toHaveTextContent('2명');
    expect(within(days).getByText('수')).toHaveClass('font-semibold');
    expect(within(days).getByText('월')).not.toHaveClass('font-semibold');
    await userEvent.click(within(days).getByRole('button', { name: '함께 모일 시간 보기' }));
    expect(onOpenCrew).toHaveBeenCalledOnce();
  });
  it('추가 질문이 없어도 신청이 있으면 요일 칸을 보인다', async () => {
    mount({
      ...data,
      questions: [],
      applications: data.applications.map((application) => ({ ...application, questions: [] })),
    });
    await screen.findByText('이 스터디는 신청 폼에 추가 질문이 없습니다.');
    expect(screen.getByRole('region', { name: '참여 가능한 요일' })).toBeVisible();
  });
  it('응답자별은 시간대 · 요일 열을 보이고 시간대가 없으면 미설정', async () => {
    url.search = 'resultsView=individual';
    mount();
    const first = (await screen.findByText('별명1')).closest('tr')!;
    const second = screen.getByText('별명2').closest('tr')!;
    expect(screen.getByRole('columnheader', { name: '시간대' })).toBeVisible();
    expect(within(first).getByText('KST')).toBeVisible();
    expect(within(first).getByText('월 · 수')).toBeVisible();
    expect(within(second).getByText('미설정')).toBeVisible();
  });
  it('클럽 기수는 요일 칸 · 요일 열이 없다', async () => {
    url.search = 'resultsView=individual';
    mount(data, 200, { club: true });
    await screen.findByText('별명1');
    expect(screen.queryByRole('columnheader', { name: '참여 가능한 요일' })).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: '시간대' })).toBeVisible();
    await userEvent.click(screen.getByRole('tab', { name: '질문별' }));
    expect(screen.queryByRole('region', { name: '참여 가능한 요일' })).not.toBeInTheDocument();
  });
  it('조회 실패 시 서버 원문을 표시하지 않고 다시 조회한다', async () => {
    const { fetch } = mount({ errorMessage: 'private@example.com' } as unknown as ApplicationResultsResponse, 500);
    expect(await screen.findByRole('alert')).toHaveTextContent('결과를 불러오지 못했습니다.');
    expect(screen.queryByText('private@example.com')).not.toBeInTheDocument();
    fetch.mockResolvedValue(new Response(JSON.stringify(data)));
    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await screen.findByRole('region', { name: '1. 관심 분야' });
  });
  it('재조회에서 권한이 회수되면 캐시된 응답자 표를 숨긴다', async () => {
    url.search = 'resultsView=individual';
    const { fetch, client } = mount();
    await screen.findByText('one@example.com');
    fetch.mockResolvedValue(new Response('{}', { status: 403 }));
    await act(async () => {
      await client.invalidateQueries();
    });
    await waitFor(() => expect(screen.queryByRole('table')).not.toBeInTheDocument());
    expect(screen.getByRole('alert')).toHaveTextContent('신청 결과를 볼 권한이 없습니다.');
  });
});
