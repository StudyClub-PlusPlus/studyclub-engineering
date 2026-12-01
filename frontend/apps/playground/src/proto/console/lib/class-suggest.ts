import {
  NIGHT_END_HOUR,
  WORKDAY_EVENING_WINDOW,
  isAvailableAt,
  localWeekdayHour,
  weekSlotInstant,
  type AvailabilityRule,
} from '@studyclub/utils';

/**
 * 반 편성안 — 기본반에 남은 크루를 참여 가능 요일로 반에 나눈다 (ST-046 · 규칙만).
 *
 * 크루의 가능 시간은 **직장인 가정**이다: 고른 평일은 크루 현지 17 ~ 24시, 고른 주말은 현지 7 ~ 24시(새벽 0 ~ 7시는 늘 뺀다).
 * 칸판(`availabilityOverlap`)과 같은 판정(`isAvailableAt`)을 쓰므로 칸판 숫자와 편성안이 어긋나지 않는다.
 *
 * 프로토 구현이다. R2 에 `@studyclub/utils` 의 `suggestGroups` 로 옮긴다.
 */

/** 한 반 권장 최소 인원 */
export const MIN_CLASS_SIZE = 5;
/** 가능 판정에 쓰는 모임 길이 — 캡틴 기준 회당 최대 2시간 */
export const MEETING_MINUTES = 120;
/** 기본 시각 — 평일 20시, 주말 10시 (반 시간대 기준). 새 반 시각은 편성이 후보 중에서 고르고, 이 값은 요일을 바꿀 때 쓴다 */
export const DEFAULT_TIME = { weekday: '20:00', weekend: '10:00' } as const;
/** 평일 반 시작 시각 후보 — 기본값 20시에 가까운 순. 되는 크루 수가 같으면 앞의 시각이 남는다 */
const WEEKDAY_HOURS = [20, 21, 19, 22, 18, 17];
/** 칸판과 같은 판정 규칙 */
export const SUGGEST_RULE: AvailabilityRule = { window: WORKDAY_EVENING_WINDOW, excludeNight: true };
/** 모집 지역도 신청자 시간대도 없을 때 반 시간대 */
export const FALLBACK_ZONE = 'Asia/Seoul';

export type SuggestCrew = { id: string; name: string; days: readonly string[]; timeZone: string | null };

/** 편성안의 반. 요일은 0 = 월 … 6 = 일 (반 시간대 기준), 시각은 HH:mm. */
export type DraftClass = {
  key: string;
  /** 기존 반이면 그 반 id */
  existingId?: string;
  /** 기본반이면 true — 이 반에 든 크루는 옮기지 않고 남는다 */
  isDefault?: boolean;
  title: string;
  days: number[];
  time: string;
  zone: string;
  /** 기존 반에 이미 있는 크루 수 — 편성 대상이 아니다 */
  baseCount: number;
};

/** 시각이 정해진 기존 반. 기본반도 시각이 정해져 있으면 여기 든다(`isDefault`). */
export type ExistingClass = {
  id: string;
  title: string;
  isDefault?: boolean;
  days: number[];
  time: string;
  zone: string;
  /** 편성 대상이 아닌 크루 수. 기본반은 그 크루가 모두 편성 대상이라 0 */
  memberCount: number;
};

export type UnassignedReason = 'noDays' | 'noClass';

export type SuggestResult = {
  classes: DraftClass[];
  /** 크루 id → 반 key. 없으면 배정 못 함 */
  placement: Record<string, string>;
  unassigned: { id: string; reason: UnassignedReason }[];
  /** 권장 반 개수 — 시각이 정해진 기존 반을 포함한 전체 */
  recommended: number;
  /** 반 개수를 정할 때 센 크루 수 — 편성 대상 + 기존 반의 다른 크루 */
  population: number;
  /** 5명이 안 돼 없앤 새 반 수 (자동일 때) */
  merged: number;
  /** 크루가 되는 시각이 모자라 덜 만든 새 반 수 */
  short: number;
  /** 갈 반이 없는 크루를 위해 권장 개수를 넘겨 더 만든 새 반 수 (자동일 때) */
  extra: number;
};

/** 권장 반 개수 = ⌊크루 수 ÷ 5⌋, 최소 1 */
export function recommendedCount(crewCount: number): number {
  return Math.max(1, Math.floor(crewCount / MIN_CLASS_SIZE));
}

/**
 * 반 시간대 후보 — 모집 지역을 골랐으면 그 지역들.
 * 아니면 편성 대상 크루가 5명 이상인 시간대(인원 많은 순), 그런 시간대가 없으면 가장 많은 시간대 하나.
 * 프로필 시간대가 없는 크루는 KST 로 센다.
 */
export function classZones(
  recruitment: { mode: string; zones: readonly string[] },
  crewZones: readonly (string | null)[],
): string[] {
  if (recruitment.mode === 'selected' && recruitment.zones.length > 0) return [...recruitment.zones];
  const counts = new Map<string, number>();
  for (const z of crewZones) counts.set(z ?? FALLBACK_ZONE, (counts.get(z ?? FALLBACK_ZONE) ?? 0) + 1);
  const ranked = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const big = ranked.filter(([, n]) => n >= MIN_CLASS_SIZE).map(([z]) => z);
  if (big.length > 0) return big;
  return ranked.length > 0 ? [ranked[0]![0]] : [FALLBACK_ZONE];
}

function minutesOf(time: string): { hour: number; minute: number } {
  const [h = '0', m = '0'] = time.split(':');
  return { hour: Number(h), minute: Number(m) };
}

/** 반 시각마다 모임 시작 순간 */
function startsOf(cls: Pick<DraftClass, 'days' | 'time' | 'zone'>, now: Date): number[] {
  if (!cls.time) return [];
  const { hour, minute } = minutesOf(cls.time);
  return cls.days.map((day) => weekSlotInstant(cls.zone, day, hour, minute, now));
}

/** 모임 한 번(시작 ~ 2시간) 내내 크루가 되는가 */
function fitsAt(crew: SuggestCrew, start: number): boolean {
  return [0, 60, MEETING_MINUTES - 1].every((m) => isAvailableAt(crew, start + m * 60_000, SUGGEST_RULE));
}

/** 그 반의 모든 모임 시간(시작 ~ 2시간) 내내 크루가 되는가 */
export function fitsClass(crew: SuggestCrew, cls: Pick<DraftClass, 'days' | 'time' | 'zone'>, now: Date): boolean {
  const starts = startsOf(cls, now);
  return starts.length > 0 && starts.every((start) => fitsAt(crew, start));
}

const dayIndex = (key: string) => ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].indexOf(key);

/**
 * 반 시각이 크루에게 어떤가 — 화면 표시.
 * - `fits`: 가능 시간 안
 * - `otherDay`: 반 첫 모임이 크루 현지로 신청서에 고르지 않은 요일
 * - `outsideHours`: 고른 요일이지만 가능 시간(평일 17 ~ 24시 · 주말 7 ~ 24시) 밖
 */
export function fitStatus(
  crew: SuggestCrew,
  cls: Pick<DraftClass, 'days' | 'time' | 'zone'>,
  now: Date,
): 'fits' | 'otherDay' | 'outsideHours' {
  if (fitsClass(crew, cls, now)) return 'fits';
  const local = localSlot(crew, cls, now);
  if (!local) return 'otherDay';
  const picked = crew.days.map(dayIndex);
  return picked.includes(local.weekday) ? 'outsideHours' : 'otherDay';
}

/** 반 첫 모임 시각을 크루 현지로 — 「현지 금 17:00」 */
export function localSlot(crew: SuggestCrew, cls: Pick<DraftClass, 'days' | 'time' | 'zone'>, now: Date) {
  const zone = crew.timeZone ?? FALLBACK_ZONE;
  const [start] = startsOf(cls, now);
  if (start === undefined) return null;
  return { zone, ...localWeekdayHour(zone, start) };
}

/**
 * 희망 요일이 아니어도 크루가 들어갈 수 있는 모임인가.
 * 크루 현지 7 ~ 24시 안이고 자정을 넘기지 않아야 한다. `evening` 은 그 요일의 가능 시간대(평일 17시 ~ · 주말 7시 ~)에 드는가.
 */
function reachable(crew: SuggestCrew, start: number): { weekday: number; evening: boolean } | null {
  const zone = crew.timeZone ?? FALLBACK_ZONE;
  const s = localWeekdayHour(zone, start);
  const e = localWeekdayHour(zone, start + (MEETING_MINUTES - 1) * 60_000);
  if (s.hour < NIGHT_END_HOUR || e.weekday !== s.weekday) return null;
  const from = s.weekday >= 5 ? WORKDAY_EVENING_WINDOW.weekend.from : WORKDAY_EVENING_WINDOW.weekday.from;
  return { weekday: s.weekday, evening: s.hour >= Math.max(from, NIGHT_END_HOUR) };
}

/** 앞 자리부터 비교해 a 가 더 큰가 */
function greater(a: readonly number[], b: readonly number[]): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! > b[i]!;
  return false;
}

/** 요일 차이 (원형, 0 ~ 3) */
function dayGap(a: number, b: number): number {
  const d = Math.abs(a - b) % 7;
  return Math.min(d, 7 - d);
}

/** 임시 이름 — A반 · B반 …, 이미 있는 이름(대소문자 무시)은 건너뛴다 */
function titleMaker(taken: readonly string[]) {
  const used = new Set(taken.map((t) => t.trim().toLowerCase()));
  let i = 0;
  return () => {
    for (;;) {
      const title = `${String.fromCharCode(65 + (i % 26))}${i >= 26 ? Math.floor(i / 26) + 1 : ''}반`;
      i++;
      if (!used.has(title.toLowerCase())) {
        used.add(title.toLowerCase());
        return title;
      }
    }
  };
}

/**
 * 편성안을 만든다.
 *
 * 1. 반 시각 후보 — 반 시간대마다 평일(월~금) 17 ~ 22시, 주말(토 · 일) 10시
 * 2. 반 개수 = 시각이 정해진 기존 반(기본반 포함)을 포함한 전체. 모자란 만큼 새 반을 고른다 —
 *    아직 어느 반에도 안 되는 크루가 가장 많이 되는 후보부터
 * 3. 될 수 있는 반이 적은 크루부터, 될 수 있는 반 중 인원이 가장 적은 반에 넣는다
 * 4. 될 반이 없는 크루는 가까운 반에 넣는다
 * 5. 반 개수가 자동이면 5명 미만인 새 반을 없애고 그 크루를 다시 넣는다 — 크루마다 갈 반이 있을 때만
 * 6. 반끼리 인원 차이가 2명 이상이면 두 반 모두 되는 크루를 큰 반에서 작은 반으로 옮긴다
 */
export function suggestClasses(input: {
  crew: readonly SuggestCrew[];
  zones: readonly string[];
  existing: readonly ExistingClass[];
  takenTitles: readonly string[];
  count: number | 'auto';
  now?: Date;
}): SuggestResult {
  const now = input.now ?? new Date();
  const auto = input.count === 'auto';
  const population = input.crew.length + input.existing.reduce((n, e) => n + e.memberCount, 0);
  const recommended = recommendedCount(population);
  const want = auto ? recommended : Math.max(1, input.count as number);
  const withDays = input.crew.filter((c) => c.days.some((d) => dayIndex(d) >= 0));
  const unassigned: SuggestResult['unassigned'] = input.crew
    .filter((c) => !withDays.includes(c))
    .map((c) => ({ id: c.id, reason: 'noDays' }));

  const zones = input.zones.length > 0 ? input.zones : [FALLBACK_ZONE];
  const candidates = zones.flatMap((zone) =>
    [0, 1, 2, 3, 4, 5, 6].flatMap((day) =>
      day >= 5
        ? [{ days: [day], time: DEFAULT_TIME.weekend, zone }]
        : WEEKDAY_HOURS.map((h) => ({ days: [day], time: `${String(h).padStart(2, '0')}:00`, zone })),
    ),
  );
  const existing: DraftClass[] = input.existing.map((e) => ({
    key: `existing-${e.id}`,
    existingId: e.id,
    isDefault: e.isDefault,
    title: e.title,
    days: e.days,
    time: e.time,
    zone: e.zone,
    baseCount: e.memberCount,
  }));

  // 2. 새 반 후보 고르기
  const newWant = Math.max(0, want - existing.length);
  const fitsCand = candidates.map((cand) => new Set(withDays.filter((c) => fitsClass(c, cand, now)).map((c) => c.id)));
  const covered = new Set(withDays.filter((c) => existing.some((e) => fitsClass(c, e, now))).map((c) => c.id));
  // 같은 인원이면 되는 크루의 현지 시작 시각이 기본 시각(평일 20시 · 주말 10시)에 가까운 후보 — 반 시간대가 아니라 크루 기준으로 잰다
  const localDist = candidates.map((cand, idx) => {
    const [start] = startsOf(cand, now);
    const ids = [...fitsCand[idx]!];
    if (start === undefined || ids.length === 0) return 0;
    const total = ids.reduce((sum, id) => {
      const c = withDays.find((w) => w.id === id)!;
      const local = localWeekdayHour(c.timeZone ?? FALLBACK_ZONE, start);
      return sum + Math.abs(local.hour - (local.weekday >= 5 ? 10 : 20));
    }, 0);
    return Math.round((total / ids.length) * 100);
  });
  const chosen: number[] = [];
  for (let n = 0; n < newWant; n++) {
    let best = -1;
    let bestKey: number[] = [];
    candidates.forEach((cand, idx) => {
      const fresh = [...fitsCand[idx]!].filter((id) => !covered.has(id)).length;
      const newDay =
        chosen.every((j) => candidates[j]!.days[0] !== cand.days[0]) &&
        existing.every((e) => e.zone !== cand.zone || !e.days.includes(cand.days[0]!))
          ? 1
          : 0;
      // 새로 되는 인원 → (새로 되는 사람이 있을 때만) 다른 요일 → 되는 인원 → 크루 현지 시각이 기본 시각에 가까운 후보.
      // 같은 값이면 먼저 나온 후보(반 시간대 순 · 이른 요일 순 · 20시에 가까운 시각 순)가 남는다
      const key = [fresh, fresh > 0 ? newDay : 0, fitsCand[idx]!.size, -localDist[idx]!];
      if (best < 0 || greater(key, bestKey)) {
        best = idx;
        bestKey = key;
      }
    });
    if (best < 0 || bestKey[2] === 0) break;
    chosen.push(best);
    for (const id of fitsCand[best]!) covered.add(id);
  }
  let short = newWant - chosen.length;
  const fresh: DraftClass[] = chosen.map((idx, i) => ({
    key: `new-${i}`,
    title: '',
    ...candidates[idx]!,
    baseCount: 0,
  }));
  // 아무도 되는 후보가 없어도 크루가 있으면 반 하나는 둔다 — 가까운 반에 넣을 곳
  if (fresh.length === 0 && existing.length === 0 && withDays.length > 0) {
    fresh.push({ key: 'new-0', title: '', ...candidates[0]!, baseCount: 0 });
    short = Math.max(0, short - 1);
  }

  let live: DraftClass[] = [...existing, ...fresh];
  const placement: Record<string, string> = {};
  const size = (key: string) =>
    (live.find((c) => c.key === key)?.baseCount ?? 0) + Object.values(placement).filter((k) => k === key).length;
  const smallest = (keys: string[]) => keys.reduce((a, b) => (size(b) < size(a) ? b : a));
  const fitting = (c: SuggestCrew, among = live) => among.filter((cls) => fitsClass(c, cls, now)).map((cls) => cls.key);
  /**
   * 가까운 반 — 반 시각이 크루 현지 7 ~ 24시 안이고 자정을 넘기지 않는 반 중, 고른 요일과 요일 차이가 작은 반 → 인원이 적은 반.
   * `evening` 이면 그 요일의 가능 시간대(평일 17시 이후 · 주말)에 드는 반만 본다.
   */
  const nearest = (c: SuggestCrew, among = live, evening = false): string | null => {
    const picked = c.days.map(dayIndex).filter((d) => d >= 0);
    let target: { key: string; rank: number[] } | null = null;
    for (const cls of among) {
      for (const start of startsOf(cls, now)) {
        const local = reachable(c, start);
        if (!local || (evening && !local.evening)) continue;
        const gap = Math.min(...picked.map((d) => dayGap(d, local.weekday)));
        const rank = [local.evening ? 1 : 0, -gap, -size(cls.key)];
        if (!target || greater(rank, target.rank)) target = { key: cls.key, rank };
      }
    }
    return target?.key ?? null;
  };
  /** 될 수 있는 반 중 가장 작은 반, 없으면 저녁 · 주말 시간대의 가까운 반 */
  const place = (c: SuggestCrew, among = live): string | null => {
    const options = fitting(c, among);
    return options.length > 0 ? smallest(options) : nearest(c, among, true);
  };

  // 3. 크루 넣기
  const deferred: SuggestCrew[] = [];
  const order = [...withDays].sort(
    (a, b) => fitting(a).length - fitting(b).length || a.name.localeCompare(b.name, 'ko'),
  );
  for (const c of order) {
    const options = fitting(c);
    if (options.length === 0) deferred.push(c);
    else placement[c.id] = smallest(options);
  }

  // 4. 될 반이 없는 크루는 가까운 반에 — 먼저 그 크루의 저녁 · 주말 시간대에 드는 반만
  for (const c of deferred) {
    const key = nearest(c, live, true);
    if (key) placement[c.id] = key;
  }

  // 4-1. 자동일 때 갈 반이 없는 크루가 남으면, 그 크루에게 맞는 후보로 반을 더 만든다 — 권장 개수를 넘어도 5명 미만 경고만 띄운다
  let extra = 0;
  if (auto) {
    for (;;) {
      const stranded = withDays.filter((c) => !placement[c.id]);
      if (stranded.length === 0) break;
      let best = -1;
      let bestKey: number[] = [];
      candidates.forEach((_, idx) => {
        const key = [stranded.filter((c) => fitsCand[idx]!.has(c.id)).length, -localDist[idx]!];
        if (key[0]! > 0 && (best < 0 || greater(key, bestKey))) {
          best = idx;
          bestKey = key;
        }
      });
      if (best < 0) break;
      const cls: DraftClass = { key: `new-x${extra}`, title: '', ...candidates[best]!, baseCount: 0 };
      live.push(cls);
      extra++;
      for (const c of stranded) if (fitsCand[best]!.has(c.id)) placement[c.id] = cls.key;
    }
  }

  // 4-2. 그래도 남은 크루는 낮 시간까지 포함해 가까운 반에
  for (const c of withDays) {
    if (placement[c.id]) continue;
    const key = nearest(c);
    if (key) placement[c.id] = key;
  }

  // 5. 5명 미만 새 반 합치기 (자동일 때만) — 그 반 크루가 모두 다른 반(저녁 · 주말 시간대)에 갈 수 있을 때만 없앤다
  let merged = 0;
  if (auto) {
    for (;;) {
      if (live.length <= 1) break;
      const smalls = live
        .filter((cls) => !cls.existingId && size(cls.key) < MIN_CLASS_SIZE)
        .sort((a, b) => size(a.key) - size(b.key));
      const removable = smalls.find((small) => {
        const rest = live.filter((cls) => cls.key !== small.key);
        return withDays.filter((c) => placement[c.id] === small.key).every((c) => place(c, rest) !== null);
      });
      if (!removable) break;
      const members = withDays.filter((c) => placement[c.id] === removable.key);
      live = live.filter((cls) => cls.key !== removable.key);
      merged++;
      for (const c of members) {
        delete placement[c.id];
        const key = place(c) ?? nearest(c);
        if (key) placement[c.id] = key;
      }
    }
  }

  // 6. 인원 고르기
  for (let guard = 0; guard < 200; guard++) {
    const bySize = [...live].sort((a, b) => size(b.key) - size(a.key));
    const big = bySize[0];
    const small = bySize[bySize.length - 1];
    if (!big || !small || size(big.key) - size(small.key) < 2) break;
    const mover = withDays
      .filter((c) => placement[c.id] === big.key && fitsClass(c, big, now) && fitsClass(c, small, now))
      .sort((a, b) => a.name.localeCompare(b.name, 'ko'))[0];
    if (!mover) break;
    placement[mover.id] = small.key;
  }

  for (const c of withDays) if (!placement[c.id]) unassigned.push({ id: c.id, reason: 'noClass' });

  // 남은 새 반에 임시 이름 — A반부터 차례로
  const nextTitle = titleMaker(input.takenTitles);
  live = live.map((cls) => (cls.existingId ? cls : { ...cls, title: nextTitle() }));

  return { classes: live, placement, unassigned, recommended, population, merged, short, extra };
}

/** 일정 표의 요일(0 = 일 … 6 = 토) ↔ 편성안 요일(0 = 월 … 6 = 일) */
export const toMonFirst = (sunFirst: number) => (sunFirst + 6) % 7;
export const toSunFirst = (monFirst: number) => (monFirst + 1) % 7;
