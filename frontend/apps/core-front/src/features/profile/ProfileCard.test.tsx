// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SessionUser } from '@/features/auth/auth';

let account = {
  id: 7,
  email: 'crew@example.com',
  nickname: '크루',
  picture: null,
  role: 'MEMBER',
  timeZone: 'Asia/Seoul',
  onboardingCompletedAt: '2026-01-01T00:00:00Z',
  profileCompleted: true,
  realName: '홍길동',
  jobTitle: '백엔드',
  countryCode: 'KR',
  city: 'Seoul',
  discordLinked: false,
} as Record<string, unknown>;

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock('@/features/auth/auth', () => ({ logout: vi.fn(), setUser: vi.fn() }));
vi.mock('@/features/auth/preview', () => ({ isPreview: () => false }));
vi.mock('@/features/profile/repository', () => ({ fetchAccount: async () => account }));
vi.mock('@/features/profile/nickname-repository', () => ({ checkNicknameAvailability: async () => ({ available: true }) }));
vi.mock('@/features/profile/DiscordRow', () => ({ DiscordRow: () => <div>디스코드 연결 행</div> }));
vi.mock('@/features/profile/queries', () => ({
  profileKeys: { account: (id: number) => ['profile', 'account', id] },
  useUpdateProfile: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useFetchLatestAccount: () => async () => account,
  useMarketingConsent: () => ({ data: { agreed: false }, isError: false }),
  useChangeMarketingConsent: () => ({ mutate: vi.fn(), isPending: false, isError: false, error: null }),
  useAttachProfileImage: () => ({ mutateAsync: vi.fn() }),
  useRemoveProfileImage: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));
vi.mock('@/lib/upload', () => ({ uploadImage: vi.fn() }));
vi.mock('@/lib/query-client', () => ({ getQueryClient: () => new QueryClient() }));

const sessionUser = { ...account, discordNickname: undefined } as unknown as SessionUser;

async function openEditor() {
  const { ProfileCard } = await import('./ProfileCard');
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ProfileCard user={sessionUser} locale='ko' onUserChange={() => {}} />
    </QueryClientProvider>,
  );
  await user.click(await screen.findByRole('button', { name: '내 정보 수정' }));
  await screen.findByRole('button', { name: '저장' });
  return user;
}

describe('ProfileCard — 직군 직접 입력 오류 (리뷰 15)', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it('잘못 입력해 생긴 오류가 값을 고쳐 쓰면 저장 전에 바로 사라진다', async () => {
    await openEditor();
    const custom = document.getElementById('profile-job-custom') as HTMLInputElement;
    expect(custom).toBeTruthy();

    fireEvent.change(custom, { target: { value: '백/엔드' } });
    expect(await screen.findByText('슬래시(/)는 사용할 수 없습니다')).toBeInTheDocument();

    fireEvent.change(custom, { target: { value: '백엔드' } });
    await waitFor(() => expect(screen.queryByText('슬래시(/)는 사용할 수 없습니다')).not.toBeInTheDocument());
  });

  it('길이 초과 오류도 10자 이내로 줄이면 바로 사라진다', async () => {
    await openEditor();
    const custom = document.getElementById('profile-job-custom') as HTMLInputElement;

    fireEvent.change(custom, { target: { value: '가'.repeat(11) } });
    expect(await screen.findByText('10자 이내로 입력해 주세요')).toBeInTheDocument();

    fireEvent.change(custom, { target: { value: '가'.repeat(10) } });
    await waitFor(() => expect(screen.queryByText('10자 이내로 입력해 주세요')).not.toBeInTheDocument());
  });
});

describe('ProfileCard — 취소·저장과 즉시 반영 설정의 영역 (리뷰 14)', () => {
  afterEach(cleanup);

  it('취소·저장은 시간대 바로 아래에 있고, 디스코드·마케팅 수신은 별도 카드에 있다', async () => {
    await openEditor();
    const save = screen.getByRole('button', { name: '저장' });
    const cancel = screen.getByRole('button', { name: '취소' });
    const discord = screen.getByText('디스코드 연결 행');
    const marketing = screen.getByText('마케팅 수신');
    const zone = screen.getByText('시간대');

    // 같은 카드 안: 시간대 → 취소 · 저장
    expect(zone.closest('section')).toBe(save.closest('section'));
    expect(cancel.closest('section')).toBe(save.closest('section'));
    // 문서 순서: 시간대 → 저장 → 디스코드 → 마케팅 수신
    const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(zone, save)).toBe(true);
    expect(follows(save, discord)).toBe(true);
    expect(follows(discord, marketing)).toBe(true);
    // 즉시 반영되는 두 설정은 취소 · 저장이 있는 카드 밖이다
    expect(discord.closest('section')).not.toBe(save.closest('section'));
    expect(marketing.closest('section')).toBe(discord.closest('section'));
  });

  it('취소하면 프로필 카드만 닫히고 디스코드·마케팅 카드는 그대로 남는다', async () => {
    const user = await openEditor();

    await user.click(screen.getByRole('button', { name: '취소' }));

    expect(screen.queryByRole('button', { name: '저장' })).not.toBeInTheDocument();
    expect(screen.getByText('디스코드 연결 행')).toBeInTheDocument();
    expect(screen.getByText('마케팅 수신')).toBeInTheDocument();
  });
});

describe('ProfileCard — 연결된 회원에게 알리는 반영 범위 (리뷰 14)', () => {
  const NOTICE = '이름·직군·도시를 바꾸면 참여 중이거나 완주한 스터디 화면에도 자동으로 반영돼요.';
  const initial = account;
  afterEach(() => {
    cleanup();
    account = initial;
  });

  it('디스코드를 연결한 회원이 수정할 때 스터디 화면에 반영된다고만 알린다 — 서버 별명은 말하지 않는다', async () => {
    account = { ...initial, discordLinked: true };
    await openEditor();

    expect(screen.getByText(NOTICE)).toBeInTheDocument();
    expect(screen.queryByText(/디스코드 서버 별명/)).not.toBeInTheDocument();
  });

  it('연결하지 않은 회원에게는 알리지 않는다', async () => {
    account = { ...initial, discordLinked: false };
    await openEditor();

    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });
});
