// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/http';

const replace = vi.fn();
const fetchAccountMock = vi.fn();
let pathname = '/ko/my/saved';

vi.mock('next/navigation', () => ({
  useParams: () => ({ locale: 'ko' }),
  usePathname: () => pathname,
  useRouter: () => ({ replace, push: vi.fn() }),
}));
vi.mock('@/features/auth/preview', () => ({ IS_DEV: false, syncPreview: () => null }));
vi.mock('@/features/profile/repository', () => ({ fetchAccount: () => fetchAccountMock() }));
vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));

const account = {
  id: 7,
  email: 'member@example.com',
  nickname: '크루',
  picture: null,
  role: 'MEMBER',
  timeZone: 'Asia/Seoul',
  onboardingCompletedAt: '2026-01-01T00:00:00Z',
};

/** 이 기능을 내보내기 전부터 로그인해 둔 세션 — profileCompleted 가 없다 */
function signInWithOldSession() {
  window.localStorage.setItem('sc_user', JSON.stringify(account));
}

function open(path: string) {
  pathname = path.split('?')[0]!;
  window.history.replaceState({}, '', path);
}

async function renderGuard() {
  const { MemberAccessGuard } = await import('./MemberAccessGuard');
  return render(
    <MemberAccessGuard>
      <p>회원 화면</p>
    </MemberAccessGuard>,
  );
}

describe('MemberAccessGuard — 완성 여부를 모르는 옛 세션', () => {
  beforeEach(() => {
    replace.mockClear();
    fetchAccountMock.mockReset();
    signInWithOldSession();
  });
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it('보충이 필요한 회원이면 화면을 열지 않고 보충 입력으로 보낸다', async () => {
    open('/ko/my/saved');
    fetchAccountMock.mockResolvedValue({ ...account, profileCompleted: false });
    await renderGuard();

    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith(`/ko/onboarding?step=profile&next=${encodeURIComponent('/ko/my/saved')}`),
    );
    expect(screen.queryByText('회원 화면')).not.toBeInTheDocument();
    expect(fetchAccountMock).toHaveBeenCalledTimes(1);
  });

  it('확인 중에는 화면을 그리지 않고, 프로필이 완성돼 있으면 그 뒤에 연다', async () => {
    open('/ko/my/saved');
    let finish!: (value: unknown) => void;
    fetchAccountMock.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await renderGuard();

    expect(screen.queryByText('회원 화면')).not.toBeInTheDocument();
    finish({ ...account, profileCompleted: true });

    expect(await screen.findByText('회원 화면')).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem('sc_user') ?? '{}').profileCompleted).toBe(true);
    expect(replace).not.toHaveBeenCalled();
  });

  it('보충 전에도 열려 있는 화면(기존 일정)은 서버에 묻지 않고 바로 연다', async () => {
    open('/ko/my/joined/3/schedule');
    await renderGuard();

    expect(await screen.findByText('회원 화면')).toBeInTheDocument();
    expect(fetchAccountMock).not.toHaveBeenCalled();
  });

  it('확인 중 세션이 끝났다고 하면(401) 로그인으로 보낸다', async () => {
    open('/ko/my/saved');
    fetchAccountMock.mockRejectedValue(new ApiError(401, 'unauthorized'));
    await renderGuard();

    await waitFor(() => expect(replace).toHaveBeenCalledWith(`/ko/login?next=${encodeURIComponent('/ko/my/saved')}`));
    expect(screen.queryByText('회원 화면')).not.toBeInTheDocument();
  });

  it('확인이 서버 오류로 실패하면 화면을 막지 않는다 — 서버가 403 으로 최종 판정한다', async () => {
    open('/ko/my/saved');
    fetchAccountMock.mockRejectedValue(new ApiError(500, 'server error'));
    await renderGuard();

    expect(await screen.findByText('회원 화면')).toBeInTheDocument();
    expect(fetchAccountMock).toHaveBeenCalledTimes(1);
  });
});
