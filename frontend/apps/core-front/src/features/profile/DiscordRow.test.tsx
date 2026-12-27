// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
let linked = false;
const linkDiscordMock = vi.fn(async () => {
  linked = true;
});
// 실제 unlinkDiscord · linkDiscord 처럼 끝나면 계정 캐시를 다시 받게 한다
const unlinkDiscordMock = vi.fn(async () => {
  linked = false;
  await client.invalidateQueries();
});

vi.mock('@/features/profile/discord', () => ({
  DISCORD_LINK_READY: true,
  DiscordPopupError: class DiscordPopupError extends Error {},
  linkDiscord: () => linkDiscordMock(),
  unlinkDiscord: () => unlinkDiscordMock(),
  requestDiscordCode: async () => 'code',
}));
vi.mock('@/features/profile/repository', () => ({
  fetchAccount: async () => ({ discordLinked: linked, discordHandle: linked ? 'crew' : null }),
}));
vi.mock('@/lib/query-client', () => ({
  getQueryClient: () => client,
}));

describe('DiscordRow — 제3자 제공 동의', () => {
  beforeEach(() => {
    linked = false;
    linkDiscordMock.mockClear();
    unlinkDiscordMock.mockClear();
    client.clear();
  });
  afterEach(cleanup);

  it('연결·해제 뒤 다시 연결하려면 동의를 새로 체크해야 한다', async () => {
    const { DiscordRow } = await import('./DiscordRow');
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={client}>
        <DiscordRow accountId={7} locale='ko' preview={false} onExpired={() => {}} />
      </QueryClientProvider>,
    );

    await user.click(await screen.findByRole('checkbox', { name: /제3자 제공/ }));
    await user.click(screen.getByRole('button', { name: '연결하기' }));
    await user.click(await screen.findByRole('button', { name: '연결 해제' }));

    const box = await screen.findByRole<HTMLInputElement>('checkbox', { name: /제3자 제공/ });
    await waitFor(() => expect(unlinkDiscordMock).toHaveBeenCalled());
    expect(box.checked).toBe(false);
    expect(screen.getByRole('button', { name: '연결하기' })).toBeDisabled();
  });
});
