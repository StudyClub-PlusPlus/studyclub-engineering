import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ZoneValue } from './ZoneValue';
import { USER_KEY } from '@/features/auth/auth';
import { KpiCards } from '@/features/dashboard/components/KpiCards';
import { saveDisplayTimeZone, syncProfileTimeZone } from '@/lib/use-display-timezone';
import { clearZoneChange, markZoneChange } from '@/lib/zone-flash';

const flashing = (text: string) => screen.getByText(text).classList.contains('sc-flash');
const answer = (body: unknown) => vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(body)));

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem(
    USER_KEY,
    JSON.stringify({ id: 6, email: 'a@b.c', nickname: null, picture: null, role: 'ADMIN', timeZone: 'Asia/Seoul' }),
  );
});
afterEach(() => {
  act(() => clearZoneChange());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('표시 시간대를 바꾸면 영향 받는 값이 빛난다', () => {
  it('헤더에서 다른 시간대를 저장하면 빛났다가 꺼진다', async () => {
    render(<ZoneValue>19:00 KST</ZoneValue>);
    expect(flashing('19:00 KST')).toBe(false);

    vi.useFakeTimers();
    answer({ timeZone: 'Europe/London', profileTimeZone: null });
    await act(() => saveDisplayTimeZone('Europe/London'));
    expect(flashing('19:00 KST')).toBe(true);

    act(() => vi.advanceTimersByTime(1200));
    expect(flashing('19:00 KST')).toBe(false);
  });

  it('같은 시간대를 다시 고르거나 프로필 설정을 읽어 온 것으로는 빛나지 않는다', async () => {
    render(<ZoneValue>19:00 KST</ZoneValue>);
    answer({ timeZone: 'Asia/Seoul', profileTimeZone: 'Asia/Seoul' });
    await act(() => saveDisplayTimeZone('Asia/Seoul'));
    expect(flashing('19:00 KST')).toBe(false);

    window.localStorage.removeItem('bo_display_timezone:6');
    answer({ timeZone: 'Europe/London', profileTimeZone: 'Asia/Seoul' });
    await act(() => syncProfileTimeZone());
    expect(flashing('19:00 KST')).toBe(false);
  });

  it('바꾼 뒤 서버 응답을 받아 늦게 그려지는 값도 빛나고, 한참 뒤에 연 값은 빛나지 않는다', () => {
    vi.useFakeTimers();
    act(() => markZoneChange());

    act(() => vi.advanceTimersByTime(3000));
    render(<ZoneValue>늦은 응답</ZoneValue>);
    expect(flashing('늦은 응답')).toBe(true);

    act(() => vi.advanceTimersByTime(2000));
    render(<ZoneValue>나중에 연 값</ZoneValue>);
    expect(flashing('나중에 연 값')).toBe(false);
  });

  it('표시가 만료되기 직전에 그려진 값도 끝까지 빛난다', () => {
    vi.useFakeTimers();
    act(() => markZoneChange());
    act(() => vi.advanceTimersByTime(4500));
    render(<ZoneValue>아슬한 응답</ZoneValue>);

    act(() => vi.advanceTimersByTime(800));
    expect(flashing('아슬한 응답')).toBe(true);

    act(() => vi.advanceTimersByTime(400));
    expect(flashing('아슬한 응답')).toBe(false);
  });

  it('전주 대비 값이 없으면 빈 자리가 빛나지 않는다', () => {
    const { container } = render(
      <KpiCards summary={{ data: { attendanceRate: 78, attendanceComparison: null } as never, isError: false }} />,
    );
    act(() => markZoneChange());
    expect(container.querySelector('.sc-flash')).toBeNull();
  });

  it('값이 비어 있는 칸은 빛나지 않는다', () => {
    render(<ZoneValue when={false}>미정</ZoneValue>);
    act(() => markZoneChange());
    expect(flashing('미정')).toBe(false);
  });
});
