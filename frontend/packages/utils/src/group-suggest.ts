import {
  DEFAULT_AVAILABILITY_ZONE,
  NIGHT_END_HOUR,
  WEEKDAY_KEYS,
  WORKDAY_EVENING_WINDOW,
  isAvailableAt,
  isValidTimeZone,
  localWeekdayHour,
  weekSlotInstant,
  type AvailabilityRule,
} from './availability';

/**
 * 반 편성안 — 기본반에 남은 크루를 참여 가능 요일로 반에 나눈다 (captain-suggest-classes PRD §2 「2 편성안 창」, 규칙만).
 *
 * 크루의 가능 시간은 **직장인 가정**이다: 고른 평일은 크루 현지 17 ~ 24시, 고른 주말은 현지 7 ~ 24시(새벽 0 ~ 7시는 늘 뺀다).
 * 참여 가능 시간 표(`availabilityOverlap`)와 같은 판정(`isAvailableAt`)을 쓰므로 표의 숫자와 편성안이 어긋나지 않는다.
 * 요일은 0 = 월 … 6 = 일, 시각은 반 시간대의 `HH:mm`.
 */

/** 한 반 권장 최소 인원. 시간대 묶음을 나눌지도 이 수로 정한다 */
export const MIN_GROUP_SIZE = 5;
/** 한 반 네비게이터 최대 인원 — 일괄 배정 API 의 `NAVIGATOR_LIMIT_EXCEEDED` 와 같은 수 */
export const NAVIGATORS_PER_GROUP = 2;
/** 가능 판정에 쓰는 모임 길이 — 캡틴 기준 회당 최대 2시간 */
export const SUGGEST_MEETING_MINUTES = 120;
/** 기본 시각 — 평일 20시, 주말 10시 (반 시간대 기준). 새 반은 편성이 후보 중에서 고르고, 이 값은 요일을 바꿀 때 쓴다 */
export const SUGGEST_DEFAULT_TIME = {
  weekday: '20:00',
  weekend: '10:00',
} as const;
/** 평일 반 시작 시각 후보 — 기본값 20시에 가까운 순. 다른 조건이 같으면 앞의 시각이 남는다 */
const WEEKDAY_HOURS = [20, 21, 19, 22, 18, 17];
/** 참여 가능 시간 표와 같은 판정 규칙 */
export const SUGGEST_RULE: AvailabilityRule = {
  window: WORKDAY_EVENING_WINDOW,
  excludeNight: true,
};

export type SuggestCrew = {
  id: string;
  name: string;
  days: readonly string[];
  timeZone: string | null;
};

/** 반별 스터디 시간 — 요일 · 시각 · 반 시간대 */
export type GroupSlot = { days: number[]; time: string; zone: string };

/** 편성안의 반 */
export type DraftGroup = GroupSlot & {
  key: string;
  /** 기존 반이면 그 반 id */
  existingId?: string;
  /** 기본반이면 true — 이 반에 배정된 크루는 옮기지 않고 남는다 */
  isDefault?: boolean;
  /**
   * 편성안이 반별 스터디 시간을 정한다 — 새 반처럼 고치고, 적용하면 그 반에 저장한다.
   * 시각이 없던 기본반이 편성안의 반을 맡았거나, 시간이 없던 기존 반(`unscheduled`)의 시간을 그 반 크루로 골랐을 때
   */
  setsSchedule?: boolean;
  /**
   * 시간이 없던 기존 반(기본반 아님) — 손으로 나눈 반이라 그 크루는 옮기지 않는다. 그 크루가 어느 후보 시각에도 맞지 않으면
   * 시간 없이 남고(`time` 빈 값, `setsSchedule` 없음) 편성 대상을 받지 않는다
   */
  unscheduled?: boolean;
  title: string;
  /** 기존 반에 이미 있는 크루 수 — 편성 대상이 아니다 */
  baseCount: number;
};

/** 시각이 정해진 기존 반. 기본반도 시각이 정해져 있으면 여기에 포함된다(`isDefault`). */
export type ExistingGroup = GroupSlot & {
  id: string;
  title: string;
  isDefault?: boolean;
  /** 편성 대상이 아닌 크루 수. 기본반은 그 크루가 모두 편성 대상이라 0 */
  memberCount: number;
  /** 편성 대상이 아닌 네비게이터 닉네임 — 화면 표시와 반당 최대 인원 계산에만 쓴다 */
  navigators?: string[];
};

/**
 * 반별 스터디 시간이 없는 기존 반(기본반 아님) — 「반 추가」로 손수 나눈 반. 반은 제목만으로 만들고 시간은 일정 탭에서 따로 정하므로
 * 「나눴지만 시간은 아직」인 반이다. 그 크루는 옮기지 않고, 그 크루의 가능 시간으로 반 시간을 고른다
 */
export type UnscheduledGroup = {
  id: string;
  title: string;
  /** 시각 없이 정해 둔 요일 — 편성 계산에는 쓰지 않는다. 편성안이 시간을 고르면 바뀌므로 적용 확인에 알린다 */
  presetDays?: PresetDays;
  /** 이 반의 참여 중 크루 — 편성 대상이 아니다. 크루가 없는 반은 넣지 않는다 */
  members: readonly SuggestCrew[];
  /** 그중 네비게이터 닉네임 — 화면 표시와 반당 최대 인원 계산에만 쓴다 */
  navigators?: string[];
};

/** 일정 탭에서 시각 없이 정해 둔 요일(0 = 월)과 그 반 시간대 */
export type PresetDays = { days: readonly number[]; zone: string };

/** 편성안이 고른 반별 스터디 시간이 정해 둔 요일을 지우는가 — 요일이나 시간대가 다르면 적용 확인에 알린다 */
export function replacesPresetDays(preset: PresetDays | undefined, slot: GroupSlot): boolean {
  if (!preset || preset.days.length === 0) return false;
  const key = (days: readonly number[]) => [...days].sort((a, b) => a - b).join(',');
  return preset.zone !== slot.zone || key(preset.days) !== key(slot.days);
}

export type UnassignedReason = 'noDays' | 'noGroup';

export type GroupSuggestion = {
  groups: DraftGroup[];
  /** 크루 id → 반 key. 없으면 미배정 */
  placement: Record<string, string>;
  unassigned: { id: string; reason: UnassignedReason }[];
  /** 자동이 처음 잡는 반 개수 — 기존 반(시간이 없던 반 포함)을 포함한 전체. 화면의 추천 안(`recommendedPlan`)과 다르다 */
  recommended: number;
  /** 반 개수를 정할 때 센 크루 수 — 편성 대상 + 기존 반(시간이 없던 반 포함)의 다른 크루 */
  population: number;
};

/** 자동이 처음 잡는 반 개수 = ⌊크루 수 ÷ 5⌋, 최소 1 */
export function recommendedGroupCount(crewCount: number): number {
  return Math.max(1, Math.floor(crewCount / MIN_GROUP_SIZE));
}

/**
 * 반 시간대 후보 — 모집 지역(골랐으면) 다음에 편성 대상 크루의 시간대 전부(인원 많은 순, 같으면 이름순). 둘 다 없으면 KST.
 * 프로필 시간대가 없거나 알 수 없는 값인 크루는 KST 로 센다.
 * 5명 기준은 여기서 보지 않는다 — 반을 고르고 합치는 단계(`suggestGroups` 2 · 5단계)에서만 본다. 여기서 시간대를 버리면
 * 그 시간대 크루는 참여할 수 있는 후보가 처음부터 없어져 현지 새벽 반으로 흩어진다(KST 로 모집했는데 서부 크루 5명이 신청한 경우도).
 * `keptZones` 는 시간이 없던 기존 반 크루의 시간대 — 그 뒤에 같은 순서로 붙인다. 빠지면 그 반은 크루에게 맞는 후보가 없어 시간 없이 남는다.
 */
export function groupZones(
  recruitment: { mode: string; zones: readonly string[] },
  crewZones: readonly (string | null)[],
  keptZones: readonly (string | null)[] = [],
): string[] {
  const chosen = recruitment.mode === 'selected' ? recruitment.zones : [];
  const ranked = (list: readonly (string | null)[]) => {
    const counts = new Map<string, number>();
    for (const z of list) {
      const zone = isValidTimeZone(z) ? z : DEFAULT_AVAILABILITY_ZONE;
      counts.set(zone, (counts.get(zone) ?? 0) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([z]) => z);
  };
  const zones = [...new Set([...chosen, ...ranked(crewZones), ...ranked(keptZones)])];
  return zones.length > 0 ? zones : [DEFAULT_AVAILABILITY_ZONE];
}

const zoneOf = (crew: Pick<SuggestCrew, 'timeZone'>) =>
  isValidTimeZone(crew.timeZone) ? crew.timeZone : DEFAULT_AVAILABILITY_ZONE;

function minutesOf(time: string): { hour: number; minute: number } {
  const [h = '0', m = '0'] = time.split(':');
  return { hour: Number(h), minute: Number(m) };
}

/** 반별 스터디 시간의 요일마다 모임 시작 순간 */
function startsOf(slot: GroupSlot, now: Date): number[] {
  if (!slot.time) return [];
  const { hour, minute } = minutesOf(slot.time);
  return slot.days.map((day) => weekSlotInstant(slot.zone, day, hour, minute, now));
}

/** 모임 한 번(시작 ~ 2시간) 내내 크루가 참여할 수 있는가 */
function fitsAt(crew: SuggestCrew, start: number): boolean {
  return [0, 60, SUGGEST_MEETING_MINUTES - 1].every((m) => isAvailableAt(crew, start + m * 60_000, SUGGEST_RULE));
}

/** 그 반의 모든 모임 시간(시작 ~ 2시간) 내내 크루가 참여할 수 있는가 — 참여 가능한 반 */
export function fitsGroup(crew: SuggestCrew, slot: GroupSlot, now: Date): boolean {
  const starts = startsOf(slot, now);
  return starts.length > 0 && starts.every((start) => fitsAt(crew, start));
}

const dayIndex = (key: string) => (WEEKDAY_KEYS as readonly string[]).indexOf(key);

/**
 * 반별 스터디 시간이 크루에게 어떤가 — 화면 표시.
 * - `fits`: 가능 시간 안
 * - `unreachable`: 모임이 크루 현지 새벽(0 ~ 7시)에 걸리거나 자정을 넘긴다 — 참여 가능한 반이 없어 가까운 반에 배정한 크루
 * - `otherDay`: 반 첫 모임이 크루 현지로 신청서에 고르지 않은 요일
 * - `outsideHours`: 고른 요일이지만 가능 시간(평일 17 ~ 24시 · 주말 7 ~ 24시) 밖
 */
export function groupFitStatus(
  crew: SuggestCrew,
  slot: GroupSlot,
  now: Date,
): 'fits' | 'unreachable' | 'otherDay' | 'outsideHours' {
  if (fitsGroup(crew, slot, now)) return 'fits';
  if (startsOf(slot, now).some((start) => !reachable(crew, start))) return 'unreachable';
  const local = groupLocalSlot(crew, slot, now);
  if (!local) return 'otherDay';
  return crew.days.map(dayIndex).includes(local.weekday) ? 'outsideHours' : 'otherDay';
}

/** 반 첫 모임 시각을 크루 현지로 — 「현지 금 17:00」. `at` 은 그 순간(시간대 약어를 그 날짜로 고른다) */
export function groupLocalSlot(crew: SuggestCrew, slot: GroupSlot, now: Date) {
  const zone = zoneOf(crew);
  const [start] = startsOf(slot, now);
  if (start === undefined) return null;
  return { zone, at: start, ...localWeekdayHour(zone, start) };
}

/**
 * 참여 가능 요일이 아니어도 크루가 참여할 수 있는 모임인가.
 * 크루 현지 7 ~ 24시 안이고 자정을 넘기지 않아야 한다. `evening` 은 그 요일의 가능 시간(평일 17시 ~ · 주말 7시 ~) 안인가.
 */
function reachable(crew: SuggestCrew, start: number): { weekday: number; evening: boolean } | null {
  const zone = zoneOf(crew);
  const s = localWeekdayHour(zone, start);
  const e = localWeekdayHour(zone, start + (SUGGEST_MEETING_MINUTES - 1) * 60_000);
  if (s.hour < NIGHT_END_HOUR || e.weekday !== s.weekday) return null;
  const from = s.weekday >= 5 ? WORKDAY_EVENING_WINDOW.weekend.from : WORKDAY_EVENING_WINDOW.weekday.from;
  return {
    weekday: s.weekday,
    evening: s.hour >= Math.max(from, NIGHT_END_HOUR),
  };
}

/** 시간대 묶음의 폭 — 서쪽부터 UTC 오프셋이 1시간 안인 크루를 한 묶음으로 센다. 겨울의 PT(UTC−8) · PCT(UTC−7)는 한 묶음, ET 는 다른 묶음 */
const ZONE_BAND_MINUTES = 60;

/** 그 순간의 UTC 오프셋(분) */
function offsetMinutes(zone: string, at: number): number {
  const local = localWeekdayHour(zone, at);
  const utc = localWeekdayHour('UTC', at);
  const week = 7 * 24 * 60;
  const diff =
    (local.weekday * 24 * 60 + local.hour * 60 + local.minute - (utc.weekday * 24 * 60 + utc.hour * 60 + utc.minute)) %
    week;
  const wrapped = (diff + week) % week;
  return wrapped > week / 2 ? wrapped - week : wrapped;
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

/** {@link suggestGroups} 입력 */
export type SuggestGroupsInput = {
  crew: readonly SuggestCrew[];
  zones: readonly string[];
  existing: readonly ExistingGroup[];
  takenTitles: readonly string[];
  count: number | 'auto';
  now?: Date;
  /** 시각이 정해지지 않은 기본반 — 있으면 7단계에서 새 반 하나를 맡는다 */
  unscheduledDefault?: { id: string; title: string; presetDays?: PresetDays };
  /** 반별 스터디 시간이 없고 크루가 있는 기존 반 — 1-1단계에서 시간을 고르고, 반 개수에 든다 */
  unscheduledExisting?: readonly UnscheduledGroup[];
};

/** 실행 사이에 나눠 쓰는 판정 캐시 — 반 개수만 다른 실행끼리 넘긴다. 키에 `now` 가 들어 있어 기준 시각이 달라도 틀린 값을 주지 않는다 */
export type SuggestCache = { fits: Map<string, boolean> };
export const newSuggestCache = (): SuggestCache => ({ fits: new Map() });

/**
 * 편성안을 만든다.
 *
 * 1. 반별 스터디 시간 후보 — 반 시간대마다 평일(월~금) 17 ~ 22시, 주말(토 · 일) 10시
 *    1-1. 시간이 없던 기존 반은 그 반 크루가 가장 많이 맞는 후보를 반 시간으로 고른다 — 같으면 시각이 정해진 반에 아직 맞지 않는
 *         편성 대상이 많이 맞는 후보 → 편성 대상이 많이 맞는 후보 → 그 반 크루 현지 시각이 기본 시각에 가까운 후보. 크루 한 명뿐인
 *         반도 다른 크루가 들어올 수 있는 시간을 고른다. 그 크루가 어느 후보에도 맞지 않으면 시간 없이 남는다
 * 2. 반 개수 = 기존 반(시각이 정해진 기본반 · 시간이 없던 반 포함)을 포함한 전체. 모자란 만큼 새 반을 고른다 —
 *    참여 가능한 반이 아직 없는 크루가 가장 많이 참여할 수 있는 후보부터
 * 3. 참여 가능한 반이 적은 크루부터, 참여 가능한 반 중 인원이 가장 적은 반에 배정한다
 * 4. 참여 가능한 반이 없는 크루는 가까운 반에 배정한다 — 시간이 안 맞아도 배정하고, 화면에 「시간 확인 필요」를 단다. 반을 더 만들지 않는다
 * 5. 반 개수가 자동이면 5명 미만인 새 반을 없애고 그 크루를 다시 배정한다 — 기본반에 시각이 없으면 마지막 새 반 하나는 남긴다
 *    5-1. 그 뒤 반이 반 개수보다 적으면 같은 시각 · 같은 묶음의 반을 더 둔다 — 나눈 반마다 5명 이상이고 그 시각에 맞는 크루가 절반 이상일 때만
 * 6. 반끼리 인원 차이가 2명 이상이면 두 반에 모두 참여할 수 있는 크루를 큰 반에서 작은 반으로 옮긴다
 * 7. 기본반에 시각이 없으면 새 반 중 주에서 가장 이른 반(월요일부터 요일 → 시각 → 인원 많은 반)을 기본반이 맡는다
 *
 * 시간대 묶음: 편성안을 만드는 때(`now`)의 UTC 오프셋으로 묶는다. 크루가 많은 오프셋부터 묶음의 중심이 되고(이미 있는 중심과
 * 1시간 넘게 떨어진 것만), 나머지 오프셋은 1시간 안의 가장 가까운 중심에 든다(같은 거리면 크루가 많은 중심).
 * PT · PCT 는 같은 오프셋이라 한 묶음, ET 는 다른 묶음, 미국 중부 CT 는 ET 와 1시간 · PT 와 2시간이라 ET 묶음에 든다.
 * 5명 이상인 묶음이 둘 이상이면 묶음마다 반을 따로 고르고, 한 반에 그런 묶음 둘을 섞지 않는다(6단계 인원 고르기도 같은 묶음의 반끼리만).
 * 5명 미만인 묶음의 크루는 위 규칙 그대로 참여 가능한 반 → 가까운 반에 배정한다. 모집 지역에 없는 시간대의 크루도 오프셋대로 묶음에 든다.
 */
export function suggestGroups(input: SuggestGroupsInput, cache: SuggestCache = newSuggestCache()): GroupSuggestion {
  const now = input.now ?? new Date();
  /** 참여 가능한 반 — 같은 크루 시간대 · 요일과 같은 반 시간이면 같은 답이라 실행 사이에도 나눠 쓴다(`suggestGroupsByCount`) */
  const fits = (c: SuggestCrew, slot: GroupSlot) => {
    const key = `${now.getTime()}|${zoneOf(c)}|${c.days.join(',')}|${slot.days.join(',')}|${slot.time}|${slot.zone}`;
    let hit = cache.fits.get(key);
    if (hit === undefined) {
      hit = fitsGroup(c, slot, now);
      cache.fits.set(key, hit);
    }
    return hit;
  };
  const auto = input.count === 'auto';
  const unscheduled = input.unscheduledExisting ?? [];
  const population =
    input.crew.length +
    input.existing.reduce((n, e) => n + e.memberCount, 0) +
    unscheduled.reduce((n, u) => n + u.members.length, 0);
  const recommended = recommendedGroupCount(population);
  const zones = input.zones.length > 0 ? input.zones : [DEFAULT_AVAILABILITY_ZONE];
  const candidates: GroupSlot[] = zones.flatMap((zone) =>
    [0, 1, 2, 3, 4, 5, 6].flatMap((day) =>
      day >= 5
        ? [{ days: [day], time: SUGGEST_DEFAULT_TIME.weekend, zone }]
        : WEEKDAY_HOURS.map((h) => ({
            days: [day],
            time: `${String(h).padStart(2, '0')}:00`,
            zone,
          })),
    ),
  );
  // 시간이 없던 기존 반 중 그 반 크루가 어느 후보에도 맞지 않아 시간 없이 남을 반 — 편성 대상을 받지 못한다.
  // 자동 개수는 그 반과 그 크루를 빼고 세어 그 반 수만큼 더한다(1명이 든 그런 반이 새 반 하나를 지우지 않게)
  const stuck = unscheduled.filter((u) => !candidates.some((cand) => u.members.some((m) => fits(m, cand))));
  const stuckMembers = stuck.reduce((n, u) => n + u.members.length, 0);
  const want = auto
    ? recommendedGroupCount(population - stuckMembers) + stuck.length
    : Math.max(1, input.count as number);
  const withDays = input.crew.filter((c) => c.days.some((d) => dayIndex(d) >= 0));
  const unassigned: GroupSuggestion['unassigned'] = input.crew
    .filter((c) => !withDays.includes(c))
    .map((c) => ({ id: c.id, reason: 'noDays' }));

  // 시간대 묶음 — 5명 이상인 묶음(큰 묶음)이 둘 이상일 때만 나눈다. 한 묶음뿐이면 bigOf 는 늘 undefined 라 나누기 전과 같다
  const nowMs = now.getTime();
  const crewOffsets = new Map<number, number>();
  for (const c of withDays) {
    const o = offsetMinutes(zoneOf(c), nowMs);
    crewOffsets.set(o, (crewOffsets.get(o) ?? 0) + 1);
  }
  // 묶음의 중심 — 크루가 많은 오프셋부터(같으면 서쪽부터), 이미 선 중심과 1시간 넘게 떨어진 것만. 떨어진 시간대 크루 한 명이 묶음 경계를 옮기지 않는다
  const anchors: number[] = [];
  for (const [o] of [...crewOffsets].sort((a, b) => b[1] - a[1] || a[0] - b[0])) {
    if (anchors.every((a) => Math.abs(o - a) > ZONE_BAND_MINUTES)) anchors.push(o);
  }
  /** 1시간 안의 가장 가까운 중심 — 같은 거리면 먼저 선 중심(크루가 많은 쪽). 없으면 -1 */
  const bandOf = (offset: number) => {
    let best = -1;
    anchors.forEach((a, i) => {
      const d = Math.abs(offset - a);
      if (d <= ZONE_BAND_MINUTES && (best < 0 || d < Math.abs(offset - anchors[best]!))) best = i;
    });
    return best;
  };
  const bands = new Map(withDays.map((c) => [c.id, bandOf(offsetMinutes(zoneOf(c), nowMs))]));
  const bandSizes = new Map<number, number>();
  for (const b of bands.values()) bandSizes.set(b, (bandSizes.get(b) ?? 0) + 1);
  const bigBands = [...bandSizes]
    .filter(([, n]) => n >= MIN_GROUP_SIZE)
    .map(([b]) => b)
    .sort((a, b) => a - b);
  // 반 개수가 큰 묶음 수보다 적으면 묶음마다 반을 줄 수 없다 — 나누지 않고 모두가 맞는 시각을 고른다(PT 5 · ET 5 를 1개로 하면 PT 19시 한 반)
  const split = bigBands.length >= 2 && want - stuck.length >= bigBands.length;
  const bigOf = (c: SuggestCrew): number | undefined => {
    const b = bands.get(c.id);
    return split && b !== undefined && bigBands.includes(b) ? b : undefined;
  };
  /** 그 묶음이 맡은 반에 들 수 있는가 — 작은 묶음의 크루는 어느 반이든, 큰 묶음의 크루는 자기 묶음이나 아직 묶음이 없는 반 */
  const joinable = (c: SuggestCrew, owner: number | undefined) => {
    const big = bigOf(c);
    return big === undefined || owner === undefined || big === owner;
  };

  const existing: DraftGroup[] = input.existing.map((e) => ({
    key: `existing-${e.id}`,
    existingId: e.id,
    isDefault: e.isDefault,
    title: e.title,
    days: e.days,
    time: e.time,
    zone: e.zone,
    baseCount: e.memberCount,
  }));

  /** 참여 가능한 크루의 현지 시작 시각이 기본 시각(평일 20시 · 주말 10시)에서 떨어진 평균 — 반 시간대가 아니라 크루 기준으로 잰다 */
  const localDist = (slot: GroupSlot, members: readonly SuggestCrew[]) => {
    const [start] = startsOf(slot, now);
    if (start === undefined || members.length === 0) return 0;
    const total = members.reduce((sum, c) => {
      const local = localWeekdayHour(zoneOf(c), start);
      return sum + Math.abs(local.hour - (local.weekday >= 5 ? 10 : 20));
    }, 0);
    return Math.round((total / members.length) * 100);
  };
  // 새 반이 맡을 묶음의 후보 — 큰 묶음마다, 그리고 작은 묶음 크루만 (나누지 않으면 묶음 없음 하나)
  const owners: (number | undefined)[] = split ? [...bigBands, undefined] : [undefined];
  const onlyJoinable = (fits: readonly SuggestCrew[], owner: number | undefined) =>
    fits.filter((c) => (owner === undefined && split ? bigOf(c) === undefined : joinable(c, owner)));
  /** 큰 묶음이 반을 맡으려면 그 묶음 크루가 한 명은 참여할 수 있어야 한다 — 작은 묶음 크루만 맞는 반은 묶음 없음으로 남긴다 */
  const ownedBy = (members: readonly SuggestCrew[], owner: number | undefined) =>
    owner === undefined || members.some((c) => bigOf(c) === owner);

  const fitsCand = candidates.map((cand) => withDays.filter((c) => fits(c, cand)));

  // 1-1. 시간이 없던 기존 반의 시간 — 그 반 크루 → 아직 반이 없는 편성 대상 → 편성 대상 → 그 반 크루 현지 시각 순으로 견준다
  const reached = new Set(withDays.filter((c) => existing.some((e) => fits(c, e))).map((c) => c.id));
  for (const u of unscheduled) {
    let best: { idx: number; key: number[] } | null = null;
    for (let idx = 0; idx < candidates.length; idx++) {
      const cand = candidates[idx]!;
      const own = u.members.filter((m) => fits(m, cand));
      if (own.length === 0) continue;
      const joiners = fitsCand[idx]!;
      const key = [own.length, joiners.filter((c) => !reached.has(c.id)).length, joiners.length, -localDist(cand, own)];
      if (!best || greater(key, best.key)) best = { idx, key };
    }
    const slot: GroupSlot = best ? candidates[best.idx]! : { days: [], time: '', zone: zones[0]! };
    existing.push({
      key: `existing-${u.id}`,
      existingId: u.id,
      unscheduled: true,
      ...(best ? { setsSchedule: true } : {}),
      title: u.title,
      ...slot,
      baseCount: u.members.length,
    });
    if (best) for (const c of fitsCand[best.idx]!) reached.add(c.id);
  }

  // 2. 새 반 후보 고르기. 묶음을 나눴으면 기존 반은 큰 묶음 하나를 맡는다고 보고 센다(참여 가능한 크루가 많은 묶음 → 현지 시각이 기본 시각에 가까운 묶음)
  // 시간 없이 남은 기존 반은 편성 대상을 받지 못한다 — 받을 수 있는 반이 하나도 없으면 새 반 하나는 고른다
  const canReceive = existing.some((e) => e.time) || withDays.length === 0;
  const newWant = Math.max(canReceive ? 0 : 1, want - existing.length);
  const covered = new Set<string>();
  const presetOwner = new Map<string, number>();
  for (const e of existing) {
    const fitting = withDays.filter((c) => fits(c, e));
    let best: {
      owner: number | undefined;
      members: SuggestCrew[];
      key: number[];
    } | null = null;
    for (const owner of owners) {
      const members = onlyJoinable(fitting, owner).filter((c) => !covered.has(c.id));
      if (!ownedBy(members, owner)) continue;
      const key = [members.length, -localDist(e, members)];
      if (!best || greater(key, best.key)) best = { owner, members, key };
    }
    if (!best) continue;
    for (const c of best.members) covered.add(c.id);
    if (best.owner !== undefined && best.members.length > 0) presetOwner.set(e.key, best.owner);
  }
  // 후보 × 묶음마다 참여 가능한 크루와 그 현지 시각 거리 — 고르는 동안 바뀌지 않는다
  const pool = candidates.flatMap((cand, idx) =>
    owners.flatMap((owner) => {
      const members = onlyJoinable(fitsCand[idx]!, owner);
      if (members.length === 0 || !ownedBy(members, owner)) return [];
      // 묶음을 나눴으면 그 묶음에 드는 반 시간대 — 동부 크루의 반은 ET 로 적는다
      const ownZone = owner !== undefined && bandOf(offsetMinutes(cand.zone, nowMs)) === owner ? 1 : 0;
      return [{ idx, owner, members, dist: localDist(cand, members), ownZone }];
    }),
  );
  const chosen: {
    idx: number;
    owner: number | undefined;
    members: SuggestCrew[];
  }[] = [];
  for (let n = 0; n < newWant; n++) {
    let best: { option: (typeof pool)[number]; key: number[] } | null = null;
    for (const option of pool) {
      const cand = candidates[option.idx]!;
      const uncovered = option.members.filter((c) => !covered.has(c.id)).length;
      // 요일은 같은 반 시간대끼리만 견준다 — 토 10:00 PT 를 골랐다고 토 10:00 ET 가 「같은 요일」이 되지 않는다(기존 반과 같은 기준)
      const newDay =
        chosen.every((ch) => candidates[ch.idx]!.zone !== cand.zone || candidates[ch.idx]!.days[0] !== cand.days[0]) &&
        existing.every((e) => e.zone !== cand.zone || !e.days.includes(cand.days[0]!))
          ? 1
          : 0;
      // 새로 참여 가능한 인원 → (그런 사람이 있을 때만) 다른 요일 → 참여 가능한 인원 → 크루 현지 시각이 기본 시각에 가까운 후보 → 묶음의 시간대.
      // 같은 값이면 먼저 나온 후보(반 시간대 순 · 이른 요일 순 · 20시에 가까운 시각 순)가 남는다
      const key = [uncovered, uncovered > 0 ? newDay : 0, option.members.length, -option.dist, option.ownZone];
      if (!best || greater(key, best.key)) best = { option, key };
    }
    if (!best) break;
    chosen.push(best.option);
    for (const c of best.option.members) covered.add(c.id);
  }
  const fresh: DraftGroup[] = chosen.map(({ idx, owner }, i) => {
    if (owner !== undefined) presetOwner.set(`new-${i}`, owner);
    return { key: `new-${i}`, title: '', ...candidates[idx]!, baseCount: 0 };
  });
  // 아무도 참여할 수 없는 후보뿐이어도 크루가 있으면 반 하나는 둔다 — 가까운 반으로 배정할 곳
  if (fresh.length === 0 && !canReceive) {
    fresh.push({ key: 'new-0', title: '', ...candidates[0]!, baseCount: 0 });
  }

  let live: DraftGroup[] = [...existing, ...fresh];
  const placement: Record<string, string> = {};
  const size = (key: string) =>
    (live.find((g) => g.key === key)?.baseCount ?? 0) + Object.values(placement).filter((k) => k === key).length;
  const smallest = (keys: string[]) => keys.reduce((a, b) => (size(b) < size(a) ? b : a));
  /** 그 반의 묶음 — 고를 때 정한 묶음, 없으면 지금까지 배정된 큰 묶음 크루가 가장 많은 묶음 */
  const ownerOf = (g: DraftGroup): number | undefined => {
    if (!split) return undefined;
    const preset = presetOwner.get(g.key);
    if (preset !== undefined) return preset;
    const counts = new Map<number, number>();
    for (const c of withDays) {
      const big = bigOf(c);
      if (placement[c.id] === g.key && big !== undefined) counts.set(big, (counts.get(big) ?? 0) + 1);
    }
    let top: [number, number] | undefined;
    for (const entry of counts) if (!top || entry[1] > top[1]) top = entry;
    return top?.[0];
  };
  const openTo = (c: SuggestCrew) => live.filter((g) => joinable(c, ownerOf(g)));
  const fitting = (c: SuggestCrew) =>
    openTo(c)
      .filter((g) => fits(c, g))
      .map((g) => g.key);
  /**
   * 가까운 반 — 반별 스터디 시간이 크루 현지 7 ~ 24시 안이고 자정을 넘기지 않는 반 → 그 요일의 가능 시간(평일 17시 이후 · 주말) 안인 반
   * → 고른 요일과 요일 차이가 작은 반 → 인원이 적은 반. 7 ~ 24시 안인 반이 없으면 현지 새벽에 걸리는 반이라도 고른다.
   * `evening` 이면 그 요일의 가능 시간 안인 반만 본다.
   */
  const nearest = (c: SuggestCrew, among: readonly DraftGroup[], evening = false): string | null => {
    const picked = c.days.map(dayIndex).filter((d) => d >= 0);
    let target: { key: string; rank: number[] } | null = null;
    for (const g of among) {
      for (const start of startsOf(g, now)) {
        const local = reachable(c, start);
        if (evening && !local?.evening) continue;
        const weekday = local?.weekday ?? localWeekdayHour(zoneOf(c), start).weekday;
        const gap = Math.min(...picked.map((d) => dayGap(d, weekday)));
        const rank = [local ? 1 : 0, local?.evening ? 1 : 0, -gap, -size(g.key)];
        if (!target || greater(rank, target.rank)) target = { key: g.key, rank };
      }
    }
    return target?.key ?? null;
  };
  /** 묶음이 맞는 반 중에서 찾고, 그런 반이 없을 때만 다른 묶음의 반까지 본다 */
  const nearestAny = (c: SuggestCrew) => nearest(c, openTo(c)) ?? nearest(c, live);
  /** 참여 가능한 반 중 가장 작은 반, 없으면 저녁 · 주말 시각에 열리는 가까운 반, 그것도 없으면 가까운 반 */
  const place = (c: SuggestCrew): string | null => {
    const options = fitting(c);
    return options.length > 0 ? smallest(options) : (nearest(c, openTo(c), true) ?? nearestAny(c));
  };

  // 3. 크루 배정
  const deferred: SuggestCrew[] = [];
  const order = [...withDays].sort(
    (a, b) => fitting(a).length - fitting(b).length || a.name.localeCompare(b.name, 'ko'),
  );
  for (const c of order) {
    const options = fitting(c);
    if (options.length === 0) deferred.push(c);
    else placement[c.id] = smallest(options);
  }

  // 4. 참여 가능한 반이 없는 크루는 가까운 반에 — 먼저 그 크루의 저녁 · 주말 시각에 열리는 반만
  for (const c of deferred) {
    const key = nearest(c, openTo(c), true);
    if (key) placement[c.id] = key;
  }

  // 4-1. 그래도 남은 크루는 낮 시간 · 현지 새벽까지 포함해 가까운 반에 — 반을 더 만들지 않는다
  for (const c of withDays) {
    if (placement[c.id]) continue;
    const key = nearestAny(c);
    if (key) placement[c.id] = key;
  }

  // 5. 5명 미만 새 반 합치기 (자동일 때만) — 인원이 적은 반부터. 그 반 크루는 참여 가능한 반이 없어도 가까운 반에 배정한다
  if (auto) {
    for (;;) {
      if (live.length <= 1) break;
      const removable = live
        .filter((g) => !g.existingId && size(g.key) < MIN_GROUP_SIZE)
        .sort((a, b) => size(a.key) - size(b.key))[0];
      if (!removable) break;
      // 마지막 새 반은 7단계에서 기본반이 맡는다 — 기본반은 지울 수 없어 없애도 반 수가 줄지 않고, 그 크루만 맞지 않는 반으로 밀린다
      if (input.unscheduledDefault && live.filter((g) => !g.existingId).length === 1) break;
      const members = withDays.filter((c) => placement[c.id] === removable.key);
      live = live.filter((g) => g.key !== removable.key);
      for (const c of members) {
        delete placement[c.id];
        const key = place(c);
        if (key) placement[c.id] = key;
      }
    }
  }

  // 5-1. 합친 뒤 반이 반 개수보다 적으면 같은 시각의 반을 더 둔다 (자동일 때만) — 나눈 뒤에도 반마다 5명 이상이고 그 시각에 맞는 크루가 절반 이상일 때만.
  // 새 반 고르기는 아직 반이 없는 크루부터 반을 주므로 소수 크루의 반이 뽑혔다가 5단계에서 지워진다. 그 자리를 채우지 않으면 월요일 15명이 한 반이 된다
  if (auto) {
    const slotKey = (g: DraftGroup) => `${g.days.join(',')}|${g.time}|${g.zone}|${String(ownerOf(g))}`;
    const tried = new Set<string>();
    let seq = fresh.length;
    while (live.length < want) {
      let best: { siblings: DraftGroup[]; per: number } | null = null;
      for (const g of live) {
        // 시간 없이 남은 기존 반은 같은 시각의 반을 둘 수 없다
        if (!g.time || tried.has(slotKey(g))) continue;
        const siblings = live.filter((h) => slotKey(h) === slotKey(g));
        if (siblings[0] !== g) continue;
        const per = siblings.reduce((n, h) => n + size(h.key), 0) / (siblings.length + 1);
        if (per >= MIN_GROUP_SIZE && (!best || per > best.per)) best = { siblings, per };
      }
      if (!best) break;
      const model = best.siblings[0]!;
      const extra: DraftGroup = {
        key: `new-${seq++}`,
        title: '',
        days: model.days,
        time: model.time,
        zone: model.zone,
        baseCount: 0,
      };
      const owner = ownerOf(model);
      if (owner !== undefined) presetOwner.set(extra.key, owner);
      live = [...live, extra];
      // 같은 시각의 반 중 가장 큰 반에서 하나씩 옮긴다. 시각이 같아 누구를 옮겨도 시간이 맞는지는 그대로다 —
      // 맞는 크루와 맞지 않는 크루가 반마다 고르게 나뉘도록, 두 반 사이 차이가 큰 쪽을 옮긴다(같으면 맞는 크루)
      const inGroup = (g: DraftGroup) => withDays.filter((c) => placement[c.id] === g.key);
      const fitIn = (g: DraftGroup) => inGroup(g).filter((c) => fits(c, g)).length;
      const moved: [string, string][] = [];
      for (;;) {
        const from = best.siblings.filter((g) => inGroup(g).length > 0).sort((a, b) => size(b.key) - size(a.key))[0];
        if (!from || size(from.key) - size(extra.key) < 2) break;
        const fitN = fitIn(from);
        const otherN = inGroup(from).length - fitN;
        const fitGap = fitN - fitIn(extra);
        const otherGap = otherN - (inGroup(extra).length - fitIn(extra));
        // 기존 반은 다른 크루까지 세어 가장 큰 반으로 남으므로, 옮길 종류의 크루가 그 반에 남아 있는지 본다
        const moveFitting = fitN > 0 && (otherN === 0 || fitGap >= otherGap);
        const mover = inGroup(from)
          .filter((c) => fits(c, from) === moveFitting)
          .sort((a, b) => a.name.localeCompare(b.name, 'ko'))[0]!;
        moved.push([mover.id, from.key]);
        placement[mover.id] = extra.key;
      }
      // 어느 반이든 5명 미만이 되거나 시각에 맞는 크루가 절반이 안 되면 되돌리고 그 시각은 다시 보지 않는다 —
      // 월요일 크루 6명이 든 13명 반을 둘로 나누면 두 반 모두 월요일에 못 오는 크루가 더 많다
      const ok = [...best.siblings, extra].every(
        (g) => size(g.key) >= MIN_GROUP_SIZE && fitIn(g) * 2 >= inGroup(g).length,
      );
      if (!ok) {
        for (const [id, key] of moved) placement[id] = key;
        live = live.filter((g) => g !== extra);
        presetOwner.delete(extra.key);
        tried.add(slotKey(model));
      }
    }
  }

  // 6. 인원 고르기 — 묶음이 같은 반끼리만. 큰 반의 크루를 다른 묶음의 반으로 옮기지 않는다
  const sameOwner = new Map<string, DraftGroup[]>();
  for (const g of live) {
    const owner = String(ownerOf(g));
    sameOwner.set(owner, [...(sameOwner.get(owner) ?? []), g]);
  }
  // 가장 큰 반에서 옮길 크루가 없으면(그 반 인원이 대개 옮기지 않는 기존 크루) 다음으로 큰 반 · 다음으로 작은 반을 본다
  for (const part of sameOwner.values()) {
    for (let guard = 0; guard < 200; guard++) {
      const bySize = [...part].sort((a, b) => size(b.key) - size(a.key));
      let moved = false;
      for (const big of bySize) {
        for (const small of [...bySize].reverse()) {
          if (size(big.key) - size(small.key) < 2) break;
          const mover = withDays
            .filter((c) => placement[c.id] === big.key && fits(c, big) && fits(c, small))
            .sort((a, b) => a.name.localeCompare(b.name, 'ko'))[0];
          if (!mover) continue;
          placement[mover.id] = small.key;
          moved = true;
          break;
        }
        if (moved) break;
      }
      if (!moved) break;
    }
  }

  for (const c of withDays) if (!placement[c.id]) unassigned.push({ id: c.id, reason: 'noGroup' });

  // 7. 기본반은 지울 수 없다 — 시각 없이 비워 두면 일정도 크루도 없는 반이 남으므로 새 반 하나를 맡긴다
  const def = input.unscheduledDefault;
  const earliest = live
    .filter((g) => !g.existingId)
    .sort((a, b) => a.days[0]! - b.days[0]! || a.time.localeCompare(b.time) || size(b.key) - size(a.key))[0];
  if (def && earliest) {
    const key = `existing-${def.id}`;
    for (const [id, k] of Object.entries(placement)) if (k === earliest.key) placement[id] = key;
    const defaultSlot: DraftGroup = {
      ...earliest,
      key,
      existingId: def.id,
      isDefault: true,
      setsSchedule: true,
      title: def.title,
    };
    live = [defaultSlot, ...live.filter((g) => g !== earliest)];
  }

  // 남은 새 반에 임시 이름 — A반부터 차례로
  const nextTitle = titleMaker(input.takenTitles);
  live = live.map((g) => (g.existingId ? g : { ...g, title: nextTitle() }));

  return { groups: live, placement, unassigned, recommended, population };
}

/** 다른 개수 칸(2-3)에 펼치는 최대 수 — 자동이 처음 잡는 개수(⌊인원 ÷ 5⌋)가 더 크면 그 개수까지 */
export const SUGGEST_MAX_GROUP_COUNT = 10;

/** 다른 개수 칸(2-3)이 고르게 하는 범위 — 기존 반 수(시간이 없던 반 포함, 최소 1) ~ 자동이 처음 잡는 개수와 min(10, 인원) 중 큰 수 */
export function groupCountRange(
  suggestion: Pick<GroupSuggestion, 'recommended' | 'population'>,
  existingCount: number,
): { min: number; max: number } {
  const min = Math.max(1, existingCount);
  const max = Math.max(min, suggestion.recommended, Math.min(SUGGEST_MAX_GROUP_COUNT, suggestion.population));
  return { min, max };
}

/** 편성안 요약 — 반 개수끼리 견줄 때(2-1) 쓴다 */
export type SuggestionSummary = {
  /** 적용하면 남는 반 수 — 기존 반(시각을 새로 받는 기본반은 크루가 남을 때만)과 크루가 든 새 반 */
  groupCount: number;
  /** 참여 가능한 반에 배정된 편성 대상 수. 참여 가능 요일을 고르지 않은 크루는 세지 않는다 */
  fitting: number;
  /** 참여 가능 요일을 고른 편성 대상 수 — `fitting` 의 분모 */
  withDays: number;
  /**
   * 남는 반 중 1 ~ 4명인 반의 인원, 작은 순(기존 반 크루 포함) — 새 반과 편성 대상이 든 기존 반만 센다.
   * 편성 대상이 들지 않는 기존 반은 모든 안에 똑같이 남아 견주는 값이 아니고, 세면 시간이 안 맞는 크루를 그 반에 몰아넣은 안이
   * 「5명 미만 반 없음」으로 앞선다. 반 카드의 「5명 미만」 표시는 이 셈과 달리 모든 반에 단다
   */
  smallSizes: number[];
};

/** 반 key → 배정된 편성 대상 id */
function membersByGroup(suggestion: GroupSuggestion): Map<string, string[]> {
  const members = new Map<string, string[]>();
  for (const [id, key] of Object.entries(suggestion.placement)) members.set(key, [...(members.get(key) ?? []), id]);
  return members;
}

/** 적용하면 남는 반 — 기존 반은 늘 남고(시간이 없던 반 포함), 새 반 · 시각을 새로 받는 기본반은 크루가 있을 때만 */
function remainingGroups(suggestion: GroupSuggestion, members: Map<string, string[]>): DraftGroup[] {
  return suggestion.groups.filter(
    (g) => (g.existingId && (!g.setsSchedule || g.baseCount > 0)) || (members.get(g.key)?.length ?? 0) > 0,
  );
}

/** 적용하면 남는 반과 그 인원(기존 반 크루 포함) — 요약(`summarizeSuggestion`)과 같은 셈 */
export function remainingGroupSizes(suggestion: GroupSuggestion): { group: DraftGroup; size: number }[] {
  const members = membersByGroup(suggestion);
  return remainingGroups(suggestion, members).map((group) => ({
    group,
    size: group.baseCount + (members.get(group.key)?.length ?? 0),
  }));
}

export function summarizeSuggestion(
  suggestion: GroupSuggestion,
  crew: readonly SuggestCrew[],
  now: Date,
): SuggestionSummary {
  const members = membersByGroup(suggestion);
  const remaining = remainingGroups(suggestion, members);
  const byId = new Map(crew.map((c) => [c.id, c]));
  let fitting = 0;
  for (const g of remaining) {
    for (const id of members.get(g.key) ?? []) {
      const c = byId.get(id);
      if (c && fitsGroup(c, g, now)) fitting++;
    }
  }
  const smallSizes = remaining
    .filter((g) => !g.existingId || (members.get(g.key)?.length ?? 0) > 0)
    .map((g) => g.baseCount + (members.get(g.key)?.length ?? 0))
    .filter((n) => n > 0 && n < MIN_GROUP_SIZE)
    .sort((a, b) => a - b);
  return {
    groupCount: remaining.length,
    fitting,
    withDays: crew.filter((c) => c.days.some((d) => dayIndex(d) >= 0)).length,
    smallSizes,
  };
}

/** 같은 편성안인가를 견주는 서명 — 남는 반마다 기존 반 id · 요일 · 시각 · 시간대와 크루. 임시 이름 · key 는 뺀다 */
function planSignature(suggestion: GroupSuggestion): string {
  const members = membersByGroup(suggestion);
  return remainingGroups(suggestion, members)
    .map(
      (g) =>
        `${g.existingId ?? ''}|${g.days.join(',')}|${g.time}|${g.zone}:${[...(members.get(g.key) ?? [])].sort().join(',')}`,
    )
    .sort()
    .join(';');
}

/** 반 개수 하나의 편성안 */
export type CountPlan = {
  count: number | 'auto';
  suggestion: GroupSuggestion;
  summary: SuggestionSummary;
  /** 앞(자동 → 작은 개수 순)에서 나온 편성안과 반 · 크루가 모두 같으면 그 개수 */
  sameAs?: number | 'auto';
};

/**
 * 자동과 다른 개수 칸이 고르게 하는 모든 개수(2-3)마다 편성안을 만든다 — [자동, min, …, max].
 * 판정 캐시를 실행 사이에 나눠 써서, 결과는 개수마다 `suggestGroups` 를 따로 부른 것과 같다.
 */
export function suggestGroupsByCount(input: Omit<SuggestGroupsInput, 'count'>): {
  plans: CountPlan[];
  min: number;
  max: number;
} {
  const now = input.now ?? new Date();
  const cache = newSuggestCache();
  const signatures = new Map<string, number | 'auto'>();
  const plans: CountPlan[] = [];
  const add = (count: number | 'auto') => {
    const suggestion = suggestGroups({ ...input, now, count }, cache);
    const signature = planSignature(suggestion);
    const sameAs = signatures.get(signature);
    if (sameAs === undefined) signatures.set(signature, count);
    plans.push({
      count,
      suggestion,
      summary: summarizeSuggestion(suggestion, input.crew, now),
      sameAs,
    });
    return suggestion;
  };
  const auto = add('auto');
  const { min, max } = groupCountRange(auto, input.existing.length + (input.unscheduledExisting?.length ?? 0));
  for (let n = min; n <= max; n++) add(n);
  return { plans, min, max };
}

/**
 * 추천 규칙(2-1) — 추천할 수 있는 안의 한도. 5명 미만 반은 `maxSmall` 개까지, 그 반도 `minSmallSize` 명 이상이어야 한다.
 * 추천 순서는 `recommendedPlan` 이 정한다. 규칙을 바꿀 때는 이 값과 그 순서만 고친다
 */
export const RECOMMEND_LIMITS = { maxSmall: 1, minSmallSize: MIN_GROUP_SIZE - 1 } as const;

const smallCount = (p: CountPlan) => p.summary.smallSizes.length;
/** 5명 미만 반이 5명이 되려면 모자란 인원 합 — 4명 반 하나면 1, 1명 반 둘이면 8 */
const shortfall = (p: CountPlan) => p.summary.smallSizes.reduce((sum, size) => sum + MIN_GROUP_SIZE - size, 0);
/** 추천 한도(`RECOMMEND_LIMITS`)를 맞추는 안인지 — 추천 안이 이 한도를 못 맞추면 대체 규칙으로 고른 안이다 */
export const meetsRecommendLimits = (p: CountPlan) =>
  smallCount(p) <= RECOMMEND_LIMITS.maxSmall && p.summary.smallSizes.every((s) => s >= RECOMMEND_LIMITS.minSmallSize);

/**
 * 다른 개수에 밀리지 않는 편성안 — 밀린다 = 다른 안이 시간이 맞는 크루도 적지 않고 5명 미만 반에 모자란 인원도 많지 않으면서,
 * 둘 중 하나는 낫다. 같은 편성안(`sameAs`)은 앞의 개수 하나로, 두 값이 똑같으면 앞(자동 → 작은 개수)만 남긴다
 */
function undominated(plans: readonly CountPlan[], keep: readonly (number | 'auto' | undefined)[]): CountPlan[] {
  const distinct = plans.filter((p) => p.sameAs === undefined);
  const dominated = (p: CountPlan, i: number) =>
    distinct.some((q, j) => {
      if (q === p) return false;
      const noWorse = q.summary.fitting >= p.summary.fitting && shortfall(q) <= shortfall(p);
      const better = q.summary.fitting > p.summary.fitting || shortfall(q) < shortfall(p);
      return noWorse && (better || j < i);
    });
  return distinct.filter((p, i) => keep.includes(p.count) || !dominated(p, i));
}

/**
 * 추천 편성안 — 창을 열 때 골라 두는 안(2-1).
 * 추천할 수 있는 안(`RECOMMEND_LIMITS`) 중 시간이 맞는 크루가 가장 많은 안 → 5명 미만 반이 적은 안 → 앞(자동 → 작은 개수).
 * 한도를 맞추는 안이 없으면(크루가 적거나, 기존 반에 맞는 크루가 적을 때) 시간이 안 맞는 크루 수와 5명 미만 반에 모자란
 * 인원의 합이 가장 적은 안 → 5명 미만 반이 적은 안 → 앞. 한 값만 앞세우면 다른 값이 크게 나빠진다 — 모자란 인원이 먼저면
 * 6명 중 2명만 맞는 9 · 2 를, 5명 미만 반 수가 먼저면 8명 맞는 4 · 4 대신 5명 맞는 1명 반 하나를 고른다
 */
export function recommendedPlan(plans: readonly CountPlan[]): CountPlan {
  const distinct = plans.filter((p) => p.sameAs === undefined);
  const pool = distinct.filter(meetsRecommendLimits);
  // 시간이 안 맞는 크루 수(withDays - fitting)는 분모가 같아 순서만 보면 - fitting 과 같다
  const key = (p: CountPlan) =>
    pool.length > 0 ? [-p.summary.fitting, smallCount(p)] : [shortfall(p) - p.summary.fitting, smallCount(p)];
  const candidates = pool.length > 0 ? pool : distinct;
  return candidates.reduce((best, cur) => (greater(key(best), key(cur)) ? cur : best), candidates[0] ?? plans[0]!);
}

/**
 * 반 개수 표(2-1)의 줄 — 지금 개수 · 추천 개수와, 다른 개수에 밀리지 않는 개수. 지금 개수 · 추천 개수는 밀려도 남는다.
 * 같은 편성안(`sameAs`)은 앞의 개수 한 줄로 선다
 */
export function comparableGroupCounts(
  plans: readonly CountPlan[],
  current: number | 'auto',
  recommended?: number | 'auto',
): CountPlan[] {
  const cur = plans.find((p) => p.count === current);
  return undominated(plans, [cur?.sameAs ?? cur?.count, recommended]);
}

/**
 * 고친 뒤 추천 안이 서는 줄(2-1) — `withEditedPlan` 과 짝이다. 고친 지금 안은 추천 안이 아니다.
 * 지금 안이 추천 안이었으면 같은 편성안이던 첫 개수가 추천 안을 이어받고, 그런 개수가 없으면 추천 줄은 없다
 */
export function recommendedAfterEdit(
  plans: readonly CountPlan[],
  recommended: number | 'auto',
  current: number | 'auto',
): number | 'auto' | undefined {
  if (current !== recommended) return recommended;
  return plans.find((p) => p.count !== current && p.sameAs === recommended)?.count;
}

/**
 * 캡틴이 고친 편성안을 지금 개수의 안으로 넣은 목록 — 반 개수 표(2-1)가 고친 숫자로 견주게 한다.
 * 고치기 전 지금 안과 같던 다른 개수는 이제 고친 안과 같지 않으므로, 그중 첫 개수를 따로 세우고 나머지는 그 개수를 가리킨다
 */
export function withEditedPlan(
  plans: readonly CountPlan[],
  current: number | 'auto',
  suggestion: GroupSuggestion,
  summary: SuggestionSummary,
): CountPlan[] {
  const cur = plans.find((p) => p.count === current);
  if (!cur) return [...plans];
  const ref = cur.sameAs ?? cur.count;
  const lead = plans.find((p) => p !== cur && (p.sameAs ?? p.count) === ref)?.count;
  return plans.map((p) => {
    if (p === cur) return { ...p, suggestion, summary, sameAs: undefined };
    if ((p.sameAs ?? p.count) !== ref) return p;
    return p.count === lead ? { ...p, sameAs: undefined } : { ...p, sameAs: lead };
  });
}
