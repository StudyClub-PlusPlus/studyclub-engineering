import { formattingZone } from '@studyclub/utils';
/**
 * ISO 타임스탬프를 주어진 시간대의 `yyyy-mm-dd` 로 변환한다.
 * 날짜만 있는 값(`2026-10-15`)은 그대로 반환한다.
 * 파싱 실패 시 undefined.
 *
 * 백오피스는 운영자 프로필 시간대로 보인다 — 호출 측이 `useDisplayTimeZone()` 결과를 넘긴다.
 */
export function zonedDate(raw: string | undefined | null, tz: string): string | undefined {
  if (!raw) return undefined;
  if (!/T/.test(raw)) return raw.slice(0, 10); // 이미 날짜만 있는 값
  const at = new Date(raw);
  if (Number.isNaN(at.getTime())) return undefined;
  return new Intl.DateTimeFormat('en-CA', { timeZone: formattingZone(tz, at) }).format(at);
}

/** ISO 타임스탬프를 주어진 시간대의 `HH:mm` 으로 변환한다. 파싱 실패 시 undefined. */
export function zonedTime(raw: string | undefined | null, tz: string): string | undefined {
  if (!raw) return undefined;
  const at = new Date(raw);
  if (Number.isNaN(at.getTime())) return undefined;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: formattingZone(tz, at),
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at);
}

/** 주어진 시간대의 벽시계 `yyyy-mm-dd` + `HH:mm` 을 UTC ISO 로 변환한다. */
export function zonedIso(date: string, time: string, tz: string): string {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi, s = 0] = time.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  const offset = getOffsetMs(new Date(guess), tz);
  const first = new Date(guess - offset);
  // 서머타임 경계를 한 번 더 보정
  const offset2 = getOffsetMs(first, tz);
  return new Date(guess - offset2).toISOString();
}

/** 날짜의 자정(00:00:00) — 진행 시작일처럼 "그 지역의 하루 시작"을 뜻하는 날짜에 사용. */
export function zonedMidnightIso(date: string, tz: string): string {
  return zonedIso(date, '00:00', tz);
}

/** 날짜의 23:59:59 — 모집 마감일처럼 "그날 끝까지"를 뜻하는 날짜에 사용. */
export function zonedEndOfDayIso(date: string, tz: string): string {
  return zonedIso(date, '23:59:59', tz);
}

/** 주어진 순간의 시간대 UTC 오프셋(ms). 서머타임이 있으면 날짜마다 다르다. */
function getOffsetMs(instant: Date, tz: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: formattingZone(tz, instant),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(instant)
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}
