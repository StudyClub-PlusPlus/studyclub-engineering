'use client';

import { useEffect, useId, useMemo, useState } from 'react';

import { BulkSelect, SelectAll } from '@console/components/AttendanceTab';
import { AvailabilityBoard, pickLabel, type AvailabilityPick } from '@console/components/AvailabilityBoard';
import { ClassSuggestDialog, type SuggestPlan } from '@console/components/ClassSuggestDialog';
import { DiscordCell } from '@console/components/DiscordCell';
import { dummyDays } from '@console/lib/availability';
import { CLASS_TITLE_MAX, classLabel, hasSchedule, type StudyClass } from '@console/lib/classes';
import { crewTimeZone, crewZoneLabel, UNKNOWN_ZONE } from '@console/lib/crew-timezones';
import { EMPTY_RULE, type ScheduleRule } from '@console/lib/schedule';
import { captainOptions } from '@console/lib/users';
import { useDisplayTimeZone } from '@core/lib/use-display-timezone';
import { type Crew, type RecruitmentTimeZones } from '@studyclub/types';
import {
  Badge,
  Button,
  Checkbox,
  HelpPopover,
  IconButton,
  Input,
  Modal,
  Select,
  SelectionCount,
  TableActionBar,
  TimeZonePicker,
  cx,
  toast,
  TableCard,
} from '@studyclub/ui';
import {
  availableDaysText,
  groupZones,
  type ExistingGroup,
  type PresetDays,
  type SuggestCrew,
  type UnscheduledGroup,
} from '@studyclub/utils';
import { Loader2, Plus, X } from 'lucide-react';

/**
 * 신청자 탭 — 반, 참여 명단.
 *
 * **승인이라는 단계가 없다.** 신청한 사람은 곧 크루다. 운영자가 한 명씩 통과시키는 절차를 두면
 * 처리하지 않은 사람이 대기열에 쌓이고, 그 사이 그 사람은 자기가 들어왔는지 알 수 없다.
 *
 * 여기서 하는 일은 셋이다 — **반을 만들고, 크루를 반에 넣고, 이 스터디를 맡을 사람을 정한다.**
 * 반은 제목 하나로 만든다. 언제 모이는지는 일정 탭에서 그 반에 정한다.
 *
 * **캡틴도 참여하려면 신청한다.** 스터디를 만든 캡틴이라고 명부에 저절로 들어가지 않는다 — 참여할지는
 * 스터디마다 다르다. 신청하면 크루와 같은 줄로 여기 나온다 (POL-0001).
 *
 * **담당 캡틴은 명부와 따로 선다.** 맨 위 「담당 캡틴」 칸은 스터디당 한 명이고, 참여하지 않는 캡틴도 고를 수 있다.
 */

/** 일정 규칙의 요일(0 = 일 … 6 = 토) ↔ 편성안 요일(0 = 월 … 6 = 일) */
const toMonFirst = (sunFirst: number) => (sunFirst + 6) % 7;
const toSunFirst = (monFirst: number) => (monFirst + 1) % 7;

export function CrewTab({
  crew,
  classes,
  assign,
  onSaveClass,
  onSaveRule,
  onRemoveClass,
  onAssign,
  onDirtyChange,
  navigators,
  onToggleNavigator,
  ownerCaptainId,
  onOwnerCaptainChange,
  grouping = true,
  recruitment,
  onGoSchedule,
  defaultMeetingCount = 0,
}: {
  /** 기본반에 이미 있는 회차 수 — 반 편성안이 기본반 시각을 정해도 이 회차는 옮기지 않아서, 적용 확인에서 알린다 */
  defaultMeetingCount?: number;
  /** 일정 탭으로 — 반 편성안을 적용한 뒤 회차를 만들러 간다 */
  onGoSchedule?: () => void;
  /** 이 스터디의 모집 지역 — 반 편성안의 반 시간대 후보 */
  recruitment?: RecruitmentTimeZones;
  /** 반 · 역할(네비게이터) · 모임 시간 조율을 쓰는가. 클럽 기수는 반 · 네비게이터 · 모임 시각이 없어 명단만 본다 */
  grouping?: boolean;
  /** 담당 캡틴 계정 id — 스터디당 한 명. */
  ownerCaptainId: string;
  onOwnerCaptainChange: (captainId: string) => void;
  crew: Crew[];
  classes: StudyClass[];
  assign: Record<string, string>;
  /** 이 스터디를 맡은 크루. 네비게이터 권한은 여기 있는 사람에게 이 스터디 안에서만 선다. */
  navigators: string[];
  onToggleNavigator: (crewId: string) => void;
  /** 반을 만들거나 이름을 바꾼다. */
  onSaveClass: (cls: StudyClass) => void;
  /** 있는 반의 스터디 시간을 정하거나 고친다 — 일정 탭과 같은 길. 이미 깔린 회차의 시각은 그대로 둔다 */
  onSaveRule: (classId: string, rule: ScheduleRule) => void;
  onRemoveClass: (classId: string) => void;
  onAssign: (crewId: string, classId: string) => void;
  /** 반 · 역할에 저장하지 않은 변경이 있는가. 탭을 옮기기 전에 묻는 데 쓴다. */
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const active = crew;
  const viewerZone = useDisplayTimeZone();
  const zoneOptions = [...new Set(active.map((c) => crewTimeZone(c) ?? UNKNOWN_ZONE))].sort();
  // 명단 필터 — 반을 나눌 때 시간대별로, 반을 확인할 때 반별로 본다. 둘 다 화면에서만 거른다
  const [regionFilter, setRegionFilterRaw] = useState<string>('all');
  const [picked, setClassFilterRaw] = useState<string>('all');
  // 반 · 시간대를 바꾸면 센 사람이 달라진다 — 고른 시각은 푼다
  const setRegionFilter = (v: string) => {
    setRegionFilterRaw(v);
    setTimePick(null);
  };
  const setClassFilter = (v: string) => {
    setClassFilterRaw(v);
    setTimePick(null);
  };
  // 고른 반이 지워졌으면 전체로 본다
  const classFilter = classes.some((c) => c.id === picked) ? picked : 'all';
  const filtered = active.filter(
    (c) =>
      (regionFilter === 'all' || (crewTimeZone(c) ?? UNKNOWN_ZONE) === regionFilter) &&
      (classFilter === 'all' || assign[c.id] === classFilter),
  );
  // 참여 가능 시간은 반 · 지역 필터로 좁힌 명단을 센다 — 「기본반에 남은 사람끼리 언제 되나」를 본다
  const people = useMemo(
    () => filtered.map((c) => ({ id: c.id, name: c.name, days: dummyDays(c), timeZone: crewTimeZone(c) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 명단 구성이 바뀔 때만 다시 센다
    [filtered.map((c) => c.id).join()],
  );
  const [timePick, setTimePick] = useState<AvailabilityPick | null>(null);
  const shown = timePick ? filtered.filter((c) => timePick.ids.includes(c.id)) : filtered;
  // 반 만들기 · 제목 수정은 모달 없이 카드 안에서 한다.
  // 수정은 그 반 카드가, 「반 추가」는 목록 맨 아래 새 카드가 입력칸으로 열린다. 한 번에 하나만 연다.
  const [renaming, setRenaming] = useState<{ id: string; title: string; touched: boolean } | null>(null);
  function saveRename(cls: StudyClass | undefined) {
    if (!renaming) return;
    const title = renaming.title.trim();
    if (!title) {
      setRenaming({ ...renaming, touched: true });
      return;
    }
    // TODO(api): 새 반은 POST …/groups { name }, 수정은 PATCH …/groups/{groupId} { name }
    if (!cls) onSaveClass({ id: `c${Date.now()}`, title, rule: { ...EMPTY_RULE, tz: viewerZone } });
    else if (title !== cls.title) onSaveClass({ ...cls, title });
    setRenaming(null);
  }
  const adding = renaming?.id === NEW_CLASS;

  // 반 편성안 (ST-046) — 기본반에 남은 크루를 참여 가능 요일로 나눈 안을 보고 적용한다
  const [suggestOpen, setSuggestOpen] = useState(false);
  const defaultClass = classes[0];
  const toSuggestCrew = (c: Crew): SuggestCrew => ({
    id: c.id,
    name: c.name,
    days: dummyDays(c),
    timeZone: crewTimeZone(c),
  });
  const suggestTargets: SuggestCrew[] = active
    .filter((c) => defaultClass && assign[c.id] === defaultClass.id)
    .map(toSuggestCrew);
  // 시각이 정해진 반은 후보 반이다. 기본반도 시각이 있으면 든다 — 그 반에 맞는 크루는 옮기지 않고 남는다
  const suggestExisting: ExistingGroup[] = classes
    .filter((cls) => hasSchedule(cls) && cls.rule.time)
    .map((cls) => ({
      id: cls.id,
      title: classLabel(cls),
      isDefault: cls.id === defaultClass?.id,
      days: cls.rule.weekdays.map(toMonFirst),
      time: cls.rule.time,
      zone: cls.rule.tz,
      // 기본반 크루는 모두 편성 대상이라 0
      memberCount: cls.id === defaultClass?.id ? 0 : active.filter((c) => assign[c.id] === cls.id).length,
      navigators:
        cls.id === defaultClass?.id
          ? []
          : active.filter((c) => assign[c.id] === cls.id && navigators.includes(c.id)).map((c) => c.name),
    }));
  /** 일정 탭에서 시각 없이 정해 둔 요일 — 편성안이 시간을 고르면 바뀌므로 적용 확인에 알린다 */
  const presetOf = (cls: StudyClass): { presetDays?: PresetDays } =>
    cls.rule.weekdays.length > 0
      ? { presetDays: { days: cls.rule.weekdays.map(toMonFirst).sort((a, b) => a - b), zone: cls.rule.tz } }
      : {};
  // 반별 스터디 시간이 없는 다른 반 — 「반 추가」로 손수 나눈 반. 크루가 있으면 그 크루는 두고 편성안이 시간을 고른다
  const unscheduledClasses = classes.filter(
    (cls) => cls.id !== defaultClass?.id && !(hasSchedule(cls) && cls.rule.time),
  );
  const suggestUnscheduled: UnscheduledGroup[] = unscheduledClasses.flatMap((cls) => {
    const members = active.filter((c) => assign[c.id] === cls.id);
    if (members.length === 0) return [];
    return [
      {
        id: cls.id,
        title: classLabel(cls),
        ...presetOf(cls),
        members: members.map(toSuggestCrew),
        navigators: members.filter((c) => navigators.includes(c.id)).map((c) => c.name),
      },
    ];
  });
  const emptyUnscheduled = unscheduledClasses
    .filter((cls) => !active.some((c) => assign[c.id] === cls.id))
    .map(classLabel);
  // 시각이 없는 기본반은 후보 반이 아니다 — 편성안이 반 하나를 맡겨 시각을 정한다
  const unscheduledDefault =
    defaultClass && !(hasSchedule(defaultClass) && defaultClass.rule.time)
      ? {
          id: defaultClass.id,
          title: classLabel(defaultClass),
          meetingCount: defaultMeetingCount,
          ...presetOf(defaultClass),
        }
      : undefined;
  const suggestZones = groupZones(
    recruitment ?? { mode: 'unset', zones: [] },
    suggestTargets.map((c) => c.timeZone),
    suggestUnscheduled.flatMap((u) => u.members.map((m) => m.timeZone)),
  );
  function applySuggest(plan: SuggestPlan) {
    // 새 반은 제목 · 스터디 시간과 함께 만든다. 기존 반 key 는 `existing-{id}`
    const ids: Record<string, string> = {};
    const stamp = Date.now();
    plan.newClasses.forEach((nc, i) => {
      const id = `c${stamp}-${i}`;
      ids[nc.key] = id;
      onSaveClass({
        id,
        title: nc.title,
        rule: { ...EMPTY_RULE, weekdays: nc.days.map(toSunFirst), time: nc.time, tz: nc.zone },
      });
    });
    // TODO(api): PATCH …/groups/{기본반 groupId} { daysOfWeek, startTime, timezone }
    if (plan.defaultSchedule && defaultClass) {
      const { days, time, zone } = plan.defaultSchedule;
      onSaveRule(defaultClass.id, { ...defaultClass.rule, weekdays: days.map(toSunFirst), time, tz: zone });
    }
    // TODO(api): PATCH …/groups/{시간이 없던 반 groupId} { daysOfWeek, startTime, timezone }
    for (const { classId, days, time, zone } of plan.existingSchedules ?? []) {
      const cls = classes.find((c) => c.id === classId);
      if (cls) onSaveRule(cls.id, { ...cls.rule, weekdays: days.map(toSunFirst), time, tz: zone });
    }
    const resolve = (key: string) =>
      ids[key] ?? (key.startsWith('existing-') ? key.slice('existing-'.length) : undefined);
    for (const [crewId, key] of Object.entries(plan.moves)) {
      const id = resolve(key);
      if (id) onAssign(crewId, id);
    }
    for (const [key, crewIds] of Object.entries(plan.navigators)) {
      if (!resolve(key)) continue;
      for (const crewId of crewIds) if (!navigators.includes(crewId)) onToggleNavigator(crewId);
    }
    setSuggestOpen(false);
    toast.success(
      (t) => (
        <span className='flex items-center gap-3'>
          <span>반 편성안을 적용했습니다. 회차는 만들지 않았습니다.</span>
          {onGoSchedule && (
            <Button
              type='button'
              variant='tertiary'
              size='sm'
              onClick={() => {
                toast.dismiss(t.id);
                onGoSchedule();
              }}
            >
              일정 탭으로
            </Button>
          )}
        </span>
      ),
      { duration: 10_000 },
    );
  }

  /** 카드 안 입력 — 입력칸은 줄의 절반, 취소 · 저장은 오른쪽(읽기 상태의 수정 · 삭제 자리). */
  function editor(cls: StudyClass | undefined) {
    if (!renaming) return null;
    const empty = renaming.touched && !renaming.title.trim();
    return (
      <form
        data-anno='class:1-4'
        className='flex flex-col gap-1'
        onSubmit={(ev) => {
          ev.preventDefault();
          saveRename(cls);
        }}
        onKeyDown={(ev) => ev.key === 'Escape' && setRenaming(null)}
      >
        <div className='flex items-center gap-3'>
          <div className='w-1/2 min-w-0'>
            <Input
              size='sm'
              aria-label='반 제목'
              autoFocus
              value={renaming.title}
              maxLength={CLASS_TITLE_MAX}
              placeholder={cls ? undefined : '예: A반 · 미국 금요일반'}
              error={empty ? '반 제목을 입력하세요.' : undefined}
              onChange={(ev) => setRenaming({ ...renaming, title: ev.target.value })}
            />
          </div>
          <div className='ml-auto flex shrink-0 gap-1.5'>
            <Button type='button' size='sm' variant='tertiary' onClick={() => setRenaming(null)}>
              취소
            </Button>
            <Button type='submit' size='sm'>
              저장
            </Button>
          </div>
        </div>
      </form>
    );
  }

  // 반 · 역할은 고친 값을 모았다가 「저장」으로 한 번에 반영한다 — 일정 표와 같다.
  // 한 칸 바꿀 때마다 저장하면 여러 명을 옮기는 도중의 어중간한 편성이 그대로 남는다.
  const [draftClass, setDraftClass] = useState<Record<string, string>>({});
  const [draftNav, setDraftNav] = useState<Record<string, boolean>>({});
  const classOf = (id: string) => draftClass[id] ?? assign[id];
  const isNavigator = (id: string) => draftNav[id] ?? navigators.includes(id);
  const changedIds = new Set([...Object.keys(draftClass), ...Object.keys(draftNav)]);
  const changed = changedIds.size;
  const [saved, setSaved] = useState(false);
  // 잠긴 이유는 버튼 옆에 글로 적는다 — 마우스를 올려야 보이는 title 에만 두지 않는다
  const suggestBlocked =
    changed > 0 ? '저장하지 않은 변경 있음' : suggestTargets.length === 0 ? '기본반 크루 없음' : undefined;
  const suggestReasonId = useId();
  // 저장하지 않은 명단 변경이 있으면 반 추가 · 수정 · 삭제도 잠긴다. 이유는 제목 줄의 같은 글 하나로 잇는다
  const dirtyReason = changed > 0 ? suggestReasonId : undefined;
  const deleteReasonId = useId();
  const [deleting, setDeleting] = useState<StudyClass | null>(null);
  // 기본반과 사람이 든 반은 지우지 않는다 — 기본반은 신청자가 들어올 곳이고, 사람이 든 반은 출석 기록까지 사라진다
  const deleteBlocked = (cls: StudyClass, i: number) =>
    i === 0
      ? '기본반은 지울 수 없음'
      : active.some((c) => assign[c.id] === cls.id)
        ? '크루 · 출석 기록이 있어 지울 수 없음'
        : undefined;

  useEffect(() => {
    onDirtyChange?.(changed > 0);
  }, [changed, onDirtyChange]);

  /** 저장한 값과 같아지면 고친 것에서 뺀다 — 되돌렸는데 「변경 1건」이 남지 않게. */
  function pickClass(id: string, classId: string) {
    setSaved(false);
    setDraftClass((d) => withDraft(d, id, classId === assign[id] ? undefined : classId));
  }
  function pickRole(id: string, nav: boolean) {
    setSaved(false);
    setDraftNav((d) => withDraft(d, id, nav === navigators.includes(id) ? undefined : nav));
  }
  // 여러 명을 골라 반 · 역할을 한 번에 — 고르는 즉시 저장 전 변경에 얹히고, 「저장」으로 반영한다(출석부 일괄 변경과 같은 방식).
  // 「적용」 버튼은 두지 않는다 — 드롭다운에서 고른 것이 곧 적용이다 (2026-10-17 기획 결정)
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());
  const [announce, setAnnounce] = useState('');
  // 보이는 줄만 센다 — 필터로 숨긴 사람까지 바뀌면 안 된다
  const selected = shown.filter((c) => checkedIds.has(c.id));
  const allPicked = shown.length > 0 && selected.length === shown.length;
  function pick(id: string) {
    setCheckedIds((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function pickAll() {
    setCheckedIds(allPicked ? new Set() : new Set(shown.map((c) => c.id)));
  }
  /** 고른 사람 모두의 반 또는 역할을 바꾼다. 선택은 그대로 둔다 — 반과 역할을 이어서 바꿀 수 있게. */
  function applyBulk(change: { classId?: string; role?: 'crew' | 'navigator' }) {
    if (selected.length === 0) return;
    for (const c of selected) {
      if (change.classId) pickClass(c.id, change.classId);
      if (change.role) pickRole(c.id, change.role === 'navigator');
    }
    setAnnounce(`${selected.length}명에 적용했습니다. 저장을 눌러야 반영됩니다.`);
  }

  function discard() {
    setDraftClass({});
    setDraftNav({});
  }
  function save() {
    // TODO(api): PATCH …/participants 한 번 — 바뀐 줄만 changes[] 로 보낸다
    for (const [id, classId] of Object.entries(draftClass)) onAssign(id, classId);
    for (const [id, nav] of Object.entries(draftNav)) if (nav !== navigators.includes(id)) onToggleNavigator(id);
    discard();
    setSaved(true);
  }

  return (
    <div className='flex flex-col gap-6'>
      <OwnerCaptainField value={ownerCaptainId} onChange={onOwnerCaptainChange} />
      {grouping && (
        <section data-anno='class:1'>
          <div className='flex flex-wrap items-center gap-2'>
            <h2 className='flex items-baseline gap-2 type-title-lg'>
              반<span className='tnum type-label-lg text-fg-muted'>{classes.length}</span>
            </h2>
            <span className='ml-auto flex flex-wrap items-center gap-2'>
              {suggestBlocked && (
                <span id={suggestReasonId} className='type-body-sm text-fg-muted'>
                  {suggestBlocked}
                </span>
              )}
              <Button
                size='sm'
                variant='secondary'
                data-anno='suggest:1'
                disabled={suggestBlocked !== undefined}
                aria-describedby={suggestBlocked ? suggestReasonId : undefined}
                onClick={() => setSuggestOpen(true)}
              >
                반 편성안 만들기
              </Button>
              <Button
                size='sm'
                variant='secondary'
                leadingIcon={<Plus size={15} />}
                disabled={adding || changed > 0}
                aria-describedby={dirtyReason}
                onClick={() => setRenaming({ id: NEW_CLASS, title: '', touched: false })}
              >
                반 추가
              </Button>
            </span>
          </div>
          <ul data-anno='class:1-1' className='mt-2 flex flex-col gap-2'>
            {classes.map((cls, i) => (
              <li key={cls.id} className='card px-4 py-3'>
                {renaming?.id === cls.id ? (
                  editor(cls)
                ) : (
                  <div className='flex flex-wrap items-baseline gap-x-3 gap-y-1'>
                    <span className='type-label-lg'>{classLabel(cls)}</span>
                    {/* 첫 반 = 기본반. 스터디를 만들 때 생기고, 새로 신청한 크루가 여기로 들어온다 */}
                    {/* 이름이 그대로 「기본반」이면 표시를 겹쳐 달지 않는다 */}
                    {i === 0 && classLabel(cls) !== '기본반' && (
                      <span data-anno='class:1-5'>
                        <Badge tone='neutral'>기본반</Badge>
                      </span>
                    )}
                    <span className='tnum type-body-sm text-fg-secondary'>
                      {active.filter((c) => assign[c.id] === cls.id).length}명
                    </span>
                    <span className='ml-auto flex flex-wrap items-center gap-2'>
                      {deleteBlocked(cls, i) && (
                        <span id={`${deleteReasonId}-${cls.id}`} className='type-body-sm text-fg-muted'>
                          {deleteBlocked(cls, i)}
                        </span>
                      )}
                      <Button
                        size='sm'
                        variant='secondary'
                        data-anno='class:1-2'
                        aria-label={`${classLabel(cls)} 수정`}
                        disabled={changed > 0}
                        aria-describedby={dirtyReason}
                        onClick={() => setRenaming({ id: cls.id, title: cls.title, touched: false })}
                      >
                        수정
                      </Button>
                      <Button
                        size='sm'
                        variant='danger'
                        data-anno='class:1-3'
                        aria-label={`${classLabel(cls)} 삭제`}
                        disabled={changed > 0 || deleteBlocked(cls, i) !== undefined}
                        aria-describedby={
                          [dirtyReason, deleteBlocked(cls, i) && `${deleteReasonId}-${cls.id}`]
                            .filter(Boolean)
                            .join(' ') || undefined
                        }
                        onClick={() => setDeleting(cls)}
                      >
                        삭제
                      </Button>
                    </span>
                  </div>
                )}
              </li>
            ))}
            {/* 「반 추가」 — 목록 맨 아래 새 카드가 입력칸으로 열린다. 저장해야 반이 생긴다 */}
            {adding && <li className='card px-4 py-3'>{editor(undefined)}</li>}
          </ul>
        </section>
      )}
      <Modal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title='반 삭제'
        footer={
          <>
            <Button variant='secondary' onClick={() => setDeleting(null)}>
              취소
            </Button>
            <Button
              variant='danger'
              onClick={() => {
                if (deleting) onRemoveClass(deleting.id);
                setDeleting(null);
              }}
            >
              삭제
            </Button>
          </>
        }
      >
        <p data-anno='class:1-3'>
          이 반을 삭제하시겠습니까? 「{deleting ? classLabel(deleting) : ''}」에 연결된 회차도 삭제되며 되돌릴 수
          없습니다.
        </p>
      </Modal>
      {grouping && suggestOpen && (
        <ClassSuggestDialog
          open
          onClose={() => setSuggestOpen(false)}
          targets={suggestTargets}
          targetNavigators={suggestTargets.filter((c) => navigators.includes(c.id)).map((c) => c.id)}
          existing={suggestExisting}
          takenTitles={classes.map((c) => c.title)}
          zones={suggestZones}
          unscheduledDefault={unscheduledDefault}
          unscheduledExisting={suggestUnscheduled}
          emptyUnscheduled={emptyUnscheduled}
          onApply={applySuggest}
        />
      )}
      {grouping && active.length > 0 && (
        <AvailabilityBoard people={people} pick={timePick} onPick={setTimePick} rosterId='crew-roster' />
      )}
      <section id='crew-roster' data-anno='attendee:3' className='scroll-mt-20'>
        {/* 시간대 필터는 제목 줄 오른쪽 끝, 반 필터는 제목 아래 줄. 두 칸 모두 sm(32px) */}
        <div className='flex flex-wrap items-center justify-between gap-x-3 gap-y-2'>
          <h2 data-anno='attendee:3-1' className='flex items-baseline gap-2 type-title-lg'>
            참여 크루
            {/* 반 제목 옆 개수와 같은 모양 — 숫자만. 필터와 상관없이 전체 인원 */}
            <span className='tnum type-label-lg text-fg-muted'>{active.length}</span>
          </h2>
          <TimeZonePicker
            data-anno='attendee:3-3'
            className='w-64'
            label='시간대'
            hideLabel
            size='sm'
            value={regionFilter}
            onChange={setRegionFilter}
            options={[
              { value: 'all', label: '전체 시간대' },
              ...zoneOptions.map((zone) => ({ value: zone, label: crewZoneLabel(zone) })),
            ]}
          />
        </div>
        {/* 반이 하나면 반 필터는 거를 것이 없다. 참여 가능 시간 표에서 고른 시각은 반 수와 상관없이 보인다 */}
        {(classes.length > 1 || timePick) && (
          <div className='mt-2 flex flex-wrap items-center gap-2'>
            {classes.length > 1 && (
              <FilterSelect
                label='반'
                value={classFilter}
                onChange={setClassFilter}
                options={classes.map((c) => ({ value: c.id, label: classLabel(c) }))}
              />
            )}
            {timePick && (
              <span
                data-anno='class:4'
                className='inline-flex h-8 items-center gap-1 rounded-pill border border-brand bg-brand-subtle pl-3 pr-1 type-label-lg text-fg'
              >
                {pickLabel(timePick)}에 되는 크루 {shown.length}명
                <IconButton
                  size='xs'
                  variant='tertiary'
                  icon={<X />}
                  aria-label='시각 필터 풀기'
                  onClick={() => setTimePick(null)}
                />
              </span>
            )}
          </div>
        )}
        <div className='mt-2'>
          <TableCard
            // 명단이 길어도 작업 바와 가로 스크롤 막대가 화면 안에 있게 — 여러 줄을 한 번에 고르는 표라 페이지로 나누지 않는다
            fitScreen
            top={
              // 표 맨 위 작업 바 — 한 줄. 왼쪽은 고른 크루에 하는 일, 오른쪽은 저장 (POL-0008). 일정 · 출석 표와 같은 자리 · 같은 모양
              grouping && active.length > 0 ? (
                <TableActionBar
                  className='top-[var(--table-action-bar-top,4rem)] bottom-auto border-b border-border bg-surface-raised px-4'
                  data-anno='attendee:3-7'
                  selection={
                    <>
                      <SelectionCount count={selected.length} unit='명' />
                      {grouping && classes.length > 1 && (
                        <BulkSelect
                          label='바꿀 반'
                          placeholder='반 변경'
                          options={classes.map((c) => ({ value: c.id, label: classLabel(c) }))}
                          disabled={selected.length === 0}
                          onPick={(v) => applyBulk({ classId: v })}
                        />
                      )}
                      {grouping && (
                        <BulkSelect
                          label='바꿀 역할'
                          placeholder='역할 변경'
                          options={[
                            { value: 'crew', label: '크루' },
                            { value: 'navigator', label: '네비게이터' },
                          ]}
                          disabled={selected.length === 0}
                          onPick={(v) => applyBulk({ role: v as 'crew' | 'navigator' })}
                        />
                      )}
                      {selected.length > 0 && (
                        <Button size='sm' variant='tertiary' onClick={() => setCheckedIds(new Set())}>
                          선택 해제
                        </Button>
                      )}
                    </>
                  }
                  save={
                    grouping && (
                      <span data-anno='attendee:3-5' className='flex items-center gap-2'>
                        <span role='status' className='type-label-sm text-fg-muted'>
                          {saved && changed === 0 ? '저장되었습니다.' : ''}
                        </span>
                        {changed > 0 && (
                          <Button variant='tertiary' size='sm' onClick={discard}>
                            변경 취소
                          </Button>
                        )}
                        <Button size='sm' onClick={save} disabled={changed === 0}>
                          저장
                        </Button>
                      </span>
                    )
                  }
                />
              ) : undefined
            }
          >
            <thead>
              <tr>
                {grouping && (
                  <th data-anno='attendee:3-6' className='w-8'>
                    <SelectAll
                      label='보이는 크루 전체 선택'
                      checked={allPicked}
                      partial={selected.length > 0 && !allPicked}
                      onChange={pickAll}
                    />
                  </th>
                )}
                <th className='whitespace-nowrap'>닉네임</th>
                {/* 고치는 칸(반 · 역할)을 왼쪽에 — 좁은 화면에서 넘쳐 가려지는 것이 디스코드 칸이 되게 한다 */}
                {grouping && (
                  <>
                    <th className='whitespace-nowrap'>반</th>
                    <th className='whitespace-nowrap'>역할</th>
                    <th data-anno='class:5' className='whitespace-nowrap'>
                      참여 가능 요일
                    </th>
                  </>
                )}
                <th className='whitespace-nowrap'>시간대</th>
                <th className='whitespace-nowrap'>디스코드 닉네임</th>
                <th className='whitespace-nowrap'>디스코드</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                // 고친 줄은 옅게 칠한다 — 저장 전인 것이 한눈에 보인다
                <tr key={c.id} className={changedIds.has(c.id) ? 'bg-brand-subtle/40' : undefined}>
                  {grouping && (
                    <td className='w-8'>
                      <Checkbox
                        label={`${c.name} 선택`}
                        hideLabel
                        checked={checkedIds.has(c.id)}
                        onChange={() => pick(c.id)}
                      />
                    </td>
                  )}
                  <td className='whitespace-nowrap font-semibold'>{c.name}</td>
                  {grouping && (
                    <>
                      <td data-anno='class:2' className='whitespace-nowrap'>
                        {/* 반 이동 = 이 값 변경. 칸 너비가 아니라 글자 너비로 — 화살표가 상자 안에 붙게 감싼다 */}
                        <div className='inline-flex'>
                          <ClassPick classes={classes} value={classOf(c.id)} onChange={(id) => pickClass(c.id, id)} />
                        </div>
                      </td>
                      <td data-anno='attendee:3-2' className='whitespace-nowrap'>
                        <div className='inline-flex'>
                          <RolePick
                            name={c.name}
                            navigator={isNavigator(c.id)}
                            onChange={(nav) => pickRole(c.id, nav)}
                          />
                        </div>
                      </td>
                      {/* 본인이 고른 현지 요일 그대로 — 기준 시간대로 옮기면 하루가 이틀에 걸친다 */}
                      <td className='whitespace-nowrap text-fg-secondary'>{availableDaysText(dummyDays(c)) || '-'}</td>
                    </>
                  )}
                  <td className='whitespace-nowrap text-fg-secondary'>
                    {crewZoneLabel(crewTimeZone(c) ?? UNKNOWN_ZONE)}
                  </td>
                  {/* 디스코드에서 이 사람을 찾을 때 쓰는 이름 — 신청할 때 받은 서버 별명 */}
                  <td
                    data-anno='attendee:3-4'
                    className='max-w-64 truncate text-fg-secondary'
                    title={c.discordNickname || undefined}
                  >
                    {c.discordNickname || '-'}
                  </td>
                  {/*
                    별명은 **신청서에 적어 낸 이름**이고 이쪽은 **계정 그 자체**다. 둘은 다를 수 있다.
                    아이디는 가린 채로 두고 필요한 줄만 펼친다 — 유저 목록과 같은 규칙 (POL-0007).
                  */}
                  <DiscordCell email={c.email} />
                </tr>
              ))}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={grouping ? 8 : 4} className='text-center text-fg-muted'>
                    {active.length === 0 ? '아직 크루가 없습니다.' : '조건에 맞는 크루가 없습니다.'}
                  </td>
                </tr>
              )}
            </tbody>
          </TableCard>
        </div>
        <p className='sr-only' aria-live='polite'>
          {announce}
        </p>
      </section>
    </div>
  );
}

/**
 * 이 스터디에서의 역할 — 크루(기본) · 네비게이터. 캡틴이 정한다.
 *
 * 옆 「반」 칸과 같은 드롭다운이다. 누를 때마다 바뀌는 배지는 바꿀 수 있다는 것이 안 보이고,
 * 잘못 눌러도 권한이 바로 넘어간다.
 *
 * **역할은 스터디마다 따로 선다.** 네비게이터는 이 스터디에 한해 정보 수정·공지·출석 현황 수정을
 * 할 수 있고, 다른 스터디에서는 크루일 뿐이다.
 */
function RolePick({
  name,
  navigator,
  onChange,
}: {
  name: string;
  navigator: boolean;
  onChange: (navigator: boolean) => void;
}) {
  return (
    <Select
      size='sm'
      aria-label={`${name} 역할`}
      value={navigator ? 'navigator' : 'crew'}
      onChange={(ev) => onChange(ev.target.value === 'navigator')}
      // 네비게이터는 몇 안 된다 — 긴 명단에서 바로 눈에 띄게 테두리를 칠한다
      className={cx(
        'w-auto',
        navigator ? 'border-brand font-semibold text-fg' : 'border-border-strong text-neutral-900',
      )}
    >
      <option value='crew'>크루</option>
      <option value='navigator'>네비게이터</option>
    </Select>
  );
}

/** 고친 값 한 칸을 넣거나(값) 뺀다(undefined). */
function withDraft<T>(drafts: Record<string, T>, id: string, value: T | undefined): Record<string, T> {
  const next = { ...drafts };
  if (value === undefined) delete next[id];
  else next[id] = value;
  return next;
}

/**
 * 담당 캡틴 — 스터디당 한 명, 캡틴 계정 중에서 고른다. 명부(참여 크루)와 상관없다.
 *
 * 명단의 반 · 역할처럼 모았다가 「저장」하지 않고 **고르는 즉시 저장**한다 — 명부 행이 아니라 스터디 한 칸이고,
 * 한 번에 한 명만 바뀐다. 저장되기 전에는 지금 값 그대로 두고 옆에서 하나가 돈다 (유저 지면 권한 바꾸기와 같다).
 */
function OwnerCaptainField({ value, onChange }: { value: string; onChange: (captainId: string) => void }) {
  const [saving, setSaving] = useState(false);
  const options = captainOptions();
  function pick(next: string) {
    if (next === value) return;
    setSaving(true);
    // TODO(api): PATCH /api/admin/studies/{studyId}/owner-captain { accountId }
    window.setTimeout(() => {
      setSaving(false);
      onChange(next);
      toast.success('담당 캡틴을 바꿨습니다.');
    }, 600);
  }
  return (
    <section data-anno='attendee:4' className='card flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3'>
      <div className='flex items-center gap-1.5'>
        <h2 className='type-title-md'>담당 캡틴</h2>
        <span data-anno='attendee:4-2' className='inline-flex'>
          <HelpPopover label='담당 캡틴 설명'>
            신청 폼 수정 · 참여 중단 · 사이트 일정 관리를 맡습니다. 참여하지 않아도 됩니다.
          </HelpPopover>
        </span>
      </div>
      <div className='flex items-center gap-2'>
        <Select
          size='sm'
          data-anno='attendee:4-1'
          aria-label='담당 캡틴'
          value={value}
          disabled={saving}
          onChange={(ev) => pick(ev.target.value)}
          className='w-auto border-border-strong text-neutral-900'
        >
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </Select>
        {saving && <Loader2 size={16} className='animate-spin text-fg-muted' aria-label='저장 중' />}
      </div>
    </section>
  );
}

/** 「반 추가」로 연 새 카드의 자리 표시 id — 저장하면 진짜 id 를 받는다. */
const NEW_CLASS = '__new__';

/** 명단 필터 드롭다운(반 · 시간대). 값이 있으면 테두리로 드러낸다 — 걸러진 채로 명단을 오독하지 않게. */
function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <Select
      size='sm'
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      // 걸러 낸 축은 브랜드 테두리 · 굵은 글씨로 드러낸다
      className={cx(
        'w-auto shrink-0',
        value === 'all' ? 'border-border-strong text-fg-secondary' : 'border-brand font-semibold text-fg',
      )}
    >
      <option value='all'>{value === 'all' ? label : `${label} 전체`}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Select>
  );
}

/** 반 고르기. 반이 하나면 고를 것이 없으므로 이름만 적는다. */
function ClassPick({
  classes,
  value,
  onChange,
}: {
  classes: StudyClass[];
  value: string | undefined;
  onChange: (id: string) => void;
}) {
  if (classes.length === 0) return <span className='type-label-sm text-fg-muted'>반 없음</span>;
  if (classes.length === 1) return <span className='type-body-sm text-fg-secondary'>{classLabel(classes[0]!)}</span>;
  return (
    <Select
      size='sm'
      aria-label='반'
      value={value ?? classes[0]!.id}
      onChange={(ev) => onChange(ev.target.value)}
      className='w-auto text-neutral-900'
    >
      {classes.map((c) => (
        <option key={c.id} value={c.id}>
          {classLabel(c)}
        </option>
      ))}
    </Select>
  );
}
