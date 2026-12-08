'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { CompareTable, OtherCountsBox, PlanPicker, SuggestReviewBar } from '@console/components/ClassSuggestCompare';
import {
  countLabel,
  crewSlotChanges,
  fitText,
  initialReview,
  sampleInput,
  smallText,
  type SuggestSampleRoster,
} from '@console/lib/class-suggest-review';
import { CLASS_TITLE_MAX } from '@console/lib/classes';
import { zoneAbbreviation, zoneSymbol } from '@core/lib/schedule-timezone';
import { Badge, Button, Checkbox, HelpPopover, Input, Modal, Select, TimePicker } from '@studyclub/ui';
import {
  AVAILABILITY_ASSUMPTION,
  MIN_GROUP_SIZE,
  NAVIGATORS_PER_GROUP,
  NIGHT_END_HOUR,
  SUGGEST_DEFAULT_TIME,
  WEEKDAY_KEYS,
  WEEKDAY_LABELS_KO,
  availableDaysText,
  groupFitStatus,
  groupLocalSlot,
  suggestGroupsByCount,
  summarizeSuggestion,
  type CountPlan,
  type DraftGroup,
  type ExistingGroup,
  type GroupSuggestion,
  type SuggestCrew,
  type UnassignedReason,
} from '@studyclub/utils';
import { ArrowRightLeft, TriangleAlert } from 'lucide-react';

/** 적용할 편성 — 부모가 반을 만들고(새 반), 크루를 옮기고, 네비게이터를 지정한다. 요일은 0 = 월 … 6 = 일 */
export type SuggestPlan = {
  newClasses: { key: string; title: string; days: number[]; time: string; zone: string }[];
  /** 크루 id → 반 key (새 반 key 또는 `existing-{id}`). 기본반에 남는 크루는 들지 않는다 */
  moves: Record<string, string>;
  /** 반 key → 이번에 고른 네비게이터 크루 id. 이미 네비게이터인 크루는 들지 않는다 */
  navigators: Record<string, string[]>;
  /** 시각이 없던 기본반에 저장할 반별 스터디 시간 — 기본반이 편성안의 반을 맡고 남는 크루가 있을 때만 */
  defaultSchedule?: { days: number[]; time: string; zone: string };
};

const UNASSIGNED = '';
const DAY_OPTIONS = WEEKDAY_KEYS.map((k, i) => ({ value: String(i), label: WEEKDAY_LABELS_KO[k] }));
const REASON: Record<UnassignedReason, string> = { noDays: '참여 가능 요일 없음', noGroup: '배정할 반 없음' };
const FIT_LABEL = {
  unreachable: '시간 확인 필요',
  otherDay: '가능 요일 아님',
  outsideHours: '가능 시간 밖',
} as const;

function dayLabel(day: number) {
  return WEEKDAY_LABELS_KO[WEEKDAY_KEYS[day]!];
}

const hhmm = (hour: number, minute: number) => `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

/** 「매주 월 20:00 KST」 */
export function slotText(cls: Pick<DraftGroup, 'days' | 'time' | 'zone'>) {
  return `매주 ${cls.days.map(dayLabel).join(' · ')} ${cls.time} ${zoneSymbol(cls.zone)}`;
}

/** 주의 표시 — 「가능 요일 아님」 · 「5명 미만」처럼 아이콘과 짧은 문구. 색만으로 알리지 않는다 */
function Caution({ anno, children }: { anno?: string; children: string }) {
  return (
    <span data-anno={anno} className='inline-flex items-center gap-1 type-label-sm text-warning-fg'>
      <TriangleAlert size={14} aria-hidden />
      {children}
    </span>
  );
}

/** 편성안 + 반마다 이번에 고른 네비게이터(빈 값 = 고르지 않음) */
type Draft = GroupSuggestion & { navigators: Record<string, string[]> };

/**
 * 반 편성안 — 기본반에 남은 크루를 참여 가능 요일로 나눈 안을 보고, 고친 뒤 적용한다 (ST-046).
 * 계산은 `suggestGroupsByCount`(규칙만) — 창을 열 때 모든 반 개수의 안을 계산해 두고 견준다. 적용 전까지 아무것도 저장하지 않는다.
 * 검토용: 비교 UI 시안 네 가지(요약 + 상자 · 비교 표 · 먼저 고르기 · 크루 diff)와 검토용 명단을 창 위에서 바꿔 본다. 고른 안만 남긴다.
 */
export function ClassSuggestDialog({
  open,
  onClose,
  targets: studyTargets,
  targetNavigators: studyNavigators,
  existing: studyExisting,
  takenTitles: studyTitles,
  zones: studyZones,
  unscheduledDefault: studyDefault,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  /** 편성 대상 — 기본반에 남은 크루 */
  targets: SuggestCrew[];
  /** 편성 대상 중 이미 네비게이터인 크루 id — 옮기면 역할이 따라간다 */
  targetNavigators: string[];
  /** 시각이 정해진 기존 반. 기본반도 시각이 있으면 든다(`isDefault`) */
  existing: ExistingGroup[];
  /** 이 스터디의 반 제목 전체 — 새 반 이름이 겹치지 않게 */
  takenTitles: string[];
  /** 반 시간대 후보 */
  zones: string[];
  /** 시각이 정해지지 않은 기본반 — 편성안의 반 하나를 맡는다. `meetingCount` 는 그 반에 이미 있는 회차 수 */
  unscheduledDefault?: { id: string; title: string; meetingCount: number };
  onApply: (plan: SuggestPlan) => void;
}) {
  const now = useMemo(() => new Date(), []);
  // 검토용 — 비교 UI 시안과 명단. 주소 `?suggestUi=table&suggestRoster=r13` 로도 연다
  const [review, setReview] = useState(initialReview);
  const inputFor = (roster: SuggestSampleRoster) =>
    roster === 'study'
      ? {
          targets: studyTargets,
          targetNavigators: studyNavigators,
          existing: studyExisting,
          takenTitles: studyTitles,
          zones: studyZones,
          unscheduledDefault: studyDefault,
        }
      : sampleInput(roster);
  const { targets, targetNavigators, existing, takenTitles, zones, unscheduledDefault } = inputFor(review.roster);
  const sample = review.roster !== 'study';
  const ui = review.ui;
  // TODO(api): 창을 열 때와 「다시 만들기」 때 GET …/participants 로 명단을 새로 받아 모든 반 개수의 안을 계산한다.
  //            반 개수를 바꾸면(칸 · 「N개로 보기」) 계산해 둔 안을 꺼낸다 — 상자에 적힌 숫자와 바뀐 편성안이 늘 같다.
  //            검토 시안 전용: PRD 7 · 2-1 · 비고는 아직 「반 개수를 바꾸면 새로 계산」이다. 시안을 정하면 함께 고친다
  const computePlans = (roster: SuggestSampleRoster): CountPlan[] => {
    const input = inputFor(roster);
    return suggestGroupsByCount({
      crew: input.targets,
      zones: input.zones,
      existing: input.existing,
      takenTitles: input.takenTitles,
      now,
      unscheduledDefault: input.unscheduledDefault,
    }).plans;
  };
  const [plans, setPlans] = useState<CountPlan[]>(() => computePlans(review.roster));
  const fromPlans = (list: CountPlan[], c: 'auto' | number): Draft => ({
    ...(list.find((p) => p.count === c) ?? list[0]!).suggestion,
    navigators: {},
  });
  const [count, setCount] = useState<'auto' | number>('auto');
  const [draft, setDraft] = useState<Draft>(() => fromPlans(plans, 'auto'));
  const [step, setStep] = useState<'pick' | 'edit' | 'confirm' | 'applying'>(() =>
    review.ui === 'cards' ? 'pick' : 'edit',
  );
  // 먼저 고르기 시안 — 고르는 중인 개수, 고치던 안에서 다시 고르러 왔는지
  const [pickCount, setPickCount] = useState<'auto' | number>('auto');
  const [repicking, setRepicking] = useState(false);
  const [touched, setTouched] = useState(false);
  // 캡틴이 편성안을 고쳤는지 — 개수를 바꾸면 버려진다고 알린다
  const [edited, setEdited] = useState(false);
  // 크루 diff 시안 — 「바뀐 크루만 보기」를 켰을 때의 크루. 켠 뒤 되돌린 크루도 줄이 갑자기 빠지지 않게 남긴다
  const [onlyIds, setOnlyIds] = useState<ReadonlySet<string> | null>(null);
  const summaryId = useId();
  // 스크린리더에 알릴 말 — 크루를 옮겼을 때
  const [announce, setAnnounce] = useState('');
  // 같은 말을 다시 알릴 때도 내용이 바뀌어야 스크린리더가 읽는다 — 끝의 빈칸을 번갈아 붙인다
  const say = (text: string) => setAnnounce((prev) => (prev === text ? `${text}\u00a0` : text));

  const bodyRef = useRef<HTMLDivElement>(null);
  const applyRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const [focusTarget, setFocusTarget] = useState<{
    kind: 'invalid' | 'move' | 'count';
    id?: string;
    n: number;
  } | null>(null);

  const byId = new Map(targets.map((c) => [c.id, c]));
  const isTargetNav = (id: string) => targetNavigators.includes(id);
  const membersOf = (key: string, placement = draft.placement) => targets.filter((c) => placement[c.id] === key);
  const sizeOf = (cls: DraftGroup) => cls.baseCount + membersOf(cls.key).length;
  const unplaced = targets.filter((c) => !draft.placement[c.id]);
  const reasonOf = (id: string) => {
    const computed = draft.unassigned.find((u) => u.id === id);
    return computed ? REASON[computed.reason] : '배정 안 함 선택';
  };
  const newClasses = draft.groups.filter((cls) => !cls.existingId);
  const newIndex = (key: string) => newClasses.findIndex((c) => c.key === key) + 1;
  const nameOf = (cls: DraftGroup) => (cls.existingId ? cls.title : cls.title.trim() || `새 반 ${newIndex(cls.key)}`);
  // 크루가 없는 새 반은 만들지 않는다
  const created = newClasses.filter((cls) => membersOf(cls.key).length > 0);
  const defaultClass = draft.groups.find((cls) => cls.isDefault);
  // 시각이 없던 기본반이 맡은 반 — 남는 크루가 있어야 시각을 저장한다(크루가 없는 새 반을 만들지 않는 것과 같다)
  const defaultSlot = defaultClass?.setsSchedule && membersOf(defaultClass.key).length > 0 ? defaultClass : undefined;
  const moved = targets.filter((c) => draft.placement[c.id] && draft.placement[c.id] !== defaultClass?.key).length;
  // 적용하면 시각이 정해진 반 수 — 기존 반 · 기본반과 크루가 든 새 반. 시각을 새로 받는 기본반은 크루가 남을 때만
  const resultCount = draft.groups.filter(
    (cls) => (cls.existingId && !cls.setsSchedule) || membersOf(cls.key).length > 0,
  ).length;

  /** 지금 그 반의 네비게이터 닉네임 — 기존 반의 다른 네비게이터와, 이 반에 든 편성 대상 네비게이터(옮기면 역할이 따라간다) */
  const fixedNavs = (cls: DraftGroup, placement = draft.placement) => [
    ...(existing.find((e) => e.id === cls.existingId)?.navigators ?? []),
    ...membersOf(cls.key, placement)
      .filter((m) => isTargetNav(m.id))
      .map((m) => m.name),
  ];
  const picksOf = (key: string) => draft.navigators[key] ?? [];
  // 반마다 네비게이터는 2명까지 — 기본반의 네비게이터가 옮겨 와 넘친 반. 원래 넘쳐 있던 반은 이번 편성 탓이 아니라 막지 않는다
  const overNavs = (cls: DraftGroup) =>
    !cls.isDefault &&
    membersOf(cls.key).some((m) => isTargetNav(m.id)) &&
    fixedNavs(cls).length + picksOf(cls.key).filter(Boolean).length > NAVIGATORS_PER_GROUP;

  const plan = plans.find((p) => p.count === count) ?? plans[0]!;
  const summary = summarizeSuggestion(draft, targets, now);
  // 상자 · 표가 견주는 지금 안 — 고쳤으면 고친 안으로(위의 「지금 편성안」 줄과 같은 숫자)
  const comparePlans = edited
    ? plans.map((p) => (p === plan ? { ...p, suggestion: draft, summary, sameAs: undefined } : p))
    : plans;
  // 크루 diff 시안 — 자동 안과 반 시간이 달라진 크루
  const changes = ui === 'diff' && count !== 'auto' ? crewSlotChanges(plans[0]!.suggestion, draft) : null;

  function regenerate(c: 'auto' | number, list = plans) {
    const found = list.find((p) => p.count === c) ?? list[0]!;
    setCount(found.count);
    setDraft(fromPlans(list, found.count));
    setTouched(false);
    setEdited(false);
    setOnlyIds(null);
  }
  /** 「다시 만들기」 — 명단을 새로 받아 모든 개수를 다시 계산한다 */
  function rebuild() {
    const list = computePlans(review.roster);
    setPlans(list);
    regenerate(count, list);
  }
  /** 상자 · 표에서 고른 개수 — 누른 버튼이 사라지므로 포커스를 반 개수 칸으로 옮기고 알린다 */
  function pickFromCompare(c: 'auto' | number) {
    regenerate(c);
    const p = plans.find((x) => x.count === c);
    if (p) say(`${countLabel(p)} 편성안입니다. ${fitText(p.summary, targets.length)}.`);
    setFocusTarget({ kind: 'count', n: Date.now() });
  }
  function changeReview(next: { ui?: typeof review.ui; roster?: SuggestSampleRoster }) {
    const r = { ...review, ...next };
    if (r.ui === review.ui && r.roster === review.roster) return;
    setReview(r);
    setOnlyIds(null);
    setAnnounce('');
    // 시안만 바꾸면 보던 안 · 고친 내용을 그대로 둔다
    if (r.roster === review.roster) {
      if (step === 'pick' && r.ui !== 'cards') setStep('edit');
      setRepicking(false);
      return;
    }
    const list = computePlans(r.roster);
    setPlans(list);
    regenerate('auto', list);
    setPickCount('auto');
    setRepicking(false);
    setStep(r.ui === 'cards' ? 'pick' : 'edit');
  }
  function patchClass(key: string, patch: Partial<DraftGroup>) {
    setEdited(true);
    setDraft((d) => ({ ...d, groups: d.groups.map((cls) => (cls.key === key ? { ...cls, ...patch } : cls)) }));
  }
  function pickNavigator(key: string, slot: number, crewId: string) {
    setEdited(true);
    setDraft((d) => {
      const picks = [...(d.navigators[key] ?? [])];
      picks[slot] = crewId;
      // 빈 칸은 당긴다 — 앞 칸을 비우면 뒤 칸에서 고른 크루가 앞으로 온다
      return { ...d, navigators: { ...d.navigators, [key]: picks.filter(Boolean) } };
    });
  }
  function moveCrew(id: string, key: string) {
    const crew = byId.get(id);
    const target = draft.groups.find((cls) => cls.key === key);
    const placement = { ...draft.placement };
    if (key === UNASSIGNED) delete placement[id];
    else placement[id] = key;
    // 옮긴 크루를 고른 네비게이터에서 빼고, 네비게이터가 옮겨 온 반은 남은 자리만큼만 고른 것을 둔다
    const navigators = Object.fromEntries(
      Object.entries(draft.navigators).map(([k, picks]) => {
        const kept = picks.filter((p) => p && p !== id);
        const cls = draft.groups.find((c) => c.key === k);
        const room = cls ? Math.max(0, NAVIGATORS_PER_GROUP - fixedNavs(cls, placement).length) : kept.length;
        return [k, kept.slice(0, room)];
      }),
    );
    setDraft((d) => ({ ...d, placement, navigators }));
    setEdited(true);
    const over =
      target && isTargetNav(id) && !target.isDefault && fixedNavs(target, placement).length > NAVIGATORS_PER_GROUP;
    const note = target
      ? `${crew?.name ?? ''} 크루를 ${nameOf(target)}에 배정했습니다.${over ? ` 네비게이터는 ${NAVIGATORS_PER_GROUP}명까지입니다.` : ''}`
      : `${crew?.name ?? ''} 크루를 미배정으로 옮겼습니다.`;
    say(note);
    // 줄이 다른 반으로 다시 그려져 포커스가 사라진다 — 새 자리의 그 크루 칸으로 돌린다
    setFocusTarget({ kind: 'move', id, n: Date.now() });
  }

  // 검증 — 새 반 제목은 비울 수 없고, 이 스터디의 다른 반 · 만들 새 반과 겹칠 수 없다(대소문자 무시). 시각도 비울 수 없다
  function titleError(cls: DraftGroup): string | undefined {
    const title = cls.title.trim();
    if (!title) return '반 제목을 입력해 주세요.';
    const others = [...takenTitles, ...created.filter((c) => c.key !== cls.key).map((c) => c.title)].map((t) =>
      t.trim().toLowerCase(),
    );
    if (others.includes(title.toLowerCase())) return '같은 이름의 반이 있습니다.';
    return undefined;
  }
  const invalid =
    created.some((cls) => titleError(cls) || !cls.time) || (defaultSlot !== undefined && !defaultSlot.time);
  const navOverflow = draft.groups.find(overNavs);

  // 단계가 바뀌면 포커스를 옮긴다 — 확인 단계는 「돌아가기」(묻는 창은 취소 쪽에 먼저 선다, POL-0008), 돌아오면 「적용」
  const lastStep = useRef(step);
  useEffect(() => {
    if (step === 'confirm' && lastStep.current === 'edit') backRef.current?.focus();
    if (step === 'edit' && lastStep.current === 'pick')
      bodyRef.current?.querySelector<HTMLElement>('[data-repick]')?.focus();
    else if (step === 'edit' && lastStep.current !== 'edit') applyRef.current?.focus();
    if (step === 'pick' && lastStep.current === 'edit') {
      bodyRef.current?.querySelector<HTMLElement>('input[name="suggest-plan"]:checked')?.focus();
    }
    lastStep.current = step;
  }, [step]);

  useEffect(() => {
    if (!focusTarget) return;
    const root = bodyRef.current;
    const el =
      focusTarget.kind === 'invalid'
        ? root?.querySelector<HTMLElement>('[aria-invalid="true"]')
        : focusTarget.kind === 'count'
          ? root?.querySelector<HTMLElement>('[data-count-select]')
          : root?.querySelector<HTMLElement>(`[data-move-crew="${focusTarget.id}"]`);
    el?.focus();
  }, [focusTarget]);

  // 고를 수 있는 개수 = 계산해 둔 안의 개수 (groupCountRange)
  const countOptions = [
    { value: 'auto', label: count === 'auto' ? `자동 (${resultCount}개)` : '자동' },
    ...plans.filter((p) => p.count !== 'auto').map((p) => ({ value: String(p.count), label: `${p.count}개` })),
  ];
  const classOptions = [
    ...draft.groups.map((cls) => ({ value: cls.key, label: cls.isDefault ? `${nameOf(cls)} (기본반)` : nameOf(cls) })),
    { value: UNASSIGNED, label: '배정 안 함' },
  ];

  function apply() {
    setStep('applying');
    // TODO(api): 새 반마다 POST /api/admin/studies/{id}/groups { name } → PATCH …/groups/{groupId} { daysOfWeek, startTime, timezone }
    //            시각을 새로 받는 기본반은 PATCH …/groups/{기본반 groupId} { daysOfWeek, startTime, timezone } 만
    //            → PATCH /api/admin/studies/{id}/participants { changes: [{ participantId, groupId, participantRole? }] } 한 번
    //            다시 적용은 이번에 만든 반의 groupId(새 반 key → groupId)로 잇는다
    window.setTimeout(() => {
      onApply({
        newClasses: created.map((cls) => ({
          key: cls.key,
          title: cls.title.trim(),
          days: cls.days,
          time: cls.time,
          zone: cls.zone,
        })),
        moves: Object.fromEntries(Object.entries(draft.placement).filter(([, key]) => key !== defaultClass?.key)),
        navigators: Object.fromEntries(
          Object.entries(draft.navigators)
            .map(([key, picks]) => [key, picks.filter(Boolean)] as const)
            .filter(([, picks]) => picks.length > 0),
        ),
        defaultSchedule: defaultSlot && { days: defaultSlot.days, time: defaultSlot.time, zone: defaultSlot.zone },
      });
    }, 600);
  }

  const crewRow = (c: SuggestCrew, cls: DraftGroup | undefined) => {
    const local = cls ? groupLocalSlot(c, cls, now) : null;
    const status = cls ? groupFitStatus(c, cls, now) : 'fits';
    return (
      <li key={c.id} data-anno='suggest:3-6' className='flex flex-wrap items-center gap-x-3 gap-y-1 py-2'>
        <span className='min-w-0 type-label-lg'>
          {c.name}
          {isTargetNav(c.id) && ' (네비게이터)'}
        </span>
        <span className='type-body-sm text-fg-muted'>
          {local &&
            `현지 ${dayLabel(local.weekday)} ${hhmm(local.hour, local.minute)} ${zoneAbbreviation(local.zone, new Date(local.at))} · `}
          가능 요일 {availableDaysText(c.days) || '-'}
        </span>
        {status !== 'fits' && <Caution anno='suggest:3-7'>{FIT_LABEL[status]}</Caution>}
        {changes?.has(c.id) && <ChangedMark before={changes.get(c.id)!} />}
        <div data-anno='suggest:3-8' className='ml-auto w-44'>
          <Select
            size='sm'
            aria-label={`${c.name} 바꿀 반`}
            data-move-crew={c.id}
            value={draft.placement[c.id] ?? UNASSIGNED}
            onChange={(ev) => moveCrew(c.id, ev.target.value)}
          >
            {classOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </div>
      </li>
    );
  };

  /** 네비게이터 — 지금 네비게이터는 「닉네임 (네비게이터)」, 고르는 칸은 남은 자리까지 하나씩(앞 칸을 고르면 다음 칸). 자리가 없으면 칸을 막는다 */
  const navigatorRow = (cls: DraftGroup, members: SuggestCrew[]) => {
    const fixed = fixedNavs(cls);
    const pickable = members.filter((m) => !isTargetNav(m.id));
    if (fixed.length === 0 && pickable.length === 0) return null;
    const room = Math.max(0, NAVIGATORS_PER_GROUP - fixed.length);
    const picks = picksOf(cls.key);
    const shown = Math.min(room, picks.length + 1);
    const label = `${nameOf(cls)} 네비게이터`;
    return (
      <div data-anno='suggest:3-5' className='mt-2 flex flex-col gap-1'>
        <div className='flex flex-wrap items-center gap-x-3 gap-y-1.5'>
          <span className='type-label-sm text-fg-secondary'>네비게이터</span>
          {fixed.map((name) => (
            <span key={name} className='type-body-sm text-fg'>
              {name} (네비게이터)
            </span>
          ))}
          {pickable.length > 0 &&
            (room === 0 ? (
              <div className='w-36'>
                <Select size='sm' aria-label={label} value='' disabled>
                  <option value=''>{NAVIGATORS_PER_GROUP}명 지정됨</option>
                </Select>
              </div>
            ) : (
              Array.from({ length: shown }, (_, slot) => (
                <div key={slot} className='w-36'>
                  <Select
                    size='sm'
                    aria-label={room > 1 ? `${label} ${slot + 1}` : label}
                    value={picks[slot] ?? ''}
                    onChange={(ev) => pickNavigator(cls.key, slot, ev.target.value)}
                  >
                    <option value=''>고르지 않음</option>
                    {pickable
                      .filter((m) => !picks.some((p, j) => j !== slot && p === m.id))
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                  </Select>
                </div>
              ))
            ))}
        </div>
        {overNavs(cls) && (
          <p className='inline-flex items-center gap-1 type-body-sm text-danger-fg'>
            <TriangleAlert size={14} aria-hidden />
            네비게이터는 {NAVIGATORS_PER_GROUP}명까지입니다.
          </p>
        )}
      </div>
    );
  };

  const footer =
    step === 'pick' ? (
      <div key='pick' className='flex w-full flex-wrap items-center gap-2'>
        {repicking && (
          <Button variant='tertiary' size='md' onClick={() => setStep('edit')}>
            고치던 안으로
          </Button>
        )}
        <span className='ml-auto flex gap-2'>
          <Button variant='secondary' onClick={onClose}>
            취소
          </Button>
          <Button
            onClick={() => {
              // 고치던 안을 그대로 골랐으면 고친 내용을 둔다
              if (!(repicking && pickCount === count)) regenerate(pickCount);
              setRepicking(false);
              setStep('edit');
            }}
          >
            이 안으로 고치기
          </Button>
        </span>
      </div>
    ) : step === 'edit' ? (
      <div key='edit' data-anno='suggest:5' className='flex w-full flex-wrap items-center gap-2'>
        <Button variant='tertiary' size='md' data-anno='suggest:5-1' onClick={rebuild}>
          다시 만들기
        </Button>
        <span className='ml-auto flex gap-2'>
          <Button variant='secondary' onClick={onClose}>
            취소
          </Button>
          <Button
            ref={applyRef}
            data-anno='suggest:5-2'
            disabled={
              sample ||
              (created.length === 0 &&
                moved === 0 &&
                !defaultSlot &&
                Object.values(draft.navigators).every((p) => !p.some(Boolean)))
            }
            onClick={() => {
              setTouched(true);
              if (invalid) setFocusTarget({ kind: 'invalid', n: Date.now() });
              else if (navOverflow) {
                // 넘친 반의 옮겨 온 네비게이터 칸으로 — 그 크루를 다른 반으로 옮겨 풀게 한다
                const mover = membersOf(navOverflow.key).find((m) => isTargetNav(m.id));
                setFocusTarget({ kind: 'move', id: mover?.id, n: Date.now() });
              } else setStep('confirm');
            }}
          >
            적용
          </Button>
        </span>
      </div>
    ) : (
      <div key='confirm' data-anno='suggest:6-1' className='flex w-full justify-end gap-2'>
        <Button ref={backRef} variant='secondary' disabled={step === 'applying'} onClick={() => setStep('edit')}>
          돌아가기
        </Button>
        <Button loading={step === 'applying'} onClick={apply}>
          {step === 'applying' ? '적용하는 중…' : '적용'}
        </Button>
      </div>
    );

  return (
    <Modal
      open={open}
      busy={step === 'applying'}
      onClose={onClose}
      title={step === 'edit' || step === 'pick' ? '반 편성안' : '반 편성안 적용'}
      description={
        step === 'pick'
          ? `편성 대상 ${targets.length}명 · 편성안 고르기`
          : step === 'edit'
            ? `편성 대상 ${targets.length}명`
            : undefined
      }
      size='lg'
      footer={footer}
    >
      <div ref={bodyRef}>
        <p role='status' className='sr-only'>
          {step === 'applying' ? '적용하는 중입니다.' : announce}
        </p>
        {(step === 'edit' || step === 'pick') && (
          <SuggestReviewBar ui={ui} roster={review.roster} onChange={changeReview} />
        )}
        {step === 'pick' ? (
          <div className='flex flex-col gap-3'>
            <PlanPicker
              plans={plans}
              value={pickCount}
              onChange={setPickCount}
              total={targets.length}
              recommended={plan.suggestion.recommended}
            />
            {repicking && edited && (
              <p className='type-body-sm text-fg-muted'>다른 안으로 고치면 고친 내용은 버려집니다.</p>
            )}
          </div>
        ) : step === 'edit' ? (
          <div data-anno='suggest:2' className='flex flex-col gap-4'>
            <div className='flex flex-col gap-2'>
              <div className='flex flex-wrap items-end gap-x-3 gap-y-2'>
                {ui === 'cards' ? (
                  <div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
                    <span className='tnum type-body-sm text-fg'>
                      {count === 'auto' ? `자동 (${resultCount}개)` : `${count}개`} 편성안 ·{' '}
                      {fitText(summary, targets.length)} · {smallText(summary)}
                    </span>
                    <Button
                      variant='tertiary'
                      size='sm'
                      data-repick
                      onClick={() => {
                        setPickCount(count);
                        setRepicking(true);
                        setStep('pick');
                      }}
                    >
                      편성안 다시 고르기
                    </Button>
                  </div>
                ) : (
                  <div data-anno='suggest:2-1' className='w-44'>
                    <Select
                      size='sm'
                      label='반 개수'
                      data-count-select
                      aria-describedby={ui === 'summary' || ui === 'diff' ? summaryId : undefined}
                      value={String(count)}
                      onChange={(ev) => regenerate(ev.target.value === 'auto' ? 'auto' : Number(ev.target.value))}
                    >
                      {countOptions.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
                <span className='tnum pb-2 type-body-sm text-fg-muted'>권장 {draft.recommended}개</span>
                <span data-anno='suggest:2-2' className='pb-1.5'>
                  <HelpPopover label='편성 기준 설명'>
                    {AVAILABILITY_ASSUMPTION} 편성안은 크루 현지 새벽(0~{NIGHT_END_HOUR}시)을 제외합니다. 반 시간대는{' '}
                    {zones.map(zoneSymbol).join(' · ')}입니다. 권장 개수는 기존 반 크루까지 세어 {MIN_GROUP_SIZE}명당
                    1개입니다.
                    {existing.length > 0 &&
                      ` 반 개수에는 시각이 정해진 기본반 · 기존 반 ${existing.length}개가 포함됩니다.`}
                    {defaultClass?.setsSchedule && ' 기본반은 시각이 없어 주에서 가장 이른 반을 맡습니다.'}
                  </HelpPopover>
                </span>
              </div>
              {(ui === 'summary' || ui === 'diff') && (
                <p id={summaryId} className='tnum type-body-sm text-fg-secondary'>
                  지금 편성안 · {fitText(summary, targets.length)} · {smallText(summary)}
                </p>
              )}
              {changes && (changes.size > 0 || onlyIds) && (
                <div className='flex flex-wrap items-center gap-x-4 gap-y-1'>
                  <span className='tnum type-body-sm text-fg-secondary'>
                    {countLabel(plans[0]!)}에서 반 시간이 바뀐 크루 {changes.size}명
                  </span>
                  <Checkbox
                    label='바뀐 크루만 보기'
                    checked={onlyIds !== null}
                    onChange={(ev) => setOnlyIds(ev.target.checked ? new Set(changes.keys()) : null)}
                  />
                </div>
              )}
            </div>
            {(ui === 'summary' || ui === 'diff') && (
              <OtherCountsBox
                plans={comparePlans}
                current={count}
                total={targets.length}
                edited={edited}
                onPick={pickFromCompare}
              />
            )}
            {ui === 'table' && (
              <CompareTable plans={comparePlans} current={count} edited={edited} onPick={pickFromCompare} />
            )}

            {draft.groups.length === 0 ? (
              <p className='type-body-md text-fg-secondary'>
                참여 가능 요일을 고른 크루가 없어 편성안을 만들 수 없습니다.
              </p>
            ) : (
              <ul data-anno='suggest:3' className='flex flex-col gap-3'>
                {draft.groups.map((cls) => {
                  const members = membersOf(cls.key);
                  const isNew = !cls.existingId;
                  // 새 반과 시각을 새로 받는 기본반은 요일 · 시각 · 시간대를 고친다
                  const editSlot = isNew || cls.setsSchedule;
                  const n = newIndex(cls.key);
                  const slotName = isNew ? `새 반 ${n}` : cls.title;
                  const size = sizeOf(cls);
                  const titleErr = touched && isNew && members.length > 0 ? titleError(cls) : undefined;
                  const timeErr =
                    touched && editSlot && members.length > 0 && !cls.time ? '시각을 입력해 주세요.' : undefined;
                  return (
                    <li key={cls.key} className='card px-4 py-3'>
                      <div className='flex flex-wrap items-start gap-x-3 gap-y-2'>
                        <span data-anno='suggest:3-1' className='pt-1.5'>
                          <Badge tone='neutral'>{isNew ? '새 반' : cls.isDefault ? '기본반' : '기존 반'}</Badge>
                        </span>
                        {isNew ? (
                          <div data-anno='suggest:3-2' className='w-40'>
                            <Input
                              size='sm'
                              aria-label={`새 반 ${n} 제목`}
                              value={cls.title}
                              maxLength={CLASS_TITLE_MAX}
                              error={titleErr}
                              onChange={(ev) => patchClass(cls.key, { title: ev.target.value })}
                            />
                          </div>
                        ) : (
                          <span className='pt-1.5 type-label-lg'>{cls.title}</span>
                        )}
                        {editSlot ? (
                          <div data-anno='suggest:3-3' className='flex flex-wrap items-start gap-1.5'>
                            <div className='w-20'>
                              <Select
                                size='sm'
                                aria-label={`${slotName} 요일`}
                                value={String(cls.days[0] ?? 0)}
                                onChange={(ev) => {
                                  const day = Number(ev.target.value);
                                  const wasDefault =
                                    cls.time === SUGGEST_DEFAULT_TIME.weekday ||
                                    cls.time === SUGGEST_DEFAULT_TIME.weekend;
                                  // 기본 시각을 그대로 두었으면 평일 ↔ 주말을 바꿀 때 기본 시각도 따라간다
                                  patchClass(cls.key, {
                                    days: [day],
                                    ...(wasDefault
                                      ? { time: day >= 5 ? SUGGEST_DEFAULT_TIME.weekend : SUGGEST_DEFAULT_TIME.weekday }
                                      : {}),
                                  });
                                }}
                              >
                                {DAY_OPTIONS.map((o) => (
                                  <option key={o.value} value={o.value}>
                                    {o.label}
                                  </option>
                                ))}
                              </Select>
                            </div>
                            <div className='w-28'>
                              <TimePicker
                                size='sm'
                                aria-label={`${slotName} 시각`}
                                value={cls.time}
                                error={timeErr}
                                onChange={(time) => patchClass(cls.key, { time })}
                              />
                            </div>
                            <div className='w-28'>
                              <Select
                                size='sm'
                                aria-label={`${slotName} 반 시간대`}
                                value={cls.zone}
                                onChange={(ev) => patchClass(cls.key, { zone: ev.target.value })}
                              >
                                {[...new Set([...zones, cls.zone])].map((z) => (
                                  <option key={z} value={z}>
                                    {zoneSymbol(z)}
                                  </option>
                                ))}
                              </Select>
                            </div>
                          </div>
                        ) : (
                          <span data-anno='suggest:3-3' className='pt-1.5 type-body-sm text-fg-secondary'>
                            {slotText(cls)}
                          </span>
                        )}
                        <span
                          data-anno='suggest:3-4'
                          className='tnum ml-auto inline-flex flex-wrap items-center gap-x-2 pt-1.5 type-body-sm text-fg-secondary'
                        >
                          {size}명{cls.baseCount > 0 && ` (기존 ${cls.baseCount} + 새로 ${members.length})`}
                          {isNew && members.length === 0 && ' (만들지 않음)'}
                          {cls.setsSchedule && members.length === 0 && ' (시각 정하지 않음)'}
                          {size > 0 && size < MIN_GROUP_SIZE && <Caution>{`${MIN_GROUP_SIZE}명 미만`}</Caution>}
                        </span>
                      </div>
                      {navigatorRow(cls, members)}
                      {members.length > 0 && (
                        <ul className='mt-1 divide-y divide-border'>
                          {members.filter((c) => !onlyIds || onlyIds.has(c.id)).map((c) => crewRow(c, cls))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {unplaced.length > 0 && (
              <section data-anno='suggest:4' className='card px-4 py-3'>
                <h3 className='type-label-lg'>
                  미배정 <span className='tnum'>{unplaced.length}명</span>{' '}
                  <span className='type-body-sm text-fg-muted'>(기본반에 남음)</span>
                </h3>
                <ul className='mt-1 divide-y divide-border'>
                  {unplaced.map((c) => (
                    <li key={c.id} className='flex flex-wrap items-center gap-x-3 gap-y-1 py-2'>
                      <span className='type-label-lg'>
                        {c.name}
                        {isTargetNav(c.id) && ' (네비게이터)'}
                      </span>
                      <span className='type-body-sm text-fg-muted'>{reasonOf(c.id)}</span>
                      {changes?.has(c.id) && <ChangedMark before={changes.get(c.id)!} />}
                      <div className='ml-auto w-44'>
                        <Select
                          size='sm'
                          aria-label={`${c.name} 바꿀 반`}
                          data-move-crew={c.id}
                          value={UNASSIGNED}
                          onChange={(ev) => moveCrew(c.id, ev.target.value)}
                        >
                          {classOptions.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </Select>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        ) : (
          <ul data-anno='suggest:6' className='flex flex-col gap-1'>
            {draft.groups
              .filter((cls) => membersOf(cls.key).length > 0)
              .map((cls) => {
                const navs = [
                  ...fixedNavs(cls),
                  ...picksOf(cls.key)
                    .filter(Boolean)
                    .map((id) => byId.get(id)?.name ?? ''),
                ];
                const n = membersOf(cls.key).length;
                return (
                  <li key={cls.key} className='type-body-sm text-fg'>
                    {nameOf(cls)} · {slotText(cls)} ·{' '}
                    {cls.isDefault ? `남는 크루 ${n}명` : cls.existingId ? `새로 ${n}명` : `${n}명`}
                    {navs.length > 0 && ` · 네비게이터 ${navs.join(' · ')}`}
                  </li>
                );
              })}
            {unplaced.length > 0 && (
              <li className='type-body-sm text-fg'>미배정 {unplaced.length}명 (기본반에 남음)</li>
            )}
            {defaultSlot && (unscheduledDefault?.meetingCount ?? 0) > 0 && (
              <li className='type-body-sm text-fg-muted'>
                {defaultSlot.title}에 이미 있는 회차 {unscheduledDefault?.meetingCount}개는 옮기지 않습니다. 시각을
                맞추려면 일정 탭에서 고쳐 주세요.
              </li>
            )}
          </ul>
        )}
      </div>
    </Modal>
  );
}

/** 크루 diff 시안 — 자동 안과 반 시간이 달라진 크루 표시. 아이콘과 글자를 함께 써 색에만 기대지 않는다 */
function ChangedMark({ before }: { before: string }) {
  return (
    <span className='inline-flex items-center gap-1 type-label-sm text-info-fg'>
      <ArrowRightLeft size={14} aria-hidden />
      바뀜 · 전 {before}
    </span>
  );
}
