import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  getDisplayTimeZone,
  saveDisplayTimeZone,
  syncProfileTimeZone,
  useDisplayTimeZone,
} from './use-display-timezone';
import { USER_KEY } from '@/features/auth/auth';

const session = (timeZone: string | null) =>
  window.localStorage.setItem(
    USER_KEY,
    JSON.stringify({ id: 6, email: 'a@b.c', nickname: null, picture: null, role: 'ADMIN', timeZone }),
  );
const me = (body: unknown) => vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(body)));

function Zone() {
  return <span>{useDisplayTimeZone()}</span>;
}

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('백오피스를 열 때 프로필 시간대 반영', () => {
  it('로그인 뒤 사이트에서 바꾼 시간대가 다시 로그인하지 않아도 화면 기준이 된다', async () => {
    session('Asia/Seoul');
    me({ timeZone: null, profileTimeZone: 'America/Los_Angeles' });
    render(<Zone />);
    expect(screen.getByText('Asia/Seoul')).toBeTruthy();

    await act(() => syncProfileTimeZone());

    expect(screen.getByText('America/Los_Angeles')).toBeTruthy();
    expect(JSON.parse(window.localStorage.getItem(USER_KEY)!).id).toBe(6);
  });

  it('이 브라우저의 헤더가 다른 기기의 설정보다 먼저이고 프로필과 분리된다', async () => {
    session('Asia/Seoul');
    localStorage.setItem('bo_display_timezone:6', 'America/Los_Angeles');
    me({ timeZone: 'Europe/London', profileTimeZone: 'Asia/Seoul' });
    await syncProfileTimeZone();
    expect(getDisplayTimeZone()).toBe('America/Los_Angeles');
    me({ timeZone: 'America/Toronto', profileTimeZone: 'Asia/Seoul' });
    await saveDisplayTimeZone('America/Toronto');
    expect(getDisplayTimeZone()).toBe('America/Toronto');
    expect(JSON.parse(localStorage.getItem(USER_KEY)!).timeZone).toBe('Asia/Seoul');
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/admin/me/display-time-zone'),
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ timeZone: 'America/Toronto' }) }),
    );
  });
  it('헤더 저장에 실패하면 이전 선택을 유지한다', async () => {
    session('Asia/Seoul');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })));
    await expect(saveDisplayTimeZone('Europe/London')).rejects.toThrow();
    expect(getDisplayTimeZone()).toBe('Asia/Seoul');
  });

  it('프로필을 못 읽으면 로그인 때 받은 시간대를 그대로 쓴다', async () => {
    session('Asia/Seoul');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    render(<Zone />);

    await act(() => syncProfileTimeZone());

    expect(screen.getByText('Asia/Seoul')).toBeTruthy();
  });

  it('로그인 전에는 프로필을 읽지 않는다', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await syncProfileTimeZone();
    expect(fetch).not.toHaveBeenCalled();
  });
});
