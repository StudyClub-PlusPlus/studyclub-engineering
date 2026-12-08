// 반 편성안 비교 UI 시안 (ST-046) — 검토용. 네 안을 같은 명단으로 오가며 보고, 고른 안만 남긴 뒤 이 파일의 나머지는 지운다.
import { zoneSymbol } from '@core/lib/schedule-timezone';
import {
  MIN_GROUP_SIZE,
  WEEKDAY_KEYS,
  WEEKDAY_LABELS_KO,
  type CountPlan,
  type DraftGroup,
  type ExistingGroup,
  type GroupSuggestion,
  type SuggestCrew,
  type SuggestionSummary,
} from '@studyclub/utils';

/** 비교 UI 시안 — summary: 요약 줄 + 다른 반 개수 상자, table: 비교 표, cards: 먼저 고르고 고치기, diff: 요약 + 상자에 크루 차이 표시 */
export type SuggestCompareUi = 'summary' | 'table' | 'cards' | 'diff';
export const SUGGEST_COMPARE_UIS: { value: SuggestCompareUi; label: string }[] = [
  { value: 'summary', label: '요약 + 상자' },
  { value: 'table', label: '비교 표' },
  { value: 'cards', label: '먼저 고르기' },
  { value: 'diff', label: '크루 diff' },
];

export type SuggestSampleRoster = 'study' | 'r13' | 'r20' | 'r23';
export const SUGGEST_SAMPLE_ROSTERS: { value: SuggestSampleRoster; label: string }[] = [
  { value: 'study', label: '스터디 명단' },
  { value: 'r13', label: '13명' },
  { value: 'r20', label: '20명' },
  { value: 'r23', label: '23명 (한국 · 서부)' },
];

const KST = 'Asia/Seoul';
const PT = 'America/Los_Angeles';
const NAMES = [
  '하린',
  '서준',
  '지우',
  '도윤',
  '서연',
  '민서',
  '예준',
  '수아',
  '지호',
  '하은',
  '시우',
  '지민',
  '윤서',
  '주원',
  '채원',
  '건우',
  '다은',
  '현우',
  '소율',
  '우진',
  '가은',
  '태오',
  '나연',
];
/** [가능 요일, 인원, 시간대] */
const ROSTERS: Record<Exclude<SuggestSampleRoster, 'study'>, [string[], number, string][]> = {
  // 자동은 한 반(13명 중 6명), 2개 · 3개가 더 많이 맞는다
  r13: [
    [['mon'], 6, KST],
    [['wed'], 4, KST],
    [['sat'], 3, KST],
  ],
  // 자동은 같은 시각의 반 넷(20명 중 12명), 3개는 5명 미만 없이 16명, 4개는 20명 모두 · 5명 미만 둘
  r20: [
    [['mon'], 6, KST],
    [['sat'], 6, KST],
    [['tue'], 4, KST],
    [['thu'], 4, KST],
  ],
  // 한국 · 서부가 섞인 명단 — 자동은 13명, 3개 17명 · 5개 23명 모두
  r23: [
    [['mon'], 8, KST],
    [['wed'], 4, KST],
    [['sat'], 3, KST],
    [['tue'], 5, PT],
    [['sat'], 3, PT],
  ],
};

/** 검토용 명단 — 기존 반 · 네비게이터 없이 기본반에 남은 크루만 */
export function sampleInput(roster: Exclude<SuggestSampleRoster, 'study'>) {
  let i = 0;
  const targets: SuggestCrew[] = ROSTERS[roster].flatMap(([days, n, timeZone]) =>
    Array.from({ length: n }, () => {
      const name = NAMES[i % NAMES.length]!;
      i += 1;
      return { id: `sample-${roster}-${i}`, name, days, timeZone };
    }),
  );
  const zones = [...new Set(ROSTERS[roster].map(([, , z]) => z))];
  return {
    targets,
    targetNavigators: [] as string[],
    existing: [] as ExistingGroup[],
    takenTitles: ['기본반'],
    zones,
    unscheduledDefault: undefined,
  };
}

/** 주소의 `?suggestUi=table&suggestRoster=r13` — 캡처 · 공유용. 창은 클릭한 뒤에만 그려져 window 를 읽어도 된다 */
export function initialReview(): { ui: SuggestCompareUi; roster: SuggestSampleRoster } {
  const params = typeof window === 'undefined' ? new URLSearchParams() : new URLSearchParams(window.location.search);
  const ui = SUGGEST_COMPARE_UIS.find((o) => o.value === params.get('suggestUi'))?.value ?? 'summary';
  const roster = SUGGEST_SAMPLE_ROSTERS.find((o) => o.value === params.get('suggestRoster'))?.value ?? 'study';
  return { ui, roster };
}

const dayLabel = (day: number) => WEEKDAY_LABELS_KO[WEEKDAY_KEYS[day]!];

/** 「월 20:00 KST」 */
export const slotShort = (g: Pick<DraftGroup, 'days' | 'time' | 'zone'>) =>
  `${g.days.map(dayLabel).join(' · ')} ${g.time} ${zoneSymbol(g.zone)}`;

export function fitText(s: SuggestionSummary, total: number) {
  if (s.withDays === 0) return '요일 고른 크루 없음';
  const base = s.withDays < total ? `요일 고른 ${s.withDays}명` : `${s.withDays}명`;
  return s.fitting === s.withDays ? `${base} 모두 시간 맞음` : `${base} 중 ${s.fitting}명 시간 맞음`;
}

export function smallText(s: SuggestionSummary) {
  if (s.smallSizes.length === 0) return `${MIN_GROUP_SIZE}명 미만 반 없음`;
  return `${MIN_GROUP_SIZE}명 미만 반 ${s.smallSizes.length}개 (${s.smallSizes.map((n) => `${n}명`).join(' · ')})`;
}

export const countLabel = (p: CountPlan) => (p.count === 'auto' ? `자동 (${p.summary.groupCount}개)` : `${p.count}개`);
export const viewLabel = (p: CountPlan) => (p.count === 'auto' ? '자동으로 보기' : `${p.count}개로 보기`);

/** 적용하면 남는 반과 인원 — 기존 반은 늘, 새 반 · 시각을 새로 받는 기본반은 크루가 있을 때만 (2-1 · 3-4 와 같은 셈) */
export function remainingWithSize(s: GroupSuggestion) {
  const members = new Map<string, string[]>();
  for (const [id, key] of Object.entries(s.placement)) members.set(key, [...(members.get(key) ?? []), id]);
  return s.groups
    .filter((g) => (g.existingId && !g.setsSchedule) || (members.get(g.key)?.length ?? 0) > 0)
    .map((g) => ({ group: g, size: g.baseCount + (members.get(g.key)?.length ?? 0) }));
}

// 시각이 정해진 기존 반은 그 반으로, 새 반과 시각을 새로 받는 기본반은 반 시간으로 짝짓는다
const slotKey = (g: DraftGroup) =>
  g.existingId && !g.setsSchedule ? `id:${g.existingId}` : `${g.days.join(',')}|${g.time}|${g.zone}`;

/**
 * 반 단위 차이 — 반 시간(기존 반은 그 반)으로 견준다.
 * 지금 안에 없던 시간의 반은 「생기는 반」, 대안에 없는 시간의 반은 「없어지는 반」(인원과 함께), 양쪽에 다 있는데 수가 다르면 「반 수 바뀜 2개 → 1개」
 */
export function slotDiffLines(current: GroupSuggestion, alt: GroupSuggestion): string[] {
  const now = remainingWithSize(current);
  const next = remainingWithSize(alt);
  const tally = (xs: typeof now) => {
    const m = new Map<string, number>();
    for (const x of xs) m.set(slotKey(x.group), (m.get(slotKey(x.group)) ?? 0) + 1);
    return m;
  };
  const nowCount = tally(now);
  const nextCount = tally(next);
  const sized = (xs: typeof now) =>
    xs
      .slice(0, 2)
      .map((x) => `${slotShort(x.group)} ${x.size}명`)
      .join(' · ') + (xs.length > 2 ? ` 외 ${xs.length - 2}개` : '');
  const added = next.filter((x) => !nowCount.has(slotKey(x.group)));
  const gone = now.filter((x) => !nextCount.has(slotKey(x.group)));
  const resized = [...nowCount]
    .filter(([key, n]) => nextCount.has(key) && nextCount.get(key) !== n)
    .map(([key, n]) => {
      const group = now.find((x) => slotKey(x.group) === key)!.group;
      return `${slotShort(group)} ${n}개 → ${nextCount.get(key)}개`;
    });
  const lines: string[] = [];
  if (added.length > 0) lines.push(`생기는 반  ${sized(added)}`);
  if (gone.length > 0) lines.push(`없어지는 반  ${sized(gone)}`);
  if (resized.length > 0) {
    lines.push(
      `반 수 바뀜  ${resized.slice(0, 2).join(' · ')}${resized.length > 2 ? ` 외 ${resized.length - 2}개` : ''}`,
    );
  }
  if (lines.length === 0) {
    const moved = Object.keys({ ...current.placement, ...alt.placement }).filter((id) => {
      const a = current.groups.find((g) => g.key === current.placement[id]);
      const b = alt.groups.find((g) => g.key === alt.placement[id]);
      return (a ? slotKey(a) : '') !== (b ? slotKey(b) : '');
    }).length;
    lines.push(`반 시간은 같고 크루 ${moved}명의 반이 바뀜`);
  }
  return lines;
}

/** 크루 diff — 기준 안(자동)과 반 시간이 달라진 크루 → 「전」 반 시간(없으면 미배정) */
export function crewSlotChanges(base: GroupSuggestion, current: GroupSuggestion): Map<string, string> {
  const changes = new Map<string, string>();
  for (const id of Object.keys({ ...base.placement, ...current.placement })) {
    const before = base.groups.find((g) => g.key === base.placement[id]);
    const after = current.groups.find((g) => g.key === current.placement[id]);
    if ((before ? slotKey(before) : '') !== (after ? slotKey(after) : '')) {
      changes.set(id, before ? slotShort(before) : '미배정');
    }
  }
  return changes;
}

/**
 * 비교 표의 행 — 지금 개수와, 시간 맞는 크루가 더 많지도 않고 5명 미만 반이 더 적지도 않은 다른 개수가 없는(지배당하지 않은) 개수.
 * 같은 편성안(`sameAs`)은 앞의 개수 한 줄로, 지표가 똑같으면 앞(자동 → 작은 개수)만 남긴다
 */
export function tablePlans(plans: readonly CountPlan[], current: number | 'auto'): CountPlan[] {
  const cur = plans.find((p) => p.count === current);
  const curRef = cur?.sameAs ?? cur?.count;
  const distinct = plans.filter((p) => p.sameAs === undefined);
  const small = (p: CountPlan) => p.summary.smallSizes.length;
  const dominated = (p: CountPlan, i: number) =>
    distinct.some((q, j) => {
      if (q === p) return false;
      const noWorse = q.summary.fitting >= p.summary.fitting && small(q) <= small(p);
      const better = q.summary.fitting > p.summary.fitting || small(q) < small(p);
      return noWorse && (better || j < i);
    });
  return distinct.filter((p, i) => p.count === curRef || !dominated(p, i));
}
