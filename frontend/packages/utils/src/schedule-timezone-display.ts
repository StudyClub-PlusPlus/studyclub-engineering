import type { Locale } from '@studyclub/types';

import { formattingZone } from './time-zone-rules';
import { instantZoneLabel, zoneLabel as regionLabel } from './time-zones';

const CITY: Record<string, { ko: string; en: string; symbol: string }> = {
  'Asia/Seoul': { ko: '서울', en: 'Seoul', symbol: 'KST' },
  'America/New_York': { ko: '뉴욕', en: 'New York', symbol: 'ET' },
  'America/Toronto': { ko: '토론토', en: 'Toronto', symbol: 'ET' },
  'America/Vancouver': { ko: '밴쿠버', en: 'Vancouver', symbol: 'PCT' },
  'America/Los_Angeles': { ko: 'LA', en: 'LA', symbol: 'PT' },
};

const symbols = new Map<string, string>();
const HALF_YEAR_MS = 182 * 24 * 60 * 60 * 1000;

/**
 * 날짜 없는 선택 메뉴·화면 제목에는 ET/PT, 연중 UTC−7인 밴쿠버에는 PCT를 쓴다.
 * 약칭이 없는 시간대는 「Sydney Time」 · 「United Kingdom Time」 같은 긴 이름 대신 도시 이름(`Sydney` · `London`).
 * 오프셋은 쓰지 않는다 — 날짜가 없으면 서머타임 중인지 모른다.
 */
export function zoneSymbol(zone: string): string {
  const symbol = CITY[zone]?.symbol;
  if (symbol) return symbol;
  let found = symbols.get(zone);
  if (!found) {
    found = genericSymbol(zone) ?? cityName(zone);
    symbols.set(zone, found);
  }
  return found;
}

// 지금과 반년 뒤의 이름이 다르면(서머타임을 고정한 앨버타처럼 계절마다 「MT」 · 「MT (Canada)」) 약칭을 믿지 않는다.
function genericSymbol(zone: string): string | undefined {
  const format = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortGeneric' });
  const nameAt = (ms: number) => format.formatToParts(new Date(ms)).find((p) => p.type === 'timeZoneName')?.value;
  const now = Date.now();
  const generic = nameAt(now);
  if (!generic || generic !== nameAt(now + HALF_YEAR_MS) || /\s|^GMT[+-]/.test(generic)) return undefined;
  return generic;
}

// 옛 IANA 이름(Asia/Calcutta · Europe/Kiev)도 시간대 고르기와 같은 도시 이름으로 적는다.
function cityName(zone: string): string {
  const label = regionLabel(zone, 'en');
  return label.includes(' · ') ? label.split(' · ').pop()! : zone.split('/').pop()!.replaceAll('_', ' ');
}

export function scheduleZoneTitle(zone: string, locale: Locale = 'ko', at?: Date): string {
  const city = CITY[zone]?.[locale] ?? regionLabel(zone, locale);
  const symbol = at ? instantZoneLabel(zone, at) : zoneSymbol(zone);
  return city === symbol || city.endsWith(` · ${symbol}`) ? city : `${city}(${symbol})`;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function wallParts(at: Date, zone: string) {
  const key = formattingZone(zone, at);
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: key,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(key, formatter);
  }
  const p = Object.fromEntries(formatter.formatToParts(at).map(({ type, value }) => [type, value]));
  return {
    date: p.year + '-' + p.month + '-' + p.day,
    time: p.hour + ':' + p.minute,
  };
}

export function localDateTime(at: Date, zone: string): string {
  const { date, time } = wallParts(at, zone);
  const day = ['일', '월', '화', '수', '목', '금', '토'][new Date(date + 'T00:00:00Z').getUTCDay()];
  return date + ' (' + day + ') ' + time;
}

/** 기준 지역과 조회 지역의 시차가 달라지는 회차만 반환한다. */
export function relativeTimeChanges(instants: readonly string[], sourceZone: string, viewerZone: string) {
  const difference = (at: Date) => {
    const source = wallParts(at, sourceZone);
    const viewer = wallParts(at, viewerZone);
    return Date.parse(viewer.date + 'T' + viewer.time + ':00Z') - Date.parse(source.date + 'T' + source.time + ':00Z');
  };
  const ordered = [...instants].sort((a, b) => Date.parse(a) - Date.parse(b));
  const changes: { at: string; before: string; after: string }[] = [];
  for (let i = 1; i < ordered.length; i += 1) {
    const previous = new Date(ordered[i - 1]!);
    const current = new Date(ordered[i]!);
    const before = difference(previous);
    const after = difference(current);
    if (before === after) continue;
    const source = wallParts(current, sourceZone);
    const previousClock = new Date(Date.parse(source.date + 'T' + source.time + ':00Z') + before);
    changes.push({
      at: ordered[i]!,
      before: previousClock.toISOString().slice(11, 16),
      after: wallParts(current, viewerZone).time,
    });
  }
  return changes;
}
