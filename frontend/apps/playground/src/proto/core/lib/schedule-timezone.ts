import type { Locale } from '@core/lib/content';
import { usesVancouverPacificTime } from '@core/lib/time-zone-rules';
import { zoneLabel } from '@core/lib/time-zones';
import { ZONES } from '@core/lib/zones';

const CITY: Record<string, { ko: string; en: string; symbol: string }> = {
  'Asia/Seoul': { ko: '서울', en: 'Seoul', symbol: 'KST' },
  'America/New_York': { ko: '뉴욕', en: 'New York', symbol: 'ET' },
  'America/Toronto': { ko: '토론토', en: 'Toronto', symbol: 'ET' },
  'America/Vancouver': { ko: '밴쿠버', en: 'Vancouver', symbol: 'PCT' },
  'America/Los_Angeles': { ko: 'LA', en: 'LA', symbol: 'PT' },
};

export function isValidZone(zone?: string | null): zone is string {
  if (!zone) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** 프로필 → 브라우저 → 최종 기본값. 거주 권역으로 동부·서부를 추측하지 않는다. */
export function resolveDisplayZone(profile?: string | null, browser?: string | null): string {
  return isValidZone(profile) ? profile : isValidZone(browser) ? browser : 'Asia/Seoul';
}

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
  const label = zoneLabel(zone, 'en');
  return label.includes(' · ') ? label.split(' · ').pop()! : zone.split('/').pop()!.replaceAll('_', ' ');
}

/** 날짜가 있는 회차에는 그 순간의 약칭을 쓴다. 밴쿠버는 LA와 독립적으로 계산한다. */
export function zoneAbbreviation(zone: string, at: Date): string {
  if (zone === 'Asia/Seoul') return 'KST';
  if (usesVancouverPacificTime(zone, at)) return 'PCT';
  return (
    new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'short' })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName')?.value ?? zone
  );
}

export function scheduleZoneTitle(zone: string, locale: Locale = 'ko', at?: Date): string {
  const city = CITY[zone]?.[locale] ?? zoneLabel(zone, locale);
  const symbol = at ? zoneAbbreviation(zone, at) : zoneSymbol(zone);
  return city === symbol || city.endsWith(` · ${symbol}`) ? city : `${city}(${symbol})`;
}

export const SCHEDULE_ZONES = ZONES.map(({ zone }) => ({
  iana: zone,
  label: scheduleZoneTitle(zone),
}));
