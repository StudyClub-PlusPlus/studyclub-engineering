import { formattingZone } from './time-zone-rules';
/**
 * 참여 가능 요일 겹쳐 보기 — 신청자가 고른 요일을 기준 시간대의 「요일 × 시각」 칸으로 옮겨 센다.
 *
 * 신청 폼은 요일만 받는다(`FORM_ANSWER.availableDays`). 고른 요일의 어느 시각에 참여할 수 있는지는 **가능 시간 규칙**
 * (`AvailabilityWindow`)이 정한다. 넘기지 않으면 **신청자 현지의 하루 전체**로 본다 — 그래서 PT 의 「월요일」은
 * KST 로 월 16시 ~ 화 16시에 걸친다. 칸마다 그 순간 신청자 현지 요일 · 시각을 다시 계산해 세므로,
 * 서머타임은 기준 주(이번 주)의 실제 날짜로 반영된다.
 */

export const WEEKDAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type WeekdayKey = (typeof WEEKDAY_KEYS)[number];

export const WEEKDAY_LABELS_KO: Record<WeekdayKey, string> = {
  mon: '월',
  tue: '화',
  wed: '수',
  thu: '목',
  fri: '금',
  sat: '토',
  sun: '일',
};

/** 「현지 밤 빼기」 — 현지 0시 이상 이 시각 미만은 셈에서 뺀다. */
export const NIGHT_END_HOUR = 7;

/** 프로필 시간대가 없거나 읽을 수 없는 사람은 한국 시간으로 본다. */
export const DEFAULT_AVAILABILITY_ZONE = 'Asia/Seoul';

/** 현지 시각 `from` 시 이상 `to` 시 미만 (0 ~ 24). */
export type HourRange = { from: number; to: number };

/** 가능 시간 규칙 — 고른 요일 중 평일(월~금) · 주말(토 · 일)에 각각 몇 시부터 몇 시까지 참여할 수 있는가. 모두 크루 현지 시각. */
export type AvailabilityWindow = { weekday: HourRange; weekend: HourRange };

/** 고른 요일 하루 전체. 규칙을 넘기지 않으면 이 값이다. */
export const ALL_DAY_WINDOW: AvailabilityWindow = { weekday: { from: 0, to: 24 }, weekend: { from: 0, to: 24 } };

/** 직장인 가정 — 고른 평일은 17 ~ 24시, 고른 주말은 하루 전체 (share 2026-12-02). */
export const WORKDAY_EVENING_WINDOW: AvailabilityWindow = { weekday: { from: 17, to: 24 }, weekend: { from: 0, to: 24 } };

/** {@link WORKDAY_EVENING_WINDOW} 를 화면에 적는 문장 — 참여 가능 시간 표 · 반 편성안의 「?」 도움말이 이 문장으로 시작한다 */
export const AVAILABILITY_ASSUMPTION =
  '신청서는 요일만 받습니다. 크루를 직장인으로 가정해, 고른 평일은 현지 17~24시, 고른 주말은 종일 참여할 수 있다고 봅니다.';

export type AvailabilityRule = {
  /** 가능 시간 규칙. 없으면 {@link ALL_DAY_WINDOW} */
  window?: AvailabilityWindow;
  /** 현지 0시 이상 {@link NIGHT_END_HOUR} 미만은 뺀다 */
  excludeNight: boolean;
};

/** 현지 요일(0 = 월 … 6 = 일) · 시각에 그 사람이 참여할 수 있는가 — 참여 가능 시간 표와 반 편성이 같이 쓰는 판정. */
function availableLocal(days: readonly string[], weekday: number, hour: number, rule: AvailabilityRule): boolean {
  if (rule.excludeNight && hour < NIGHT_END_HOUR) return false;
  if (!days.includes(WEEKDAY_KEYS[weekday]!)) return false;
  const range = (rule.window ?? ALL_DAY_WINDOW)[weekday >= 5 ? 'weekend' : 'weekday'];
  return hour >= range.from && hour < range.to;
}

export type AvailabilityPerson<Id = string | number> = {
  id: Id;
  days: readonly string[];
  /** IANA 시간대. 없거나 읽을 수 없으면 {@link DEFAULT_AVAILABILITY_ZONE}(KST)로 본다. */
  timeZone: string | null;
};

export type OverlapCell<Id = string | number> = {
  /** 0 = 월 … 6 = 일 (기준 시간대) */
  day: number;
  /** 0 ~ 23 (기준 시간대) */
  hour: number;
  ids: Id[];
  /** 시간대(IANA) → 인원 */
  byZone: Record<string, number>;
};

export type AvailabilityOverlap<Id = string | number> = {
  /** `cells[day][hour]` */
  cells: OverlapCell<Id>[][];
  /** 한 칸의 최대 인원 — 진하기의 기준 */
  max: number;
  /** 셈에 든 사람 수 — 요일을 하나 이상 고른 사람 */
  counted: number;
  /** 기준 주의 월요일 (기준 시간대, yyyy-mm-dd) */
  weekStart: string;
};

/** 『월 · 수』 — 요일 키 순서대로. 모르는 키는 버린다. 없으면 빈 문자열. */
export function availableDaysText(days: readonly string[] | null | undefined): string {
  if (!days) return '';
  return WEEKDAY_KEYS.filter((k) => days.includes(k))
    .map((k) => WEEKDAY_LABELS_KO[k])
    .join(' · ');
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterOf(zone: string): Intl.DateTimeFormat {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
      hourCycle: 'h23',
    });
    formatters.set(zone, f);
  }
  return f;
}

const WEEKDAY_INDEX: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};

type ZonedParts = {
  y: number;
  m: number;
  d: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number;
};

/**
 * (시간대, 순간) → 현지 시각 — 같은 입력이면 늘 같은 값이라 담아 둔다. 편성안은 같은 모임 순간을 크루마다 · 반 개수마다 다시 묻는데,
 * `formatToParts` 가 계산 시간 대부분을 차지한다. 크기가 넘치면 비우고 다시 담는다
 */
const partsCache = new Map<string, ZonedParts>();
const PARTS_CACHE_LIMIT = 50_000;

function partsOf(zone: string, at: number): ZonedParts {
  const key = `${zone}|${at}`;
  const hit = partsCache.get(key);
  if (hit) return hit;
  if (partsCache.size >= PARTS_CACHE_LIMIT) partsCache.clear();
  const parts = computeParts(zone, at);
  partsCache.set(key, parts);
  return parts;
}

function computeParts(zone: string, at: number): ZonedParts {
  const get: Record<string, string> = {};
  for (const p of formatterOf(formattingZone(zone, new Date(at))).formatToParts(new Date(at))) get[p.type] = p.value;
  return {
    y: Number(get.year),
    m: Number(get.month),
    d: Number(get.day),
    hour: Number(get.hour) % 24,
    minute: Number(get.minute),
    second: Number(get.second),
    weekday: WEEKDAY_INDEX[get.weekday ?? ''] ?? 0,
  };
}

function offsetMs(zone: string, at: number): number {
  const p = partsOf(zone, at);
  return Date.UTC(p.y, p.m - 1, p.d, p.hour, p.minute, p.second) - Math.floor(at / 1000) * 1000;
}

/** 그 시간대의 벽시계 시각 → UTC 밀리초. 서머타임 경계에서 한 번 더 맞춘다. */
function zonedToUtc(zone: string, y: number, m: number, d: number, hour: number): number {
  const guess = Date.UTC(y, m - 1, d, hour);
  return guess - offsetMs(zone, guess - offsetMs(zone, guess));
}

// 틀린 시간대 문자열 — 부를 때마다 생성자가 예외를 던지면 편성 계산이 수십 배 느려진다
const invalidZones = new Set<string>();

export function isValidTimeZone(zone: string | null | undefined): zone is string {
  if (!zone || invalidZones.has(zone)) return false;
  try {
    formatterOf(zone);
    return true;
  } catch {
    invalidZones.add(zone);
    return false;
  }
}

function ymd(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** 기준 시간대 기준 이번 주의 월요일 (UTC 자정으로 둔 날짜). */
function mondayOf(baseZone: string, now: number): Date {
  const today = partsOf(baseZone, now);
  return new Date(Date.UTC(today.y, today.m - 1, today.d - today.weekday));
}

/** 그 시간대 기준 이번 주 `day`(0 = 월 … 6 = 일) `hour`:`minute` 의 순간(UTC 밀리초). 서머타임은 그 날짜로 맞춘다. */
export function weekSlotInstant(zone: string, day: number, hour: number, minute = 0, now: Date = new Date()): number {
  const date = new Date(mondayOf(zone, now.getTime()).getTime() + day * 86_400_000);
  return zonedToUtc(zone, date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), hour) + minute * 60_000;
}

/** 그 순간 그 시간대의 요일(0 = 월 … 6 = 일) · 시각 · 분. */
export function localWeekdayHour(zone: string, at: number): { weekday: number; hour: number; minute: number } {
  const p = partsOf(zone, at);
  return { weekday: p.weekday, hour: p.hour, minute: p.minute };
}

/** 그 순간 이 사람이 참여할 수 있는가 — {@link availabilityOverlap} 칸과 같은 판정. 시간대가 없거나 틀리면 KST. */
export function isAvailableAt(
  person: Pick<AvailabilityPerson, 'days' | 'timeZone'>,
  at: number,
  rule: AvailabilityRule,
): boolean {
  const zone = isValidTimeZone(person.timeZone) ? person.timeZone : DEFAULT_AVAILABILITY_ZONE;
  const lp = partsOf(zone, at);
  return availableLocal(person.days, lp.weekday, lp.hour, rule);
}

export function availabilityOverlap<Id extends string | number>(
  people: readonly AvailabilityPerson<Id>[],
  options: AvailabilityRule & { baseZone: string; now?: Date },
): AvailabilityOverlap<Id> {
  const { baseZone } = options;
  const now = (options.now ?? new Date()).getTime();
  const monday = mondayOf(baseZone, now);

  const withDays = people.filter((p) => p.days.some((k) => (WEEKDAY_KEYS as readonly string[]).includes(k)));
  const zoned = withDays.map((p) => ({
    ...p,
    timeZone: isValidTimeZone(p.timeZone) ? p.timeZone : DEFAULT_AVAILABILITY_ZONE,
  }));
  const zones = [...new Set(zoned.map((p) => p.timeZone))];

  const cells: OverlapCell<Id>[][] = [];
  let max = 0;
  for (let day = 0; day < 7; day++) {
    const date = new Date(monday.getTime() + day * 86_400_000);
    const row: OverlapCell<Id>[] = [];
    for (let hour = 0; hour < 24; hour++) {
      const at = zonedToUtc(baseZone, date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), hour);
      const local = new Map(zones.map((z) => [z, partsOf(z, at)]));
      const ids: Id[] = [];
      const byZone: Record<string, number> = {};
      for (const p of zoned) {
        const lp = local.get(p.timeZone)!;
        if (!availableLocal(p.days, lp.weekday, lp.hour, options)) continue;
        ids.push(p.id);
        byZone[p.timeZone] = (byZone[p.timeZone] ?? 0) + 1;
      }
      if (ids.length > max) max = ids.length;
      row.push({ day, hour, ids, byZone });
    }
    cells.push(row);
  }

  return {
    cells,
    max,
    counted: zoned.length,
    weekStart: ymd(monday.getUTCFullYear(), monday.getUTCMonth() + 1, monday.getUTCDate()),
  };
}

export type BestSlot<Id = string | number> = {
  /** 0 = 월 … 6 = 일 (기준 시간대) */
  day: number;
  /** 같은 인원이 이어지는 첫 시각 */
  startHour: number;
  /** 같은 인원이 이어지는 마지막 시각 (포함) */
  endHour: number;
  /** 이 시각 내내 되는 사람 */
  ids: Id[];
};

/**
 * 시각 칸의 사람이 읽는 표기. 칸 하나는 그 시각(`21`), 이어진 칸은 마지막 칸이 끝나는 시각까지(`7~9` = 7시 · 8시 칸)
 * — 가능 시간 규칙 설명의 「17~24시」와 같은 표기다.
 */
export function hourRangeText(startHour: number, endHour = startHour): string {
  return endHour === startHour ? String(startHour) : `${startHour}~${endHour + 1}`;
}

/**
 * 「가장 많이 되는 시간」 — 요일마다 인원이 가장 많은 시각이 이어지는 가장 긴 구간을 하나 뽑고,
 * 인원이 많은 순(같으면 구간이 긴 순 · 이른 요일 순)으로 `limit` 개를 준다. 인원이 0 인 요일은 뺀다.
 * `hours` 에 든 시각만 본다(참여 가능 시간 표에 보이는 줄).
 */
export function bestSlots<Id extends string | number>(
  overlap: AvailabilityOverlap<Id>,
  options: { hours: readonly number[]; limit: number },
): BestSlot<Id>[] {
  const hours = [...options.hours].sort((a, b) => a - b);
  const slots: BestSlot<Id>[] = [];
  overlap.cells.forEach((row, day) => {
    const top = Math.max(0, ...hours.map((h) => row[h]!.ids.length));
    if (top === 0) return;
    // 인원이 top 인 시각이 이어지는 구간 중 가장 긴 것 (같으면 이른 것)
    let run: { start: number; end: number } | null = null;
    let cur: { start: number; end: number } | null = null;
    for (const h of hours) {
      if (row[h]!.ids.length !== top) {
        cur = null;
        continue;
      }
      cur = cur && cur.end === h - 1 ? { start: cur.start, end: h } : { start: h, end: h };
      if (!run || cur.end - cur.start > run.end - run.start) run = cur;
    }
    if (!run) return;
    // 구간 내내 되는 사람 — 첫 칸의 사람 중 끝까지 남는 사람
    let ids = row[run.start]!.ids;
    for (let h = run.start + 1; h <= run.end; h++) {
      const here = new Set(row[h]!.ids);
      ids = ids.filter((id) => here.has(id));
    }
    slots.push({ day, startHour: run.start, endHour: run.end, ids });
  });
  return slots
    .sort((a, b) => b.ids.length - a.ids.length || b.endHour - b.startHour - (a.endHour - a.startHour) || a.day - b.day)
    .slice(0, options.limit);
}
