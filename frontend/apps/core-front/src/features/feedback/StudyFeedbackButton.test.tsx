import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import { StudyFeedbackButton } from './StudyFeedbackButton';
import { API_BASE } from '@/lib/http';

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const account = { id: 7, nickname: '크루', email: 'crew@example.com', picture: null, role: 'MEMBER' };
const completed = { ...account, onboardingCompletedAt: '2026-11-01T00:00:00Z' };
const title = '출석 화면 의견';
const content = '출석 기록을 날짜별로 보고 싶어요.';

function showButton() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><StudyFeedbackButton locale='ko' /></QueryClientProvider>);
  return userEvent.setup();
}

afterEach(() => {
  localStorage.removeItem('sc_user');
  window.history.replaceState(null, '', '/');
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  ['login', null],
  ['onboarding', account],
])('버튼을 누른 뒤에만 %s으로 이동하고 원래 필터를 복귀 주소에 남긴다', async (entry, session) => {
  if (session) localStorage.setItem('sc_user', JSON.stringify(session));
  window.history.replaceState(null, '', '/ko/studies?q=react#results');
  const user = showButton();
  expect(push).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: '개선 의견 남기기' }));
  expect(push).toHaveBeenCalledWith(`/ko/${entry}?next=${encodeURIComponent('/ko/studies?q=react&feedback=idea#results')}`);
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('로그인 복귀 시 한 번만 열고 회차와 해시를 유지한다', async () => {
  localStorage.setItem('sc_user', JSON.stringify(completed));
  const path = '/ko/my/joined/18/schedule/retro/write?meeting=303';
  window.history.replaceState(null, '', path + '&feedback=idea#answers');
  const user = showButton();
  const dialog = await screen.findByRole('dialog', { name: '개선 의견 남기기' });
  expect(location.pathname + location.search + location.hash).toBe(path + '#answers');
  expect(within(dialog).getByLabelText('개선 의견')).toBeChecked();
  expect(within(dialog).getByRole('textbox', { name: /내용/ })).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(push).not.toHaveBeenCalled();
});

it('빈 제목·본문으로 시작하고, 입력한 내용만 기존 API로 보내며 화면에 머문다', async () => {
  localStorage.setItem('sc_user', JSON.stringify(completed));
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
    id: 12, type: 'IDEA', title, status: 'RECEIVED', createdAt: '2026-11-28T12:00:00Z',
  }), { status: 201 }));
  vi.stubGlobal('fetch', fetch);
  const user = showButton();
  const trigger = screen.getByRole('button', { name: '개선 의견 남기기' });
  await user.click(trigger);
  const form = within(await screen.findByRole('dialog'));
  const body = form.getByRole('textbox', { name: /내용/ });
  const subject = form.getByRole('textbox', { name: /제목/ });
  expect(form.getByLabelText('개선 의견')).toBeChecked();
  expect(subject).toHaveValue('');
  expect(body).toHaveValue('');
  expect(body).toHaveFocus();
  await user.type(subject, title);
  await user.type(body, content);
  await user.click(form.getByRole('button', { name: '전송' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  const [url, request] = fetch.mock.calls[0];
  expect(url).toBe(API_BASE + '/api/feedbacks');
  expect(request.method).toBe('POST');
  expect(JSON.parse(request.body)).toEqual({
    type: 'IDEA', title, content, imageFileIds: [], viewport: { width: window.innerWidth, height: window.innerHeight },
  });
  expect(push).not.toHaveBeenCalled();
  await user.click(trigger);
  expect(screen.getByRole('textbox', { name: /내용/ })).toHaveValue('');
  await user.click(screen.getByLabelText('오류 신고'));
  expect(screen.getByLabelText('오류 신고')).toBeChecked();
});
