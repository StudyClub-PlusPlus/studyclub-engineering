// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.fn();
const replace = vi.fn();

vi.mock('next/navigation', () => ({
  useParams: () => ({ locale: 'ko' }),
  useRouter: () => ({ push, replace }),
  usePathname: () => '/ko/my/feedbacks',
}));
vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));
vi.mock('@/lib/use-url-state', () => ({
  pageOf: () => 1,
  useUrlState: () => [{ page: '1', write: '' }, vi.fn()],
}));
vi.mock('./useOnboardedAccount', () => ({ useOnboardedAccount: () => 7 }));
vi.mock('./queries', () => ({
  useMyFeedbacks: () => ({
    data: { items: [], total: 0 },
    error: null,
    isPending: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));
vi.mock('./FeedbackDialog', () => ({
  FeedbackDialog: ({ open }: { open: boolean }) => (open ? <div role='dialog'>문의 작성 창</div> : null),
}));

function signIn(profileCompleted: boolean | undefined) {
  window.localStorage.setItem(
    'sc_user',
    JSON.stringify({
      id: 7,
      email: 'member@example.com',
      nickname: '크루',
      picture: null,
      role: 'MEMBER',
      timeZone: 'Asia/Seoul',
      onboardingCompletedAt: '2026-01-01T00:00:00Z',
      ...(profileCompleted === undefined ? {} : { profileCompleted }),
    }),
  );
}

describe('내 문의 — 문의하기 버튼', () => {
  beforeEach(() => {
    push.mockClear();
    replace.mockClear();
  });
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it('보충 전 회원이 누르면 작성 창을 열지 않고 보충 입력으로 보내며, 돌아올 주소는 ?write=1 이다', async () => {
    signIn(false);
    const { MyFeedbackList } = await import('./MyFeedbackList');
    render(<MyFeedbackList />);

    await userEvent.setup().click(screen.getAllByRole('button', { name: '문의하기' })[0]!);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(push).toHaveBeenCalledWith(
      `/ko/onboarding?step=profile&next=${encodeURIComponent('/ko/my/feedbacks?write=1')}`,
    );
  });

  it('프로필을 마친 회원은 바로 작성 창이 열린다', async () => {
    signIn(true);
    const { MyFeedbackList } = await import('./MyFeedbackList');
    render(<MyFeedbackList />);

    await userEvent.setup().click(screen.getAllByRole('button', { name: '문의하기' })[0]!);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});
