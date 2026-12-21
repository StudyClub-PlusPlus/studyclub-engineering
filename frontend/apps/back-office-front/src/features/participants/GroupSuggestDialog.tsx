'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Badge, Button, ButtonLink, HelpPopover, Input, Modal, Select, TimePicker, toast } from '@studyclub/ui';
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
  groupZones,
  instantZoneLabel,
  meetsRecommendLimits,
  recommendedAfterEdit,
  recommendedPlan,
  replacesPresetDays,
  suggestGroupsByCount,
  summarizeSuggestion,
  withEditedPlan,
  zoneSymbol,
  type CountPlan,
  type DraftGroup,
  type GroupSuggestion,
  type SuggestCrew,
  type UnassignedReason,
} from '@studyclub/utils';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { TriangleAlert } from 'lucide-react';

import { GROUP_NAME_MAX } from '@/features/participants/form-schema';
import {
  SuggestApplyError,
  applySuggestPlan,
  emptyProgress,
  removeUntimedGroups,
  suggestInput,
  type SuggestPlan,
} from '@/features/participants/group-suggest';
import { CompareTable, countLabel, fitText } from '@/features/participants/GroupSuggestCompare';
import { participantKeys } from '@/features/participants/queries';
import { participants } from '@/features/participants/repository';
import type { ParticipantsResponse } from '@/features/participants/types';
import scheduleRepository from '@/features/schedule/repository';
import { studyKeys } from '@/features/studies/queries';
import { studyDetail } from '@/features/studies/repository';
import { ApiError } from '@/lib/http';
import { useDisplayTimeZone } from '@/lib/use-display-timezone';

const UNASSIGNED = '';
/** 「일정 탭으로」 링크를 실은 완료 토스트는 기본보다 오래 둔다 */
const TOAST_WITH_LINK_MS = 10_000;
const DAY_OPTIONS = WEEKDAY_KEYS.map((k, i) => ({ value: String(i), label: WEEKDAY_LABELS_KO[k] }));
const REASON: Record<UnassignedReason, string> = { noDays: '참여 가능 요일 없음', noGroup: '배정할 반 없음' };
const FIT_LABEL = {
  unreachable: '시간 확인 필요',
  otherDay: '가능 요일 아님',
  outsideHours: '가능 시간 밖',
} as const;

const FAIL_PARTIAL =
  '적용하지 못했습니다. 만든 반은 반 목록에 남아 있습니다. 다시 적용하면 남은 단계부터 이어서 진행합니다.';
const FAIL_TIMED =
  '적용하지 못했습니다. 저장한 반별 스터디 시간은 남아 있습니다. 다시 적용하면 남은 단계부터 이어서 진행합니다.';
const FAIL_ROSTER = '명단이 바뀌었습니다. 다시 불러와 바뀐 명단으로 편성안을 만드세요.';
const FAIL_OTHER = '적용하지 못했습니다. 다시 시도하세요.';

const dayLabel = (day: number) => WEEKDAY_LABELS_KO[WEEKDAY_KEYS[day]!];
const hhmm = (hour: number, minute: number) => `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

/** 「매주 월 20:00 KST」 */
export function slotText(group: Pick<DraftGroup, 'days' | 'time' | 'zone'>) {
  return `매주 ${group.days.map(dayLabel).join(' · ')} ${group.time} ${zoneSymbol(group.zone)}`;
}

/** 주의 표시 — 「가능 요일 아님」 · 「5명 미만」처럼 아이콘과 짧은 문구. 색만으로 알리지 않는다 */
function Caution({ children }: { children: string }) {
  return (
    <span className='inline-flex items-center gap-1 type-label-sm text-warning-fg'>
      <TriangleAlert size={14} aria-hidden />
      {children}
    </span>
  );
}

/** 편성안 + 반마다 이번에 고른 네비게이터(빈 값 = 고르지 않음) */
type Draft = GroupSuggestion & { navigators: Record<string, string[]> };

/** 창을 열 때 · 다시 불러올 때 받은 명단과 그때 계산한 편성 입력 */
type Snapshot = {
  data: ParticipantsResponse;
  input: ReturnType<typeof suggestInput>;
  zones: string[];
  /** 자동과 고를 수 있는 반 개수마다의 편성안 — 반 개수를 바꾸면 여기서 꺼낸다 */
  plans: CountPlan[];
  /** 시각이 없는 기본반에 이미 있는 회차 수 — 적용해도 옮기지 않아서 적용 확인에서 알린다. 못 읽었으면 null(수 없이 알린다) */
  meetingCount: number | null;
};

/**
 * 반 편성안 — 기본반에 남은 크루를 참여 가능 요일로 나눈 안을 보고, 고친 뒤 적용한다 (captain-suggest-classes PRD §2).
 * 계산은 `suggestGroupsByCount`(규칙만). 창을 열 때 명단을 받아 모든 반 개수의 안을 계산해 두고 추천 안(`recommendedPlan`)으로 연다.
 * 반 개수를 바꾸면 계산해 둔 안을 꺼낸다 — 반 개수 표에 적힌 숫자와 바뀐 편성안이 늘 같다. 적용 전까지 아무것도 저장하지 않는다.
 * 명단은 못 받았을 때 · 적용이 명단 변경으로 거절됐을 때 「다시 불러오기」로 다시 받는다. 부모는 열 때만 그린다 — 그릴 때 명단을 받는다.
 */
export function GroupSuggestDialog({ studyId, onClose }: { studyId: number; onClose: () => void }) {
  const client = useQueryClient();
  // 표시 시간대는 상세 캐시 key 에만 쓴다. 다른 탭에서 바뀌어도 고치던 편성안을 다시 만들지 않게 연 때의 값을 ref 로 둔다
  const displayZone = useDisplayTimeZone();
  const zone = useRef(displayZone);
  const now = useMemo(() => new Date(), []);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [loadState, setLoadState] = useState<'loading' | 'error' | 'ready'>('loading');
  const [count, setCount] = useState<'auto' | number>('auto');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [step, setStep] = useState<'edit' | 'confirm'>('edit');
  const [touched, setTouched] = useState(false);
  // 캡틴이 편성안을 고쳤는지 — 반 개수를 바꾸면 버려진다고 알린다
  const [edited, setEdited] = useState(false);
  // 스크린리더에 알릴 말 — 크루를 옮겼을 때 · 반 개수 표에서 개수를 골랐을 때
  const [announce, setAnnounce] = useState('');
  // 같은 말을 다시 알릴 때도 내용이 바뀌어야 스크린리더가 읽는다 — 끝의 빈칸을 번갈아 붙인다
  const say = (text: string) => setAnnounce((prev) => (prev === text ? `${text}\u00a0` : text));
  const [failure, setFailure] = useState<string | null>(null);
  // 서버가 같은 이름이라고 거절한 제목 — 그 반 제목 칸에 「같은 이름의 반이 있습니다.」
  const [rejectedTitles, setRejectedTitles] = useState<string[]>([]);
  const progress = useRef(emptyProgress());
  const loadSeq = useRef(0);

  const bodyRef = useRef<HTMLDivElement>(null);
  const applyRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const [focusTarget, setFocusTarget] = useState<{
    kind: 'invalid' | 'move' | 'count' | 'reload';
    id?: string;
    n: number;
  } | null>(null);

  /**
   * 명단을 새로 받아 모든 반 개수의 편성안을 계산하고 `c` 개수의 안을 연다. `c` 가 없으면 추천 안.
   * `refocus` — 누른 버튼이 사라지므로 끝나면 포커스를 다른 개수 칸(실패면 「다시 불러오기」)으로 옮긴다. 창을 열 때는 옮기지 않는다
   */
  const load = useCallback(
    async (c?: 'auto' | number, refocus = false) => {
      const seq = ++loadSeq.current;
      setLoadState('loading');
      try {
        // 적용이 멈춘 뒤 다시 받으면 — 시간 저장 전에 멈춘 새 반은 크루도 시간도 없이 남으므로 먼저 지운다
        await removeUntimedGroups(studyId, progress.current);
        const [data, detail] = await Promise.all([
          client.fetchQuery({
            queryKey: participantKeys.list(studyId),
            queryFn: ({ signal }) => participants(studyId, signal),
            staleTime: 0,
          }),
          // useStudyDetail 과 같은 key — 모집 지역(반 시간대 후보)은 상세에서 읽는다. 못 읽으면 크루 시간대로 고른다
          client
            .ensureQueryData({
              queryKey: [...studyKeys.detail(studyId), zone.current],
              queryFn: () => studyDetail(studyId),
            })
            .catch(() => null),
        ]);
        if (!data) throw new Error('forbidden');
        const input = suggestInput(data);
        // 회차 수는 적용 확인의 안내 한 줄에만 쓴다 — 못 읽어도 편성안은 연다
        const meetingCount =
          input.unscheduledDefault && input.defaultGroup
            ? await scheduleRepository
                .fetchMeetings(studyId, input.defaultGroup.groupId)
                .then((res) => res.meetings.length)
                .catch(() => null)
            : 0;
        if (seq !== loadSeq.current) return;
        const zones = groupZones(
          detail?.recruitmentTimeZones ?? { mode: 'unset', zones: [] },
          input.crew.map((c) => c.timeZone),
          input.unscheduledExisting.flatMap((u) => u.members.map((m) => m.timeZone)),
        );
        const { plans } = suggestGroupsByCount({
          crew: input.crew,
          zones,
          existing: input.existing,
          takenTitles: input.takenTitles,
          now,
          unscheduledDefault: input.unscheduledDefault,
          unscheduledExisting: input.unscheduledExisting,
        });
        // 명단이 바뀌어 고르던 개수가 범위 밖이면 추천 안으로
        const found = plans.find((p) => p.count === c) ?? recommendedPlan(plans);
        setSnap({ data, input, zones, plans, meetingCount });
        setDraft({ ...found.suggestion, navigators: {} });
        setCount(found.count);
        setTouched(false);
        setEdited(false);
        setStep('edit');
        setFailure(null);
        setRejectedTitles([]);
        progress.current = emptyProgress();
        setLoadState('ready');
        // 지난 알림이 다시 읽히지 않게 비운다
        setAnnounce(refocus ? '명단을 다시 불러왔습니다.' : '');
        if (refocus) setFocusTarget({ kind: 'count', n: Date.now() });
      } catch {
        if (seq !== loadSeq.current) return;
        setLoadState('error');
        if (refocus) setFocusTarget({ kind: 'reload', n: Date.now() });
      }
    },
    [client, studyId, now],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const mutation = useMutation({
    // 신청자 탭의 명단 저장과 같은 key — 적용하는 동안 탭 이동 · 명단 고치기를 잠근다
    mutationKey: participantKeys.assignments(studyId),
    mutationFn: ({ plan, defaultGroupId }: { plan: SuggestPlan; defaultGroupId?: number }) =>
      applySuggestPlan(studyId, plan, defaultGroupId, progress.current),
    // 멈춘 단계까지 만든 반 · 바뀐 시각이 있다 — 성공이든 실패든 반 목록 · 명단 · 일정을 다시 받는다
    onSettled: () => client.invalidateQueries({ queryKey: studyKeys.detail(studyId) }),
  });
  const applying = mutation.isPending;

  const targets: SuggestCrew[] = snap?.input.crew ?? [];
  const targetNavigators = snap?.input.targetNavigators ?? [];
  const existing = snap?.input.existing ?? [];
  const unscheduledInput = snap?.input.unscheduledExisting ?? [];
  const emptyUnscheduled = snap?.input.emptyUnscheduled ?? [];
  const takenTitles = [...(snap?.input.takenTitles ?? []), ...rejectedTitles];
  const zones = snap?.zones ?? [];
  const groups = draft?.groups ?? [];
  const placement = draft?.placement ?? {};
  const pickedNavigators = draft?.navigators ?? {};

  const byId = new Map(targets.map((c) => [c.id, c]));
  const isTargetNav = (id: string) => targetNavigators.includes(id);
  const membersOf = (key: string, at = placement) => targets.filter((c) => at[c.id] === key);
  const sizeOf = (g: DraftGroup) => g.baseCount + membersOf(g.key).length;
  const unplaced = targets.filter((c) => !placement[c.id]);
  const reasonOf = (id: string) => {
    const computed = draft?.unassigned.find((u) => u.id === id);
    return computed ? REASON[computed.reason] : '배정 안 함 선택';
  };
  const newGroups = groups.filter((g) => !g.existingId);
  const newIndex = (key: string) => newGroups.findIndex((g) => g.key === key) + 1;
  const nameOf = (g: DraftGroup) => (g.existingId ? g.title : g.title.trim() || `새 반 ${newIndex(g.key)}`);
  // 크루가 없는 새 반은 만들지 않는다
  const created = newGroups.filter((g) => membersOf(g.key).length > 0);
  const defaultGroup = groups.find((g) => g.isDefault);
  // 시각이 없던 기본반이 맡은 반 — 남는 크루가 있어야 시각을 저장한다(크루가 없는 새 반을 만들지 않는 것과 같다)
  const defaultSlot = defaultGroup?.setsSchedule && membersOf(defaultGroup.key).length > 0 ? defaultGroup : undefined;
  const moved = targets.filter((c) => placement[c.id] && placement[c.id] !== defaultGroup?.key).length;
  // 시간이 없던 기존 반 중 편성안이 그 반 크루로 시간을 고른 반 — 적용하면 그 반에 시간을 저장한다
  const timedManual = groups.filter((g) => g.unscheduled && g.setsSchedule);
  // 일정 탭에서 시각 없이 정해 둔 요일이 편성안 시간으로 바뀌는 반 — 적용하면 그 요일이 지워지므로 적용 확인에 알린다
  const replacedPresets = [
    ...(defaultSlot ? [{ g: defaultSlot, preset: snap?.input.unscheduledDefault?.presetDays }] : []),
    ...timedManual.map((g) => ({ g, preset: unscheduledInput.find((u) => u.id === g.existingId)?.presetDays })),
  ].flatMap(({ g, preset }) => (preset && replacesPresetDays(preset, g) ? [{ g, preset }] : []));
  /** 손으로 나눈 반의 크루(편성 대상 아님) */
  const manualMembers = (g: DraftGroup) => unscheduledInput.find((u) => u.id === g.existingId)?.members ?? [];

  /**
   * 지금 그 반의 네비게이터 닉네임 — 기존 반의 다른 네비게이터와, 이 반에 든 편성 대상 네비게이터(옮기면 역할이 따라간다).
   * 기본반은 「배정 안 함」으로 남는 네비게이터도 그 반 네비게이터다 — 서버가 같이 센다
   */
  const fixedNavs = (g: DraftGroup, at = placement) => [
    ...(existing.find((e) => e.id === g.existingId)?.navigators ??
      unscheduledInput.find((u) => u.id === g.existingId)?.navigators ??
      []),
    ...targets
      .filter((m) => isTargetNav(m.id) && (at[m.id] === g.key || (g.isDefault && !at[m.id])))
      .map((m) => m.name),
  ];
  const picksOf = (key: string) => pickedNavigators[key] ?? [];
  // 반마다 네비게이터는 2명까지 — 기본반의 네비게이터가 옮겨 와 넘친 반. 원래 넘쳐 있던 반은 이번 편성 탓이 아니라 막지 않는다
  const overNavs = (g: DraftGroup) =>
    !g.isDefault &&
    membersOf(g.key).some((m) => isTargetNav(m.id)) &&
    fixedNavs(g).length + picksOf(g.key).filter(Boolean).length > NAVIGATORS_PER_GROUP;

  /** 적용이 한 단계라도 진행됐는지 — 만든 반 · 저장한 시각이 서버에 있어 계산해 둔 안과 맞지 않는다 */
  const applyStarted = () =>
    Object.keys(progress.current.created).length > 0 || Object.keys(progress.current.timed).length > 0;
  /**
   * 계산해 둔 `c` 개수의 편성안으로 바꾼다 — 고친 내용은 버려진다.
   * 적용이 중간에 멈춘 뒤면 명단을 다시 받는다 — 만든 반이 기존 반으로 들어오고, 새 반 key 가 지난 적용과 겹치지 않는다
   */
  function regenerate(c: 'auto' | number) {
    if (applyStarted()) {
      void load(c, true);
      return;
    }
    const found = snap?.plans.find((p) => p.count === c);
    if (!found) return;
    setCount(found.count);
    setDraft({ ...found.suggestion, navigators: {} });
    setTouched(false);
    setEdited(false);
  }
  /** 반 개수 표에서 고른 개수 — 누른 버튼이 사라지므로 포커스를 다른 개수 칸으로 옮기고 알린다 */
  function pickFromCompare(c: 'auto' | number) {
    if (applyStarted()) {
      void load(c, true);
      return;
    }
    regenerate(c);
    const p = snap?.plans.find((x) => x.count === c);
    if (p) say(`${countLabel(p)} 편성안입니다. ${fitText(p.summary, targets.length)}.`);
    setFocusTarget({ kind: 'count', n: Date.now() });
  }
  function patchGroup(key: string, patch: Partial<DraftGroup>) {
    setEdited(true);
    setDraft((d) => d && { ...d, groups: d.groups.map((g) => (g.key === key ? { ...g, ...patch } : g)) });
  }
  function pickNavigator(key: string, slot: number, crewId: string) {
    setEdited(true);
    setDraft((d) => {
      if (!d) return d;
      const picks = [...(d.navigators[key] ?? [])];
      picks[slot] = crewId;
      // 빈 칸은 당긴다 — 앞 칸을 비우면 뒤 칸에서 고른 크루가 앞으로 온다
      return { ...d, navigators: { ...d.navigators, [key]: picks.filter(Boolean) } };
    });
  }
  function moveCrew(id: string, key: string) {
    if (!draft) return;
    const crew = byId.get(id);
    const target = groups.find((g) => g.key === key);
    const next = { ...placement };
    if (key === UNASSIGNED) delete next[id];
    else next[id] = key;
    // 옮긴 크루를 고른 네비게이터에서 빼고, 네비게이터가 옮겨 온 반은 남은 자리만큼만 고른 것을 둔다
    const navigators = Object.fromEntries(
      Object.entries(pickedNavigators).map(([k, picks]) => {
        const kept = picks.filter((p) => p && p !== id);
        const g = groups.find((c) => c.key === k);
        const room = g ? Math.max(0, NAVIGATORS_PER_GROUP - fixedNavs(g, next).length) : kept.length;
        return [k, kept.slice(0, room)];
      }),
    );
    setDraft({ ...draft, placement: next, navigators });
    setEdited(true);
    const over =
      target && isTargetNav(id) && !target.isDefault && fixedNavs(target, next).length > NAVIGATORS_PER_GROUP;
    say(
      target
        ? `${crew?.name ?? ''} 크루를 ${nameOf(target)}에 배정했습니다.${over ? ` 네비게이터는 ${NAVIGATORS_PER_GROUP}명까지입니다.` : ''}`
        : `${crew?.name ?? ''} 크루를 미배정으로 옮겼습니다.`,
    );
    // 줄이 다른 반으로 다시 그려져 포커스가 사라진다 — 새 자리의 그 크루 칸으로 돌린다
    setFocusTarget({ kind: 'move', id, n: Date.now() });
  }

  // 검증 — 새 반 제목은 비울 수 없고, 이 스터디의 다른 반 · 만들 새 반과 겹칠 수 없다(대소문자 무시). 시각도 비울 수 없다
  function titleError(g: DraftGroup): string | undefined {
    const title = g.title.trim();
    if (!title) return '반 제목을 입력하세요.';
    // 이번 창에서 이미 만든 반은 제 이름과 겹치지 않는다
    const own = progress.current.created[g.key]?.title.toLowerCase();
    const others = [...takenTitles, ...created.filter((c) => c.key !== g.key).map((c) => c.title)]
      .map((t) => t.trim().toLowerCase())
      .filter((t) => t !== own);
    if (others.includes(title.toLowerCase())) return '같은 이름의 반이 있습니다.';
    return undefined;
  }
  const invalid =
    created.some((g) => titleError(g) || !g.time) ||
    (defaultSlot !== undefined && !defaultSlot.time) ||
    timedManual.some((g) => !g.time);
  const navOverflow = groups.find(overNavs);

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
          : focusTarget.kind === 'reload'
            ? root?.querySelector<HTMLElement>('[data-reload]')
            : root?.querySelector<HTMLElement>(`[data-move-crew="${focusTarget.id}"]`);
    el?.focus();
  }, [focusTarget]);

  const plans = snap?.plans ?? [];
  // 추천 안 — 창을 열 때(다시 불러왔으면 그때) 골라 둔 안
  const recommendedOne = useMemo(() => (snap ? recommendedPlan(snap.plans) : undefined), [snap]);
  const recommended = recommendedOne?.count ?? 'auto';
  // 반 개수 표가 견주는 지금 안 — 고쳤으면 고친 안으로. 추천 줄도 고친 안을 비켜 선다
  const comparePlans =
    edited && draft ? withEditedPlan(plans, count, draft, summarizeSuggestion(draft, targets, now)) : plans;
  const recommendedRow = edited ? recommendedAfterEdit(plans, recommended, count) : recommended;
  // 다른 개수 칸 — 계산해 둔 개수(groupCountRange). 자동 안이면 비워 둔다
  const countOptions = plans
    .filter((p) => p.count !== 'auto')
    .map((p) => ({ value: String(p.count), label: `${p.count}개` }));
  // 시간 없이 남은 기존 반으로는 옮기지 않는다 — 시간이 맞는지 볼 수 없다
  const groupOptions = [
    ...groups
      .filter((g) => !(g.unscheduled && !g.setsSchedule))
      .map((g) => ({ value: g.key, label: g.isDefault ? `${nameOf(g)} (기본반)` : nameOf(g) })),
    { value: UNASSIGNED, label: '배정 안 함' },
  ];

  function apply() {
    if (!draft || !snap) return;
    setFailure(null);
    const plan: SuggestPlan = {
      newGroups: created.map((g) => ({ key: g.key, title: g.title.trim(), days: g.days, time: g.time, zone: g.zone })),
      moves: Object.fromEntries(Object.entries(placement).filter(([, key]) => key !== defaultGroup?.key)),
      navigators: Object.fromEntries(
        Object.entries(pickedNavigators)
          .map(([key, picks]) => [key, picks.filter(Boolean)] as const)
          .filter(([, picks]) => picks.length > 0),
      ),
      defaultSchedule: defaultSlot && { days: defaultSlot.days, time: defaultSlot.time, zone: defaultSlot.zone },
      existingSchedules: timedManual.map((g) => ({
        groupId: Number(g.existingId),
        days: g.days,
        time: g.time,
        zone: g.zone,
      })),
    };
    mutation.mutate(
      { plan, defaultGroupId: snap.input.defaultGroup?.groupId },
      {
        onSuccess: () => {
          onClose();
          toast.success(
            (t) => (
              <span className='flex items-center gap-3'>
                <span>반 편성안을 적용했습니다. 회차는 만들지 않았습니다.</span>
                <ButtonLink
                  linkAs={Link}
                  href={`/studies/${studyId}?tab=schedule`}
                  variant='tertiary'
                  size='sm'
                  onClick={() => toast.dismiss(t.id)}
                >
                  일정 탭으로
                </ButtonLink>
              </span>
            ),
            { duration: TOAST_WITH_LINK_MS },
          );
        },
        onError: (error) => {
          const stage = error instanceof SuggestApplyError ? error.stage : 'assign';
          const cause = error instanceof SuggestApplyError ? error.cause : error;
          // 같은 이름의 반 — 편성안으로 돌아가 그 반 제목 칸에서 고치게 한다
          if (stage === 'create' && cause instanceof ApiError && cause.status === 409) {
            const title = created.find((g) => g.key === (error as SuggestApplyError).key)?.title.trim();
            if (title) setRejectedTitles((list) => [...list, title]);
            setTouched(true);
            setStep('edit');
            setFocusTarget({ kind: 'invalid', n: Date.now() });
            return;
          }
          // 멈추기 전까지 해낸 단계에 맞춰 알린다 — 만든 반이 없으면 「만든 반은 남아 있습니다」라고 하지 않는다
          if (stage !== 'assign')
            setFailure(
              Object.keys(progress.current.created).length > 0
                ? FAIL_PARTIAL
                : Object.keys(progress.current.timed).length > 0
                  ? FAIL_TIMED
                  : FAIL_OTHER,
            );
          else if (
            cause instanceof ApiError &&
            (cause.code === 'PARTICIPANT_NOT_ACTIVE' || cause.code === 'NAVIGATOR_LIMIT_EXCEEDED')
          )
            setFailure(FAIL_ROSTER);
          else setFailure(FAIL_OTHER);
        },
      },
    );
  }

  const crewRow = (c: SuggestCrew, g: DraftGroup | undefined) => {
    const local = g ? groupLocalSlot(c, g, now) : null;
    const status = g ? groupFitStatus(c, g, now) : 'fits';
    return (
      <li key={c.id} className='flex flex-wrap items-center gap-x-3 gap-y-1 py-2'>
        <span className='min-w-0 type-label-lg'>
          {c.name}
          {isTargetNav(c.id) && ' (네비게이터)'}
        </span>
        <span className='type-body-sm text-fg-muted'>
          {local &&
            `현지 ${dayLabel(local.weekday)} ${hhmm(local.hour, local.minute)} ${instantZoneLabel(local.zone, new Date(local.at))} · `}
          가능 요일 {availableDaysText(c.days) || '-'}
        </span>
        {status !== 'fits' && <Caution>{FIT_LABEL[status]}</Caution>}
        <div className='ml-auto w-44'>
          <Select
            size='sm'
            aria-label={`${c.name} 바꿀 반`}
            data-move-crew={c.id}
            value={placement[c.id] ?? UNASSIGNED}
            onChange={(ev) => moveCrew(c.id, ev.target.value)}
          >
            {groupOptions.map((o) => (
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
  const navigatorRow = (g: DraftGroup, members: SuggestCrew[]) => {
    const fixed = fixedNavs(g);
    const pickable = members.filter((m) => !isTargetNav(m.id));
    if (fixed.length === 0 && pickable.length === 0) return null;
    const room = Math.max(0, NAVIGATORS_PER_GROUP - fixed.length);
    const picks = picksOf(g.key);
    const shown = Math.min(room, picks.length + 1);
    const label = `${nameOf(g)} 네비게이터`;
    return (
      <div className='mt-2 flex flex-col gap-1'>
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
                    onChange={(ev) => pickNavigator(g.key, slot, ev.target.value)}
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
        {overNavs(g) && (
          <p className='inline-flex items-center gap-1 type-body-sm text-danger-fg'>
            <TriangleAlert size={14} aria-hidden />
            네비게이터는 {NAVIGATORS_PER_GROUP}명까지입니다.
          </p>
        )}
      </div>
    );
  };

  const ready = draft !== null;
  const reloading = loadState === 'loading';
  // 명단을 다시 받는다 — 고치던 편성안이 있으면 그 개수로, 없으면 추천 안으로
  const reload = () => void load(draft ? count : undefined, true);
  const loadError = (
    <div role='alert' className='flex flex-wrap items-center gap-x-3 gap-y-1'>
      <p className='type-body-md text-danger-fg'>명단을 불러오지 못했습니다.</p>
      <Button variant='secondary' size='sm' data-reload disabled={reloading} onClick={reload}>
        다시 불러오기
      </Button>
    </div>
  );
  const footer =
    step === 'edit' ? (
      <div key='edit' className='flex w-full flex-wrap items-center gap-2'>
        <span className='ml-auto flex gap-2'>
          <Button variant='secondary' onClick={onClose}>
            취소
          </Button>
          <Button
            ref={applyRef}
            disabled={
              !ready ||
              reloading ||
              (created.length === 0 &&
                moved === 0 &&
                !defaultSlot &&
                timedManual.length === 0 &&
                Object.values(pickedNavigators).every((p) => !p.some(Boolean)))
            }
            onClick={() => {
              setTouched(true);
              if (invalid) setFocusTarget({ kind: 'invalid', n: Date.now() });
              else if (navOverflow) {
                // 넘친 반의 옮겨 온 네비게이터 칸으로 — 그 크루를 다른 반으로 옮겨 풀게 한다
                const mover = membersOf(navOverflow.key).find((m) => isTargetNav(m.id));
                setFocusTarget({ kind: 'move', id: mover?.id, n: Date.now() });
              } else {
                setFailure(null);
                setStep('confirm');
              }
            }}
          >
            적용
          </Button>
        </span>
      </div>
    ) : (
      <div key='confirm' className='flex w-full justify-end gap-2'>
        <Button ref={backRef} variant='secondary' disabled={applying || reloading} onClick={() => setStep('edit')}>
          돌아가기
        </Button>
        <Button loading={applying} disabled={reloading} onClick={apply}>
          {applying ? '적용하는 중…' : '적용'}
        </Button>
      </div>
    );

  return (
    <Modal
      open
      busy={applying}
      onClose={onClose}
      title={step === 'confirm' ? '반 편성안 적용' : '반 편성안'}
      description={ready && step === 'edit' ? `편성 대상 ${targets.length}명` : undefined}
      size='lg'
      footer={footer}
    >
      <div ref={bodyRef}>
        <p role='status' className='sr-only'>
          {applying ? '적용하는 중입니다.' : reloading ? '명단을 불러오는 중입니다.' : announce}
        </p>
        {!draft ? (
          loadState === 'error' ? (
            loadError
          ) : (
            <p className='py-6 text-center type-body-md text-fg-muted'>명단을 불러오는 중</p>
          )
        ) : step === 'edit' ? (
          <div className='flex flex-col gap-4'>
            {loadState === 'error' && loadError}
            {groups.length > 0 && (
              <CompareTable
                plans={comparePlans}
                current={count}
                recommended={recommendedRow}
                edited={edited}
                disabled={reloading}
                onPick={pickFromCompare}
                help={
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
                    {unscheduledInput.length > 0 &&
                      ` 반별 스터디 시간이 없는 기존 반 ${unscheduledInput.length}개도 반 개수에 들고, 그 반 크루는 옮기지 않으며 그 크루의 가능 시간으로 반 시간을 정합니다.`}
                    {(existing.some((e) => !e.isDefault) || unscheduledInput.length > 0) &&
                      ` 편성 대상이 들지 않는 기존 반은 ${MIN_GROUP_SIZE}명 미만 반에 세지 않습니다.`}
                    {emptyUnscheduled.length > 0 &&
                      ` 크루도 반별 스터디 시간도 없는 반(${emptyUnscheduled.join(' · ')})은 편성에 쓰지 않습니다.`}
                    {defaultGroup?.setsSchedule && ' 기본반은 시각이 없어 주에서 가장 이른 반을 맡습니다.'}
                    {' 반 개수 표에는 지금 안 · 추천 안 말고는 다른 개수보다 나은 점이 있는 개수만 보입니다.'}
                  </HelpPopover>
                }
                picker={
                  <div className='w-36'>
                    <Select
                      size='sm'
                      aria-label='다른 반 개수'
                      data-count-select
                      value={count === 'auto' ? '' : String(count)}
                      disabled={reloading}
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

            {groups.length === 0 ? (
              <p className='type-body-md text-fg-secondary'>
                참여 가능 요일을 고른 크루가 없어 편성안을 만들 수 없습니다.
              </p>
            ) : (
              <ul className='flex flex-col gap-3'>
                {groups.map((g) => {
                  const members = membersOf(g.key);
                  const isNew = !g.existingId;
                  // 새 반과 시각을 새로 받는 기본반은 요일 · 시각 · 시간대를 고친다
                  const editSlot = isNew || g.setsSchedule;
                  const n = newIndex(g.key);
                  const slotName = isNew ? `새 반 ${n}` : g.title;
                  const size = sizeOf(g);
                  const titleErr = touched && isNew && members.length > 0 ? titleError(g) : undefined;
                  const timeErr = touched && editSlot && size > 0 && !g.time ? '시각을 입력하세요.' : undefined;
                  const own = g.unscheduled ? manualMembers(g) : [];
                  const ownFit = own.filter((c) => groupFitStatus(c, g, now) === 'fits').length;
                  return (
                    <li key={g.key} className='card px-4 py-3'>
                      <div className='flex flex-wrap items-start gap-x-3 gap-y-2'>
                        <span className='pt-1.5'>
                          <Badge tone='neutral'>{isNew ? '새 반' : g.isDefault ? '기본반' : '기존 반'}</Badge>
                        </span>
                        {isNew ? (
                          <div className='w-40'>
                            <Input
                              size='sm'
                              aria-label={`새 반 ${n} 제목`}
                              value={g.title}
                              maxLength={GROUP_NAME_MAX}
                              error={titleErr}
                              onChange={(ev) => patchGroup(g.key, { title: ev.target.value })}
                            />
                          </div>
                        ) : (
                          <span className='pt-1.5 type-label-lg'>{g.title}</span>
                        )}
                        {editSlot ? (
                          <div className='flex flex-wrap items-start gap-1.5'>
                            <div className='w-20'>
                              <Select
                                size='sm'
                                aria-label={`${slotName} 요일`}
                                value={String(g.days[0] ?? 0)}
                                onChange={(ev) => {
                                  const day = Number(ev.target.value);
                                  const wasDefault =
                                    g.time === SUGGEST_DEFAULT_TIME.weekday || g.time === SUGGEST_DEFAULT_TIME.weekend;
                                  // 기본 시각을 그대로 두었으면 평일 ↔ 주말을 바꿀 때 기본 시각도 따라간다
                                  patchGroup(g.key, {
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
                                value={g.time}
                                error={timeErr}
                                onChange={(time) => patchGroup(g.key, { time })}
                              />
                            </div>
                            <div className='w-28'>
                              <Select
                                size='sm'
                                aria-label={`${slotName} 반 시간대`}
                                value={g.zone}
                                onChange={(ev) => patchGroup(g.key, { zone: ev.target.value })}
                              >
                                {[...new Set([...zones, g.zone])].map((z) => (
                                  <option key={z} value={z}>
                                    {zoneSymbol(z)}
                                  </option>
                                ))}
                              </Select>
                            </div>
                          </div>
                        ) : (
                          <span className='pt-1.5 type-body-sm text-fg-secondary'>
                            {g.time ? slotText(g) : '반별 스터디 시간 없음'}
                          </span>
                        )}
                        <span className='tnum ml-auto inline-flex flex-wrap items-center gap-x-2 pt-1.5 type-body-sm text-fg-secondary'>
                          {size}명
                          {g.baseCount > 0 && members.length > 0 && ` (기존 ${g.baseCount} + 새로 ${members.length})`}
                          {isNew && members.length === 0 && ' (만들지 않음)'}
                          {g.setsSchedule && size === 0 && ' (시각 정하지 않음)'}
                          {size > 0 && size < MIN_GROUP_SIZE && <Caution>{`${MIN_GROUP_SIZE}명 미만`}</Caution>}
                        </span>
                      </div>
                      {g.unscheduled && (
                        <p className='mt-1 type-body-sm text-fg-muted'>
                          {g.setsSchedule
                            ? `반별 스터디 시간이 없던 반이라 이 반 크루의 가능 시간으로 정했습니다. 기존 크루 ${own.length}명 중 ${ownFit}명이 이 시간에 맞습니다.`
                            : '이 반 크루에게 맞는 시간이 없어 반별 스터디 시간을 정하지 않습니다. 일정 탭에서 정하세요.'}
                        </p>
                      )}
                      {g.existingId &&
                        !g.isDefault &&
                        g.time &&
                        members.length === 0 &&
                        size > 0 &&
                        size < MIN_GROUP_SIZE &&
                        // 맞는 편성 대상이 다른 반으로 갔으면 「들어갈 크루가 없다」가 아니다
                        !targets.some((c) => groupFitStatus(c, g, now) === 'fits') && (
                          <p className='mt-1 type-body-sm text-fg-muted'>
                            편성 대상 중 이 반에 들어갈 크루가 없어 {size}명 반으로 남습니다. 이 반 크루를 기본반으로
                            옮기고 다시 만들면 다른 반에 넣을 수 있습니다.
                          </p>
                        )}
                      {navigatorRow(g, members)}
                      {members.length > 0 && (
                        <ul className='mt-1 divide-y divide-border'>{members.map((c) => crewRow(c, g))}</ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {unplaced.length > 0 && (
              <section aria-label='미배정' className='card px-4 py-3'>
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
                          {groupOptions.map((o) => (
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
          <div className='flex flex-col gap-3'>
            {/* 묻는 말을 먼저, 알아야 할 사실을 뒤에 (POL-0011 §3.3) — 회차를 만들지 않는다는 것은 적용 전에 안다 */}
            <p className='type-body-md text-fg'>이 편성안을 적용하시겠습니까? 회차는 만들지 않습니다.</p>
            <ul className='flex flex-col gap-1'>
              {groups
                .filter((g) => membersOf(g.key).length > 0 || (g.unscheduled && g.setsSchedule))
                .map((g) => {
                  const navs = [
                    ...fixedNavs(g),
                    ...picksOf(g.key)
                      .filter(Boolean)
                      .map((id) => byId.get(id)?.name ?? ''),
                  ];
                  const n = membersOf(g.key).length;
                  return (
                    <li key={g.key} className='type-body-sm text-fg'>
                      {nameOf(g)} · {slotText(g)} ·{' '}
                      {g.isDefault ? `남는 크루 ${n}명` : g.existingId ? `새로 ${n}명` : `${n}명`}
                      {g.unscheduled && ' · 반별 스터디 시간 저장'}
                      {navs.length > 0 && ` · 네비게이터 ${navs.join(' · ')}`}
                    </li>
                  );
                })}
              {unplaced.length > 0 && (
                <li className='type-body-sm text-fg'>미배정 {unplaced.length}명 (기본반에 남음)</li>
              )}
              {replacedPresets.map(({ g, preset }) => (
                <li key={`preset-${g.key}`} className='type-body-sm text-fg-muted'>
                  {nameOf(g)}에 정해 둔 요일(매주 {preset.days.map(dayLabel).join(' · ')} {zoneSymbol(preset.zone)})은
                  편성안 시간으로 바뀝니다.
                </li>
              ))}
              {defaultSlot && snap?.meetingCount !== 0 && (
                <li className='type-body-sm text-fg-muted'>
                  {defaultSlot.title}에 이미 있는 회차
                  {snap?.meetingCount == null ? '' : ` ${snap.meetingCount}개`}는 옮기지 않습니다. 시각을 맞추려면 일정
                  탭에서 고치세요.
                </li>
              )}
              {timedManual.length > 0 && (
                <li className='type-body-sm text-fg-muted'>
                  {timedManual.map((g) => g.title).join(' · ')}에 이미 회차가 있으면 옮기지 않습니다. 시각을 맞추려면
                  일정 탭에서 고치세요.
                </li>
              )}
            </ul>
            {failure && (
              <div role='alert' className='flex flex-col items-start gap-2'>
                <p className='inline-flex items-start gap-1 type-body-sm text-danger-fg'>
                  <TriangleAlert size={14} aria-hidden className='mt-0.5 shrink-0' />
                  {failure}
                </p>
                {failure === FAIL_ROSTER && loadState !== 'error' && (
                  <Button variant='secondary' size='sm' disabled={reloading} onClick={reload}>
                    다시 불러오기
                  </Button>
                )}
              </div>
            )}
            {loadState === 'error' && loadError}
          </div>
        )}
      </div>
    </Modal>
  );
}
