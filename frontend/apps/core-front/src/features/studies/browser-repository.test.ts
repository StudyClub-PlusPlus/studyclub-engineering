import { beforeEach, describe, expect, it, vi } from 'vitest';

import { recordStudyView } from './browser-repository';

const session = vi.hoisted(() => ({ user: null as { id: number } | null }));
vi.mock('@/features/auth/auth', () => ({ getUser: () => session.user }));

const fetchMock = vi.fn<typeof fetch>();
const paths = () => fetchMock.mock.calls.map(([input]) => String(input).replace('http://localhost:8080', ''));
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe('recordStudyView', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    session.user = null;
  });

  it('로그인 상태면 토큰을 먼저 갱신한다 — 만료된 캡틴이 비로그인으로 세이지 않는다', async () => {
    session.user = { id: 1 };
    fetchMock.mockResolvedValueOnce(reply(200, { ok: true })).mockResolvedValueOnce(reply(200, { viewCount: 3 }));

    await expect(recordStudyView(7)).resolves.toEqual({ viewCount: 3 });
    expect(paths()).toEqual(['/api/auth/refresh', '/api/studies/7/views']);
  });

  it.each([401, 502])('갱신에 실패(%i)하면 기록하지 않는다', async (status) => {
    session.user = { id: 1 };
    fetchMock.mockResolvedValue(reply(status, {}));

    await expect(recordStudyView(7)).rejects.toThrow();
    expect(paths()).toEqual(['/api/auth/refresh']);
  });

  it('비로그인은 갱신 없이 바로 기록한다', async () => {
    fetchMock.mockResolvedValueOnce(reply(200, { viewCount: 1 }));

    await recordStudyView(7);
    expect(paths()).toEqual(['/api/studies/7/views']);
  });
});
