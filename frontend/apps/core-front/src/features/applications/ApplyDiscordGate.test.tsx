// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/ko/studies/1',
}));
vi.mock('@/features/auth/auth', () => ({
  getUser: () => ({ id: 7 }),
  clearSession: vi.fn(),
}));
vi.mock('@/features/profile/discord', () => ({
  DISCORD_LINK_READY: true,
  DiscordPopupError: class DiscordPopupError extends Error {},
  fetchDiscordHandle: async () => null,
  isNotInGuild: () => false,
  linkDiscord: vi.fn(),
  linkErrorCopy: () => ({ ko: '', en: '' }),
  requestDiscordCode: async () => 'code',
}));

describe('ApplyDiscordGate — 제3자 제공 동의', () => {
  afterEach(cleanup);

  it('체크한 뒤 취소하고 다시 열면 체크가 풀려 있다', async () => {
    const { ApplyDiscordGate } = await import('./ApplyDiscordGate');
    const user = userEvent.setup();
    const props = { locale: 'ko' as const, onLinked: () => {} };
    const { rerender } = render(<ApplyDiscordGate {...props} open onClose={() => {}} />);

    await user.click(await screen.findByRole('checkbox', { name: /제3자 제공/ }));
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: /제3자 제공/ }).checked).toBe(true);
    await user.click(screen.getByRole('button', { name: '취소' }));
    rerender(<ApplyDiscordGate {...props} open={false} onClose={() => {}} />);
    rerender(<ApplyDiscordGate {...props} open onClose={() => {}} />);

    expect(await screen.findByRole<HTMLInputElement>('checkbox', { name: /제3자 제공/ })).not.toBeChecked();
  });
});
