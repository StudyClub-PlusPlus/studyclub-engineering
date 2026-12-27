import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_BACKOFFICE_URL = 'https://back-office.example.com';
  return { user: null as Record<string, unknown> | null, logout: vi.fn() };
});
vi.mock('next/navigation', () => ({
  usePathname: () => '/ko/studies',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/features/auth/auth', () => ({
  getUser: () => mocks.user,
  logout: mocks.logout,
  USER_CHANGED_EVENT: 'test-user-changed',
}));
vi.mock('@/features/auth/preview', () => ({
  IS_DEV: false,
  enterPreview: vi.fn(),
  syncPreview: () => mocks.user,
}));

import { NavAuth } from './NavAuth';

const member = {
  id: 1,
  email: 'crew@example.com',
  nickname: '크루',
  picture: null,
  role: 'MEMBER',
  onboardingCompletedAt: '2026-01-01T00:00:00Z',
};
const captain = { ...member, role: 'ADMIN' };

const openMenu = () => fireEvent.click(screen.getByRole('button', { name: /크루/ }));
const backoffice = () => screen.queryByRole('link', { name: /백오피스|Back office/ });

beforeEach(() => {
  mocks.user = member;
});
afterEach(cleanup);

describe('헤더 프로필 메뉴의 백오피스', () => {
  it('캡틴에게는 백오피스 첫 화면을 새 탭으로 여는 항목이 보인다', () => {
    mocks.user = captain;
    render(<NavAuth locale='ko' />);
    openMenu();

    expect(backoffice()).toHaveTextContent('백오피스');
    expect(backoffice()).toHaveAttribute('href', 'https://back-office.example.com');
    expect(backoffice()).toHaveAttribute('target', '_blank');
    expect(backoffice()).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('누르면 메뉴가 닫힌다', () => {
    mocks.user = captain;
    render(<NavAuth locale='ko' />);
    openMenu();
    fireEvent.click(backoffice()!);

    expect(screen.queryByText('crew@example.com')).not.toBeInTheDocument();
  });

  it('영문 화면에서는 Back office 로 보인다', () => {
    mocks.user = captain;
    render(<NavAuth locale='en' />);
    openMenu();

    expect(backoffice()).toHaveTextContent('Back office');
  });

  it('캡틴이 아니면 항목이 없다', () => {
    render(<NavAuth locale='ko' />);
    openMenu();

    expect(screen.getByRole('link', { name: '마이페이지' })).toBeInTheDocument();
    expect(backoffice()).not.toBeInTheDocument();
  });

  it('온보딩을 마치지 않은 캡틴은 프로필 메뉴 없이 가입 마무리만 보인다', () => {
    mocks.user = { ...captain, onboardingCompletedAt: null };
    render(<NavAuth locale='ko' />);

    expect(screen.getByRole('link', { name: '가입 마무리' })).toHaveAttribute('href', '/ko/onboarding');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(backoffice()).not.toBeInTheDocument();
  });

  it('비로그인은 돌아올 주소를 담은 로그인만 보인다', () => {
    mocks.user = null;
    render(<NavAuth locale='ko' />);

    expect(screen.getByRole('link', { name: '로그인' })).toHaveAttribute('href', '/ko/login?next=%2Fko%2Fstudies');
    expect(backoffice()).not.toBeInTheDocument();
  });

  it('로그아웃하면 프로필 메뉴가 사라진다', async () => {
    mocks.user = captain;
    render(<NavAuth locale='ko' />);
    openMenu();
    fireEvent.click(screen.getByRole('button', { name: '로그아웃' }));

    expect(await screen.findByRole('link', { name: '로그인' })).toBeInTheDocument();
    expect(mocks.logout).toHaveBeenCalled();
  });
});
