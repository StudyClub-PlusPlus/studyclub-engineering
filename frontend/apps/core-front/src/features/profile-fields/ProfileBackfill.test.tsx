// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { allowAnalytics, analyticsAllowed, suspendAnalytics } from '@/lib/analytics-privacy-state';

const replace = vi.fn();
let sessionUserId: number | null = 7;
const completeProfileMock = vi.fn(async () => ({ id: 7 }));
const unlinkDiscordMock = vi.fn(async () => undefined);
const setUserMock = vi.fn();
const trackSent = vi.fn();

const account = {
  id: 7,
  email: 'crew@example.com',
  nickname: 'crew_7',
  picture: null,
  role: 'MEMBER',
  timeZone: 'Asia/Seoul',
  onboardingCompletedAt: '2026-01-01T00:00:00Z',
  profileCompleted: false,
  discordLinked: true,
  realName: null,
  jobTitle: null,
  countryCode: null,
  city: null,
};

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace, push: vi.fn() }) }));
vi.mock('@/features/auth/auth', () => ({
  USER_CHANGED_EVENT: 'sc:user-changed',
  getUser: () => (sessionUserId === null ? null : { id: sessionUserId }),
  // 실제 setUser 처럼 분석 전송을 잠시 멈춘다
  setUser: (user: unknown) => {
    setUserMock(user);
    suspendAnalytics();
  },
  clearSession: vi.fn(),
}));
vi.mock('@/features/profile/repository', () => ({ fetchAccount: async () => account }));
vi.mock('@/features/profile/discord', () => ({ unlinkDiscord: () => unlinkDiscordMock() }));
vi.mock('./repository', () => ({ completeProfile: () => completeProfileMock() }));
vi.mock('@/features/account/session', () => ({ toSessionUser: (saved: unknown) => saved }));
// 실제 track 처럼 전송이 허용돼 있을 때만 나간다
vi.mock('@/lib/analytics', () => ({
  track: (event: unknown) => {
    if (analyticsAllowed()) trackSent(event);
  },
}));

async function openFilledForm() {
  // 작성 중이던 값은 초안으로 복원된다 — 필수 입력을 채운 상태로 화면을 연다
  window.sessionStorage.setItem(
    'sc_profile_completion_draft_7',
    JSON.stringify({ realName: '홍길동', jobSelection: 'BE', jobCustom: '', countryCode: 'KR', city: 'Seoul' }),
  );
  const { ProfileBackfill } = await import('./ProfileBackfill');
  const user = userEvent.setup();
  render(<ProfileBackfill locale='ko' next='/ko/studies/1?apply=1' />);
  await screen.findByRole('button', { name: '입력 완료' });
  await user.click(screen.getByRole('checkbox', { name: '개인정보 추가 수집·이용 동의' }));
  await user.click(screen.getByRole('checkbox', { name: /제3자 제공/ }));
  return user;
}

describe('ProfileBackfill — 화면을 연 뒤 로그인 계정이 바뀐 경우', () => {
  beforeEach(() => {
    sessionUserId = 7;
    replace.mockClear();
    completeProfileMock.mockClear();
    unlinkDiscordMock.mockClear();
    setUserMock.mockClear();
    trackSent.mockClear();
    allowAnalytics('7');
  });
  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
  });

  it('같은 계정이면 저장하고 원래 주소로 돌아간다', async () => {
    const user = await openFilledForm();
    await user.click(screen.getByRole('button', { name: '입력 완료' }));

    await waitFor(() => expect(completeProfileMock).toHaveBeenCalledTimes(1));
    expect(replace).toHaveBeenCalledWith('/ko/studies/1?apply=1');
  });

  it('다른 탭에서 계정이 바뀌면 저장을 요청하지 않고 새로 불러오라고 안내한다', async () => {
    const user = await openFilledForm();
    sessionUserId = 9;
    await user.click(screen.getByRole('button', { name: '입력 완료' }));

    expect(completeProfileMock).not.toHaveBeenCalled();
    expect(setUserMock).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expect(await screen.findByRole('alert')).toHaveTextContent('로그인한 계정이 바뀌었어요');
    expect(screen.getByRole('button', { name: '화면 새로 불러오기' })).toBeInTheDocument();
  });

  it('계정이 바뀐 걸 알아챈 뒤에는 디스코드 연결 해제도 요청하지 않는다', async () => {
    const user = await openFilledForm();
    sessionUserId = 9;
    fireEvent(window, new Event('storage'));

    expect(await screen.findByRole('alert')).toHaveTextContent('로그인한 계정이 바뀌었어요');
    const unlink = screen.queryByRole('button', { name: /디스코드 연결 해제/ });
    if (unlink) await user.click(unlink);
    expect(unlinkDiscordMock).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '입력 완료' }));
    expect(completeProfileMock).not.toHaveBeenCalled();
  });

  it('연결 해제를 누르는 시점에 계정이 이미 바뀌었으면 해제를 요청하지 않는다', async () => {
    const user = await openFilledForm();
    sessionUserId = 9; // 이벤트 없이 바뀐 경우도 누르는 순간 확인한다
    await user.click(screen.getByRole('button', { name: /디스코드 연결 해제/ }));

    expect(unlinkDiscordMock).not.toHaveBeenCalled();
    expect(await screen.findByRole('alert')).toHaveTextContent('로그인한 계정이 바뀌었어요');
  });

  it('저장 직후 setUser 가 분석 전송을 멈춰도 「보충 완료」 이벤트는 허용 확인 뒤 한 번 나간다 (리뷰 16)', async () => {
    const user = await openFilledForm();
    await user.click(screen.getByRole('button', { name: '입력 완료' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/ko/studies/1?apply=1'));

    // setUser 로 전송이 멈춘 상태 — 바로 보내려던 이벤트는 아직 나가지 않았다
    expect(analyticsAllowed()).toBe(false);
    expect(trackSent).not.toHaveBeenCalled();

    allowAnalytics('7'); // 서버의 허용 확인이 끝났다
    await waitFor(() => expect(trackSent).toHaveBeenCalledTimes(1));
    expect(trackSent).toHaveBeenCalledWith({ name: 'Profile Backfill Completed', props: { discord_linked: true } });
  });

  it('허용 확인이 끝나기 전에 계정이 바뀌면 보충 완료 이벤트는 버린다', async () => {
    const user = await openFilledForm();
    await user.click(screen.getByRole('button', { name: '입력 완료' }));
    await waitFor(() => expect(replace).toHaveBeenCalled());

    sessionUserId = 9;
    allowAnalytics('9');
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(trackSent).not.toHaveBeenCalled();
  });
});
