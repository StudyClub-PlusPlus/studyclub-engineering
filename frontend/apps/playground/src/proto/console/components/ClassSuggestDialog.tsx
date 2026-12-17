'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import { CompareTable, countLabel, fitText } from '@console/components/ClassSuggestCompare';
import { CLASS_TITLE_MAX } from '@console/lib/classes';
import { zoneAbbreviation, zoneSymbol } from '@core/lib/schedule-timezone';
import { Badge, Button, HelpPopover, Input, Modal, Select, TimePicker } from '@studyclub/ui';
import {
  AVAILABILITY_ASSUMPTION,
  MIN_GROUP_SIZE,
  NAVIGATORS_PER_GROUP,
  NIGHT_END_HOUR,
  RECOMMEND_LIMITS,
  SUGGEST_DEFAULT_TIME,
  WEEKDAY_KEYS,
  WEEKDAY_LABELS_KO,
  availableDaysText,
  groupFitStatus,
  groupLocalSlot,
  meetsRecommendLimits,
  recommendedAfterEdit,
  recommendedPlan,
  replacesPresetDays,
  suggestGroupsByCount,
  summarizeSuggestion,
  withEditedPlan,
  type CountPlan,
  type DraftGroup,
  type ExistingGroup,
  type GroupSuggestion,
  type PresetDays,
  type SuggestCrew,
  type UnassignedReason,
  type UnscheduledGroup,
} from '@studyclub/utils';
import { TriangleAlert } from 'lucide-react';

/** 적용할 편성 — 부모가 반을 만들고(새 반), 크루를 옮기고, 네비게이터를 지정한다. 요일은 0 = 월 … 6 = 일 */
export type SuggestPlan = {
  newClasses: { key: string; title: string; days: number[]; time: string; zone: string }[];
  /** 크루 id → 반 key (새 반 key 또는 `existing-{id}`). 기본반에 남는 크루는 들지 않는다 */
  moves: Record<string, string>;
  /** 반 key → 이번에 고른 네비게이터 크루 id. 이미 네비게이터인 크루는 들지 않는다 */
  navigators: Record<string, string[]>;
  /** 시각이 없던 기본반에 저장할 반별 스터디 시간 — 기본반이 편성안의 반을 맡고 남는 크루가 있을 때만 */
  defaultSchedule?: { days: number[]; time: string; zone: string };
  /** 시간이 없던 기존 반에 저장할 반별 스터디 시간 — 편성안이 그 반 크루로 시간을 골랐을 때 */
  existingSchedules?: { classId: string; days: number[]; time: string; zone: string }[];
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
 * 계산은 `suggestGroupsByCount`(규칙만) — 창을 열 때 모든 반 개수의 안을 계산해 두고 추천 안(`recommendedPlan`)으로 연다.
 * 반 개수 표(2-1)에서 다른 개수와 견주어 바꾼다. 적용 전까지 아무것도 저장하지 않는다.
 */
export function ClassSuggestDialog({
  open,
  onClose,
  targets,
  targetNavigators,
  existing,
  takenTitles,
  zones,
  unscheduledDefault,
  unscheduledExisting = [],
  emptyUnscheduled = [],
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
  unscheduledDefault?: { id: string; title: string; meetingCount: number; presetDays?: PresetDays };
  /** 반별 스터디 시간이 없고 크루가 있는 다른 반 — 그 크루는 두고 편성안이 시간을 고른다 */
  unscheduledExisting?: UnscheduledGroup[];
  /** 시간도 크루도 없는 반의 이름 — 편성에 쓰지 않는다 */
  emptyUnscheduled?: string[];
  onApply: (plan: SuggestPlan) => void;
}) {
  const now = useMemo(() => new Date(), []);
  // TODO(api): 창을 열 때 GET …/participants 로 명단을 받아 모든 반 개수의 안을 계산한다(못 받으면 「다시 불러오기」).
  //            반 개수를 바꾸면(표 「이 안으로」 · 다른 개수 칸) 계산해 둔 안을 꺼낸다 — 표에 적힌 숫자와 바뀐 편성안이 늘 같다
  const computePlans = (): CountPlan[] =>
    suggestGroupsByCount({
      crew: targets,
      zones,
      existing,
      takenTitles,
      now,
      unscheduledDefault,
      unscheduledExisting,
    }).plans;
  const [plans] = useState<CountPlan[]>(computePlans);
  // 추천 안 — 창을 열 때 골라 둔다
  const recommendedOne = useMemo(() => recommendedPlan(plans), [plans]);
  const recommended = recommendedOne.count;
  const draftOf = (p: CountPlan): Draft => ({ ...p.suggestion, navigators: {} });
  const [count, setCount] = useState<'auto' | number>(recommended);
  const [draft, setDraft] = useState<Draft>(() => draftOf(recommendedOne));
  const [step, setStep] = useState<'edit' | 'confirm' | 'applying'>('edit');
  const [touched, setTouched] = useState(false);
  // 캡틴이 편성안을 고쳤는지 — 개수를 바꾸면 버려진다고 알린다
  const [edited, setEdited] = useState(false);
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
  // 시간이 없던 기존 반 중 편성안이 그 반 크루로 시간을 고른 반 — 적용하면 그 반에 시간을 저장한다
  const timedManual = draft.groups.filter((cls) => cls.unscheduled && cls.setsSchedule);
  // 일정 탭에서 시각 없이 정해 둔 요일이 편성안 시간으로 바뀌는 반 — 적용하면 그 요일이 지워지므로 적용 확인에 알린다
  const replacedPresets = [
    ...(defaultSlot ? [{ cls: defaultSlot, preset: unscheduledDefault?.presetDays }] : []),
    ...timedManual.map((cls) => ({
      cls,
      preset: unscheduledExisting.find((u) => u.id === cls.existingId)?.presetDays,
    })),
  ].flatMap(({ cls, preset }) => (preset && replacesPresetDays(preset, cls) ? [{ cls, preset }] : []));
  /** 손으로 나눈 반의 크루(편성 대상 아님) */
  const manualMembers = (cls: DraftGroup) => unscheduledExisting.find((u) => u.id === cls.existingId)?.members ?? [];

  /** 지금 그 반의 네비게이터 닉네임 — 기존 반의 다른 네비게이터와, 이 반에 든 편성 대상 네비게이터(옮기면 역할이 따라간다) */
  const fixedNavs = (cls: DraftGroup, placement = draft.placement) => [
    ...(existing.find((e) => e.id === cls.existingId)?.navigators ??
      unscheduledExisting.find((u) => u.id === cls.existingId)?.navigators ??
      []),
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

  const summary = summarizeSuggestion(draft, targets, now);
  // 반 개수 표가 견주는 지금 안 — 고쳤으면 고친 안으로. 추천 줄도 고친 안을 비켜 선다
  const comparePlans = edited ? withEditedPlan(plans, count, draft, summary) : plans;
  const recommendedRow = edited ? recommendedAfterEdit(plans, recommended, count) : recommended;

  function regenerate(c: 'auto' | number) {
    const found = plans.find((p) => p.count === c);
    if (!found) return;
    setCount(found.count);
    setDraft(draftOf(found));
    setTouched(false);
    setEdited(false);
  }
  /** 표에서 고른 개수 — 누른 버튼이 사라지므로 포커스를 다른 개수 칸으로 옮기고 알린다 */
  function pickFromCompare(c: 'auto' | number) {
    regenerate(c);
    const p = plans.find((x) => x.count === c);
    if (p) say(`${countLabel(p)} 편성안입니다. ${fitText(p.summary, targets.length)}.`);
    setFocusTarget({ kind: 'count', n: Date.now() });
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
    if (!title) return '반 제목을 입력하세요.';
    const others = [...takenTitles, ...created.filter((c) => c.key !== cls.key).map((c) => c.title)].map((t) =>
      t.trim().toLowerCase(),
    );
    if (others.includes(title.toLowerCase())) return '같은 이름의 반이 있습니다.';
    return undefined;
  }
  const invalid =
    created.some((cls) => titleError(cls) || !cls.time) ||
    (defaultSlot !== undefined && !defaultSlot.time) ||
    timedManual.some((cls) => !cls.time);
  const navOverflow = draft.groups.find(overNavs);

  // 단계가 바뀌면 포커스를 옮긴다 — 확인 단계는 「돌아가기」(묻는 창은 취소 쪽에 먼저 선다, POL-0008), 돌아오면 「적용」
  const lastStep = useRef(step);
  useEffect(() => {
    if (step === 'confirm' && lastStep.current === 'edit') backRef.current?.focus();
    if (step === 'edit' && lastStep.current !== 'edit') applyRef.current?.focus();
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

  // 다른 개수 칸(2-3) — 계산해 둔 개수 (groupCountRange). 자동 안이면 비워 둔다
  const countOptions = plans
    .filter((p) => p.count !== 'auto')
    .map((p) => ({ value: String(p.count), label: `${p.count}개` }));
  // 시간 없이 남은 기존 반으로는 옮기지 않는다 — 시간이 맞는지 볼 수 없다
  const classOptions = [
    ...draft.groups
      .filter((cls) => !(cls.unscheduled && !cls.setsSchedule))
      .map((cls) => ({ value: cls.key, label: cls.isDefault ? `${nameOf(cls)} (기본반)` : nameOf(cls) })),
    { value: UNASSIGNED, label: '배정 안 함' },
  ];

  function apply() {
    setStep('applying');
    // TODO(api): 새 반마다 POST /api/admin/studies/{id}/groups { name } → PATCH …/groups/{groupId} { daysOfWeek, startTime, timezone }
    //            시각을 새로 받는 기본반 · 시간이 없던 기존 반은 PATCH …/groups/{groupId} { daysOfWeek, startTime, timezone } 만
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
        existingSchedules: timedManual.map((cls) => ({
          classId: cls.existingId!,
          days: cls.days,
          time: cls.time,
          zone: cls.zone,
        })),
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
    step === 'edit' ? (
      <div key='edit' data-anno='suggest:5' className='flex w-full flex-wrap items-center gap-2'>
        <span className='ml-auto flex gap-2'>
          <Button variant='secondary' onClick={onClose}>
            취소
          </Button>
          <Button
            ref={applyRef}
            data-anno='suggest:5-2'
            disabled={
              created.length === 0 &&
              moved === 0 &&
              !defaultSlot &&
              timedManual.length === 0 &&
              Object.values(draft.navigators).every((p) => !p.some(Boolean))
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
      title={step === 'edit' ? '반 편성안' : '반 편성안 적용'}
      description={step === 'edit' ? `편성 대상 ${targets.length}명` : undefined}
      size='lg'
      footer={footer}
    >
      <div ref={bodyRef}>
        <p role='status' className='sr-only'>
          {step === 'applying' ? '적용하는 중입니다.' : announce}
        </p>
        {step === 'edit' ? (
          <div data-anno='suggest:2' className='flex flex-col gap-4'>
            {draft.groups.length > 0 && (
              <CompareTable
                plans={comparePlans}
                current={count}
                recommended={recommendedRow}
                edited={edited}
                onPick={pickFromCompare}
                help={
                  <span data-anno='suggest:2-2' className='inline-flex'>
                    <HelpPopover label='편성 기준 설명'>
                      {AVAILABILITY_ASSUMPTION} 편성안은 크루 현지 새벽(0~{NIGHT_END_HOUR}시)을 제외합니다. 반 시간대는{' '}
                      {zones.map(zoneSymbol).join(' · ')}입니다. 추천 안은 {MIN_GROUP_SIZE}명 미만 반이{' '}
                      {RECOMMEND_LIMITS.minSmallSize}명 반 {RECOMMEND_LIMITS.maxSmall}개까지인 안 중 시간이 맞는 크루가
                      가장 많은 안입니다.
                      {recommendedOne &&
                        !meetsRecommendLimits(recommendedOne) &&
                        ' 이번 명단에는 그런 안이 없어, 시간이 안 맞는 크루와 5명에 모자란 인원을 합해 가장 적은 안을 추천합니다.'}
                      {existing.length > 0 &&
                        ` 반 개수에는 시각이 정해진 기본반 · 기존 반 ${existing.length}개가 포함됩니다.`}
                      {unscheduledExisting.length > 0 &&
                        ` 반별 스터디 시간이 없는 기존 반 ${unscheduledExisting.length}개도 반 개수에 들고, 그 반 크루는 옮기지 않으며 그 크루의 가능 시간으로 반 시간을 정합니다.`}
                      {(existing.some((e) => !e.isDefault) || unscheduledExisting.length > 0) &&
                        ` 편성 대상이 들지 않는 기존 반은 ${MIN_GROUP_SIZE}명 미만 반에 세지 않습니다.`}
                      {emptyUnscheduled.length > 0 &&
                        ` 크루도 반별 스터디 시간도 없는 반(${emptyUnscheduled.join(' · ')})은 편성에 쓰지 않습니다.`}
                      {defaultClass?.setsSchedule && ' 기본반은 시각이 없어 주에서 가장 이른 반을 맡습니다.'}
                      {' 반 개수 표에는 지금 안 · 추천 안 말고는 다른 개수보다 나은 점이 있는 개수만 보입니다.'}
                    </HelpPopover>
                  </span>
                }
                picker={
                  <div data-anno='suggest:2-3' className='w-36'>
                    <Select
                      size='sm'
                      aria-label='다른 반 개수'
                      data-count-select
                      value={count === 'auto' ? '' : String(count)}
                      onChange={(ev) => regenerate(Number(ev.target.value))}
                    >
                      <option value='' disabled>
                        다른 개수
                      </option>
                      {countOptions.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                }
              />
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
                  const timeErr = touched && editSlot && size > 0 && !cls.time ? '시각을 입력하세요.' : undefined;
                  const own = cls.unscheduled ? manualMembers(cls) : [];
                  const ownFit = own.filter((c) => groupFitStatus(c, cls, now) === 'fits').length;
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
                            {cls.time ? slotText(cls) : '반별 스터디 시간 없음'}
                          </span>
                        )}
                        <span
                          data-anno='suggest:3-4'
                          className='tnum ml-auto inline-flex flex-wrap items-center gap-x-2 pt-1.5 type-body-sm text-fg-secondary'
                        >
                          {size}명
                          {cls.baseCount > 0 &&
                            members.length > 0 &&
                            ` (기존 ${cls.baseCount} + 새로 ${members.length})`}
                          {isNew && members.length === 0 && ' (만들지 않음)'}
                          {cls.setsSchedule && size === 0 && ' (시각 정하지 않음)'}
                          {size > 0 && size < MIN_GROUP_SIZE && <Caution>{`${MIN_GROUP_SIZE}명 미만`}</Caution>}
                        </span>
                      </div>
                      {cls.unscheduled && (
                        <p data-anno='suggest:3-9' className='mt-1 type-body-sm text-fg-muted'>
                          {cls.setsSchedule
                            ? `반별 스터디 시간이 없던 반이라 이 반 크루의 가능 시간으로 정했습니다. 기존 크루 ${own.length}명 중 ${ownFit}명이 이 시간에 맞습니다.`
                            : '이 반 크루에게 맞는 시간이 없어 반별 스터디 시간을 정하지 않습니다. 일정 탭에서 정하세요.'}
                        </p>
                      )}
                      {cls.existingId &&
                        !cls.isDefault &&
                        cls.time &&
                        members.length === 0 &&
                        size > 0 &&
                        size < MIN_GROUP_SIZE &&
                        // 맞는 편성 대상이 다른 반으로 갔으면 「들어갈 크루가 없다」가 아니다
                        !targets.some((c) => groupFitStatus(c, cls, now) === 'fits') && (
                          <p data-anno='suggest:3-9' className='mt-1 type-body-sm text-fg-muted'>
                            편성 대상 중 이 반에 들어갈 크루가 없어 {size}명 반으로 남습니다. 이 반 크루를 기본반으로
                            옮기고 다시 만들면 다른 반에 넣을 수 있습니다.
                          </p>
                        )}
                      {navigatorRow(cls, members)}
                      {members.length > 0 && (
                        <ul className='mt-1 divide-y divide-border'>{members.map((c) => crewRow(c, cls))}</ul>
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
          <div data-anno='suggest:6' className='flex flex-col gap-3'>
            {/* 묻는 말을 먼저, 알아야 할 사실을 뒤에 (POL-0011 §3.3) — 회차를 만들지 않는다는 것은 적용 전에 안다 */}
            <p className='type-body-md text-fg'>이 편성안을 적용하시겠습니까? 회차는 만들지 않습니다.</p>
            <ul className='flex flex-col gap-1'>
              {draft.groups
                .filter((cls) => membersOf(cls.key).length > 0 || (cls.unscheduled && cls.setsSchedule))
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
                      {cls.unscheduled && ' · 반별 스터디 시간 저장'}
                      {navs.length > 0 && ` · 네비게이터 ${navs.join(' · ')}`}
                    </li>
                  );
                })}
              {unplaced.length > 0 && (
                <li className='type-body-sm text-fg'>미배정 {unplaced.length}명 (기본반에 남음)</li>
              )}
              {replacedPresets.map(({ cls, preset }) => (
                <li key={`preset-${cls.key}`} className='type-body-sm text-fg-muted'>
                  {nameOf(cls)}에 정해 둔 요일(매주 {preset.days.map(dayLabel).join(' · ')} {zoneSymbol(preset.zone)})은
                  편성안 시간으로 바뀝니다.
                </li>
              ))}
              {defaultSlot && (unscheduledDefault?.meetingCount ?? 0) > 0 && (
                <li className='type-body-sm text-fg-muted'>
                  {defaultSlot.title}에 이미 있는 회차 {unscheduledDefault?.meetingCount}개는 옮기지 않습니다. 시각을
                  맞추려면 일정 탭에서 고치세요.
                </li>
              )}
              {timedManual.length > 0 && (
                <li className='type-body-sm text-fg-muted'>
                  {timedManual.map((cls) => cls.title).join(' · ')}에 이미 회차가 있으면 옮기지 않습니다. 시각을
                  맞추려면 일정 탭에서 고치세요.
                </li>
              )}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}
