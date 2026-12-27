// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchQuery = vi.fn();
const setUser = vi.fn();

vi.mock('@/lib/query-client', () => ({ getQueryClient: () => ({ fetchQuery }) }));
vi.mock('@/features/auth/auth', () => ({ getUser: () => ({ id: 7 }), setUser: (user: unknown) => setUser(user) }));

import { syncDiscordNickname } from './discord';

beforeEach(() => vi.clearAllMocks());
afterEach(() => window.localStorage.clear());

describe('syncDiscordNickname — 서버 별명을 읽기만 한다 (리뷰 5)', () => {
  it('서버 값을 돌려주되 세션에는 쓰지 않는다', async () => {
    fetchQuery.mockResolvedValue({ discordNickname: ' 홍길동/백엔드/서울 ' });

    await expect(syncDiscordNickname(7)).resolves.toBe('홍길동/백엔드/서울');
    expect(setUser).not.toHaveBeenCalled();
  });

  it('별명이 비어 있으면 null 이다', async () => {
    fetchQuery.mockResolvedValue({ discordNickname: null });
    await expect(syncDiscordNickname(7)).resolves.toBeNull();
  });

  it('읽지 못하면 옛 값을 쓰지 않고 null 이다', async () => {
    fetchQuery.mockRejectedValue(new Error('network'));

    await expect(syncDiscordNickname(7)).resolves.toBeNull();
    expect(setUser).not.toHaveBeenCalled();
  });
});
