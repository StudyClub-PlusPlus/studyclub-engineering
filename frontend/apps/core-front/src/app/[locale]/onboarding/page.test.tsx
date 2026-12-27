import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import OnboardingPage from './page';
import { ONBOARDING_CONSENT_VERSION } from '@/features/onboarding/model';
import { ApiError } from '@/lib/http';

const mocks = vi.hoisted(() => ({
  complete: vi.fn(),
  user: { id: 1 } as { id: number } | null,
  availability: vi.fn(),
  replace: vi.fn(),
  setUser: vi.fn(),
  search: new URLSearchParams(),
}));
const router = { replace: mocks.replace };
vi.mock('next/navigation', () => ({
  useParams: () => ({ locale: 'ko' }),
  useRouter: () => router,
  useSearchParams: () => mocks.search,
}));
vi.mock('@/features/onboarding/repository', () => ({ completeOnboarding: mocks.complete }));
vi.mock('@/features/profile/nickname-repository', () => ({ checkNicknameAvailability: mocks.availability }));
vi.mock('@/lib/analytics', () => ({ track: vi.fn(), trackSignUp: vi.fn(), readGaClientId: () => undefined }));
vi.mock('@/features/auth/auth', () => ({
  getUser: () => mocks.user,
  USER_CHANGED_EVENT: 'sc:user-changed',
  getSuggestedNickname: () => null,
  setSuggestedNickname: vi.fn(),
  getLoginMethod: () => 'google',
  setUser: mocks.setUser,
  logout: vi.fn(),
}));
vi.mock('@/features/onboarding/OnboardingDiscord', () => ({ OnboardingDiscord: () => null }));

const draft = {
  realName: '홍길동',
  nickname: '테스터',
  jobSelection: 'SWE',
  jobCustom: '',
  countryCode: 'KR',
  city: 'Seoul',
  timeZone: 'Asia/Seoul',
  termsOfServiceAgreed: true,
  privacyPolicyAgreed: true,
  marketingAgreed: false,
};
/** 서버로 가는 값 — 직군은 선택 코드 하나로 합쳐진다 */
const payloadFields = {
  realName: '홍길동',
  jobTitle: 'SWE',
  countryCode: 'KR',
  city: 'Seoul',
  timeZone: 'Asia/Seoul',
  termsOfServiceAgreed: true,
  privacyPolicyAgreed: true,
  marketingAgreed: false,
};
const draftKey = 'sc_onboarding_draft_1';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.search = new URLSearchParams();
  mocks.user = { id: 1 };
  sessionStorage.clear();
  // 현재 동의 문안 버전으로 저장된 초안 — 버전이 다르거나 없으면 동의 체크는 복원되지 않는다
  sessionStorage.setItem(draftKey, JSON.stringify({ ...draft, consentVersion: ONBOARDING_CONSENT_VERSION }));
  mocks.availability.mockResolvedValue({ available: true });
});
afterEach(cleanup);

async function readyForm() {
  render(<OnboardingPage />);
  await screen.findByText('사용할 수 있는 닉네임입니다');
  expect(screen.getByRole('checkbox', { name: '만 14세 이상입니다' })).not.toBeChecked();
  expect(screen.getByRole('button', { name: '가입 완료' })).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: '만 14세 이상입니다' }));
  return screen.getByRole('form', { name: '회원가입 정보' });
}

describe('onboarding form', () => {
  it('다른 탭에서 계정이 바뀌면 이전 회원의 가입 정보와 동의를 숨긴다', async () => {
    await readyForm();
    mocks.user = { id: 2 };
    fireEvent(window, new Event('storage'));

    expect(screen.getByRole('alert')).toHaveTextContent('로그인한 계정이 바뀌었어요');
    expect(screen.getByRole('button', { name: '화면 새로 불러오기' })).toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
  });

  it('계정 전환 알림이 오기 전에 가입을 눌러도 이전 계정의 정보를 전송하지 않는다', async () => {
    const form = await readyForm();
    mocks.user = { id: 2 };
    await act(async () => fireEvent.submit(form));

    expect(mocks.complete).not.toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('로그인한 계정이 바뀌었어요');
    expect(sessionStorage.getItem('sc_onboarding_draft_2')).toBeNull();
  });

  it('가입 요청 중 다른 계정으로 바뀌면 늦게 도착한 응답으로 세션을 덮어쓰지 않는다', async () => {
    const form = await readyForm();
    mocks.complete.mockImplementationOnce(async () => {
      mocks.user = { id: 2 };
      return { id: 1, nickname: draft.nickname, timeZone: draft.timeZone };
    });
    await act(async () => fireEvent.submit(form));

    expect(mocks.complete).toHaveBeenCalledTimes(1);
    expect(mocks.setUser).not.toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('로그인한 계정이 바뀌었어요');
  });

  it('다른 탭에서 로그아웃한 뒤에는 가입을 전송하지 않고 다시 로그인을 안내한다', async () => {
    const form = await readyForm();
    mocks.user = null;
    await act(async () => fireEvent.submit(form));

    expect(mocks.complete).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: '다시 로그인' })).toBeInTheDocument();
  });

  it('한글 조합 종료 이벤트 없이 입력칸을 벗어나도 최종 닉네임을 확인하고 가입할 수 있다', async () => {
    mocks.complete.mockResolvedValue({ id: 1, nickname: '새이름', timeZone: 'Asia/Seoul' });
    const form = await readyForm();
    const nickname = screen.getByRole('textbox', { name: /닉네임/ });
    fireEvent.compositionStart(nickname);
    fireEvent.change(nickname, { target: { value: '새이름' } });
    expect(screen.getByRole('button', { name: '가입 완료' })).toBeDisabled();

    fireEvent.blur(nickname);

    await screen.findByText('사용할 수 있는 닉네임입니다');
    expect(mocks.availability).toHaveBeenLastCalledWith('새이름', expect.any(AbortSignal));
    expect(screen.getByRole('button', { name: '가입 완료' })).toBeEnabled();
    fireEvent.submit(form);
    await waitFor(() => expect(mocks.complete).toHaveBeenCalledTimes(1));
    expect(mocks.complete).toHaveBeenCalledWith(
      expect.objectContaining({ ...payloadFields, nickname: '새이름', age14Confirmed: true }),
    );
  });

  it('조합 중에는 가입을 막고 정상 조합 종료 후에는 닉네임 확인을 재개한다', async () => {
    const form = await readyForm();
    const nickname = screen.getByRole('textbox', { name: /닉네임/ });
    fireEvent.compositionStart(nickname);
    fireEvent.change(nickname, { target: { value: '새이름' } });
    await act(async () => fireEvent.submit(form));
    expect(mocks.complete).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '가입 완료' })).toBeDisabled();

    fireEvent.compositionEnd(nickname);

    await screen.findByText('사용할 수 있는 닉네임입니다');
    expect(mocks.availability).toHaveBeenLastCalledWith('새이름', expect.any(AbortSignal));
    expect(screen.getByRole('button', { name: '가입 완료' })).toBeEnabled();
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it('조합 종료 없이 벗어난 닉네임의 형식이 잘못되면 오류를 표시하고 가입을 막는다', async () => {
    const form = await readyForm();
    const nickname = screen.getByRole('textbox', { name: /닉네임/ });
    fireEvent.compositionStart(nickname);
    fireEvent.change(nickname, { target: { value: '새이름!' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    fireEvent.blur(nickname);

    expect(screen.getByRole('alert')).toHaveTextContent("'!'는 사용할 수 없는 문자입니다");
    expect(screen.getByRole('button', { name: '가입 완료' })).toBeDisabled();
    await act(async () => fireEvent.submit(form));
    expect(mocks.complete).not.toHaveBeenCalled();
    expect(mocks.availability).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])(
    '조합 상태 복구 후 중복 확인 중 가입을 누르면 결과(%s)에 따라 한 번만 처리한다',
    async (available) => {
      mocks.complete.mockResolvedValue({ id: 1, nickname: '새이름', timeZone: 'Asia/Seoul' });
      const form = await readyForm();
      let resolve!: (result: { available: boolean }) => void;
      mocks.availability.mockImplementationOnce(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
      );
      const nickname = screen.getByRole('textbox', { name: /닉네임/ });
      fireEvent.compositionStart(nickname);
      fireEvent.change(nickname, { target: { value: '새이름' } });
      fireEvent.blur(nickname);
      await screen.findByText('확인 중입니다');
      await act(async () => fireEvent.submit(form));
      await waitFor(() => expect(mocks.availability).toHaveBeenCalledTimes(2));
      expect(mocks.complete).not.toHaveBeenCalled();

      await act(async () => resolve({ available }));

      if (available) {
        await waitFor(() => expect(mocks.replace).toHaveBeenCalled());
        expect(mocks.complete).toHaveBeenCalledTimes(1);
        expect(mocks.complete).toHaveBeenCalledWith(expect.objectContaining({ nickname: '새이름' }));
      } else {
        await screen.findByText('이미 사용중인 닉네임입니다');
        expect(screen.getByRole('button', { name: '가입 완료' })).toBeDisabled();
        expect(nickname).toHaveFocus();
        expect(mocks.complete).not.toHaveBeenCalled();
      }
    },
  );

  it.each(['만 14세 이상입니다', '이용약관 동의', '개인정보 수집·이용 동의'])(
    '조합 상태가 복구돼도 필수 동의(%s)가 빠져 있으면 가입을 막는다',
    async (consent) => {
      const form = await readyForm();
      fireEvent.click(screen.getByRole('checkbox', { name: consent }));
      const nickname = screen.getByRole('textbox', { name: /닉네임/ });
      fireEvent.compositionStart(nickname);
      fireEvent.change(nickname, { target: { value: '새이름' } });
      fireEvent.blur(nickname);
      await screen.findByText('사용할 수 있는 닉네임입니다');

      expect(screen.getByRole('button', { name: '가입 완료' })).toBeDisabled();
      await act(async () => fireEvent.submit(form));
      expect(mocks.complete).not.toHaveBeenCalled();
    },
  );

  it('submits restored values and removes the draft after successful completion', async () => {
    mocks.complete.mockResolvedValue({ id: 1, nickname: '테스터', timeZone: 'Asia/Seoul' });
    const form = await readyForm();
    fireEvent.submit(form);
    await waitFor(() => expect(mocks.replace).toHaveBeenCalled());
    expect(mocks.complete).toHaveBeenCalledWith(expect.objectContaining({ ...payloadFields, nickname: '테스터', age14Confirmed: true }));
    expect(sessionStorage.getItem(draftKey)).toBeNull();
  });

  it.each([
    ['일반 가입', '', '/ko/onboarding?step=discord&next=%2Fko%2Fmy'],
    ['스터디 신청', '/ko/studies/3?apply=1', '/ko/onboarding?step=discord&next=%2Fko%2Fstudies%2F3%3Fapply%3D1'],
    ['행사 신청', '/ko/events/5?apply=1', '/ko/events/5?apply=1'],
    ['문의 작성', '/ko/my/feedbacks?write=1', '/ko/my/feedbacks?write=1'],
    ['개선 의견', '/ko/studies/3?feedback=idea', '/ko/studies/3?feedback=idea'],
  ])('가입 목적별 복귀 — %s', async (_purpose, next, expected) => {
    if (next) mocks.search = new URLSearchParams({ next });
    mocks.complete.mockResolvedValue({ id: 1, nickname: '테스터', timeZone: 'Asia/Seoul' });
    const form = await readyForm();
    fireEvent.submit(form);
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith(expected));
  });

  it('blocks submission when the asynchronous nickname check reports a conflict', async () => {
    mocks.availability.mockResolvedValue({ available: false });
    render(<OnboardingPage />);
    await screen.findByText('이미 사용중인 닉네임입니다');
    fireEvent.click(screen.getByRole('checkbox', { name: '만 14세 이상입니다' }));
    fireEvent.submit(screen.getByRole('form', { name: '회원가입 정보' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '가입 완료' })).toBeDisabled());
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it('retains inputs after a server failure and does not duplicate a pending submission', async () => {
    let reject!: (reason: unknown) => void;
    mocks.complete.mockImplementation(
      () =>
        new Promise((_, fail) => {
          reject = fail;
        }),
    );
    const form = await readyForm();
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(mocks.complete).toHaveBeenCalledTimes(1));
    reject(new ApiError(500, 'failure'));
    await screen.findByText('저장하지 못했어요. 입력한 내용은 유지됐으니 다시 시도해 주세요.');
    expect(screen.getByRole('textbox', { name: /닉네임/ })).toHaveValue('테스터');
    expect(JSON.parse(sessionStorage.getItem(draftKey)!)).toEqual({ ...draft, consentVersion: ONBOARDING_CONSENT_VERSION });
    expect(screen.getByRole('checkbox', { name: '만 14세 이상입니다' })).toBeChecked();
  });
});
