import { afterEach, describe, expect, it, vi } from 'vitest';

import { getDisplayTimeZone } from './use-display-timezone';

const user = vi.hoisted(() => ({ current: null as { timeZone?: string } | null }));
vi.mock('@/features/auth/auth', () => ({ getUser: () => user.current, USER_CHANGED_EVENT: 'user-changed' }));

function deviceZone(timeZone: string | undefined) {
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
    timeZone,
  } as Intl.ResolvedDateTimeFormatOptions);
}

// 상세의 모집 마감은 이 값으로 요청한 응답을 그대로 보여 준다 (POL-0006: 프로필 → 기기 → 서울)
describe('getDisplayTimeZone', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    user.current = null;
  });

  it('로그인하면 프로필 시간대를 먼저 쓴다', () => {
    user.current = { timeZone: 'Europe/London' };
    deviceZone('America/New_York');
    expect(getDisplayTimeZone()).toBe('Europe/London');
  });

  it('비로그인이면 기기 시간대를 쓴다', () => {
    deviceZone('America/New_York');
    expect(getDisplayTimeZone()).toBe('America/New_York');
  });

  it('기기 시간대도 모르면 서울이다', () => {
    deviceZone(undefined);
    expect(getDisplayTimeZone()).toBe('Asia/Seoul');
  });
});
