'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import {
  DEFAULT_TIME,
  MIN_CLASS_SIZE,
  fitStatus,
  localSlot,
  suggestClasses,
  type DraftClass,
  type ExistingClass,
  type SuggestCrew,
  type SuggestResult,
  type UnassignedReason,
} from '@console/lib/class-suggest';
import { CLASS_TITLE_MAX } from '@console/lib/classes';
import { zoneSymbol } from '@core/lib/schedule-timezone';
import { Badge, Button, Input, Modal, Select, TimePicker } from '@studyclub/ui';
import { WEEKDAY_KEYS, WEEKDAY_LABELS_KO, availableDaysText } from '@studyclub/utils';
import { TriangleAlert } from 'lucide-react';

/** 적용할 편성 — 부모가 반을 만들고(새 반), 크루를 옮기고, 네비게이터를 지정한다. 요일은 0 = 월 … 6 = 일 */
export type SuggestPlan = {
  newClasses: { key: string; title: string; days: number[]; time: string; zone: string }[];
  /** 크루 id → 반 key (새 반 key 또는 `existing-{id}`). 기본반에 남는 크루는 들지 않는다 */
  moves: Record<string, string>;
  /** 반 key → 네비게이터 크루 id */
  navigators: Record<string, string>;
};

const UNASSIGNED = '';
const DAY_OPTIONS = WEEKDAY_KEYS.map((k, i) => ({ value: String(i), label: WEEKDAY_LABELS_KO[k] }));
const REASON: Record<UnassignedReason, string> = {
  noDays: '신청서에 참여 가능 요일이 없습니다',
  noClass: '현지 7 ~ 24시 안에 열리는 반이 없습니다',
};
const FIT_LABEL = { otherDay: '희망 요일과 다름', outsideHours: '가능 시간 밖' } as const;

function dayLabel(day: number) {
  return WEEKDAY_LABELS_KO[WEEKDAY_KEYS[day]!];
}

const hhmm = (hour: number, minute: number) => `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

/** 「매주 월 20:00 KST」 */
export function slotText(cls: Pick<DraftClass, 'days' | 'time' | 'zone'>) {
  return `매주 ${cls.days.map(dayLabel).join(' · ')} ${cls.time} ${zoneSymbol(cls.zone)}`;
}

type Draft = SuggestResult & { navigators: Record<string, string> };

/**
 * 반 편성안 — 기본반에 남은 크루를 참여 가능 요일로 나눈 안을 보고, 고친 뒤 적용한다 (ST-046).
 * 계산은 `suggestClasses`(규칙만). 적용 전까지 아무것도 저장하지 않는다.
 */
export function ClassSuggestDialog({
  open,
  onClose,
  targets,
  existing,
  takenTitles,
  zones,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  /** 편성 대상 — 기본반에 남은 크루 */
  targets: SuggestCrew[];
  /** 시각이 정해진 기존 반. 기본반도 시각이 있으면 든다(`isDefault`) */
  existing: ExistingClass[];
  /** 이 스터디의 반 제목 전체 — 새 반 이름이 겹치지 않게 */
  takenTitles: string[];
  /** 반 시간대 후보 */
  zones: string[];
  onApply: (plan: SuggestPlan) => void;
}) {
  const now = useMemo(() => new Date(), []);
  const [count, setCount] = useState<'auto' | number>('auto');
  const make = (c: 'auto' | number): Draft => ({
    ...suggestClasses({ crew: targets, zones, existing, takenTitles, count: c, now }),
    navigators: {},
  });
  // TODO(api): 창을 열 때와 「다시 만들기」 · 반 개수를 바꿀 때 GET …/participants 로 명단을 새로 받아 계산한다
  const [draft, setDraft] = useState<Draft>(() => make('auto'));
  const [step, setStep] = useState<'edit' | 'confirm' | 'applying'>('edit');
  const [touched, setTouched] = useState(false);
  // 스크린리더에 알릴 말 — 크루를 옮겼을 때 · 경고 수가 바뀌었을 때
  const [announce, setAnnounce] = useState('');
  // 크루를 옮기면서 경고 수도 바뀌면 두 안내를 한 문장으로 합친다 — 나중 안내가 앞 안내를 덮지 않게
  const moveNote = useRef('');

  const bodyRef = useRef<HTMLDivElement>(null);
  const applyRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const [focusTarget, setFocusTarget] = useState<{ kind: 'invalid' | 'move'; id?: string; n: number } | null>(null);

  const byId = new Map(targets.map((c) => [c.id, c]));
  const membersOf = (key: string) => targets.filter((c) => draft.placement[c.id] === key);
  const sizeOf = (cls: DraftClass) => cls.baseCount + membersOf(cls.key).length;
  const unplaced = targets.filter((c) => !draft.placement[c.id]);
  const reasonOf = (id: string) => {
    const computed = draft.unassigned.find((u) => u.id === id);
    return computed ? REASON[computed.reason] : '배정 안 함으로 옮겼습니다';
  };
  const newClasses = draft.classes.filter((cls) => !cls.existingId);
  const newIndex = (key: string) => newClasses.findIndex((c) => c.key === key) + 1;
  const nameOf = (cls: DraftClass) => (cls.existingId ? cls.title : cls.title.trim() || `새 반 ${newIndex(cls.key)}`);
  // 크루가 없는 새 반은 만들지 않는다
  const created = newClasses.filter((cls) => membersOf(cls.key).length > 0);
  const defaultClass = draft.classes.find((cls) => cls.isDefault);
  const staying = defaultClass ? membersOf(defaultClass.key).length : 0;
  const moved = targets.filter((c) => draft.placement[c.id] && draft.placement[c.id] !== defaultClass?.key).length;

  function regenerate(c: 'auto' | number) {
    setCount(c);
    setDraft(make(c));
    setTouched(false);
  }
  function patchClass(key: string, patch: Partial<DraftClass>) {
    setDraft((d) => ({ ...d, classes: d.classes.map((cls) => (cls.key === key ? { ...cls, ...patch } : cls)) }));
  }
  function moveCrew(id: string, key: string) {
    const crew = byId.get(id);
    const target = draft.classes.find((cls) => cls.key === key);
    setDraft((d) => {
      const placement = { ...d.placement };
      if (key === UNASSIGNED) delete placement[id];
      else placement[id] = key;
      // 옮긴 크루가 옛 반 네비게이터였으면 푼다
      const navigators = Object.fromEntries(Object.entries(d.navigators).filter(([, crewId]) => crewId !== id));
      return { ...d, placement, navigators };
    });
    const note = target
      ? `${nameOf(target)}에 ${crew?.name ?? ''} 크루를 넣었습니다.`
      : `${crew?.name ?? ''} 크루를 배정 못 함 목록으로 옮겼습니다.`;
    moveNote.current = note;
    setAnnounce(note);
    // 줄이 다른 반으로 다시 그려져 포커스가 사라진다 — 새 자리의 그 크루 칸으로 돌린다
    setFocusTarget({ kind: 'move', id, n: Date.now() });
  }

  // 검증 — 새 반 제목은 비울 수 없고, 이 스터디의 다른 반 · 만들 새 반과 겹칠 수 없다(대소문자 무시). 시각도 비울 수 없다
  function titleError(cls: DraftClass): string | undefined {
    const title = cls.title.trim();
    if (!title) return '반 제목을 입력해 주세요.';
    const others = [...takenTitles, ...created.filter((c) => c.key !== cls.key).map((c) => c.title)].map((t) =>
      t.trim().toLowerCase(),
    );
    if (others.includes(title.toLowerCase())) return '같은 이름의 반이 있습니다.';
    return undefined;
  }
  const invalid = created.some((cls) => titleError(cls) || !cls.time);

  // 경고 — 적용은 그대로 할 수 있다
  const warnings: string[] = [];
  const onlyNew = draft.classes.length > 0 && draft.classes.every((cls) => !cls.existingId);
  if (onlyNew && draft.classes.length === 1 && draft.population < MIN_CLASS_SIZE) {
    warnings.push(`크루가 ${MIN_CLASS_SIZE}명보다 적어 반 하나로 편성했습니다. 스터디를 열지는 캡틴이 정합니다.`);
  } else {
    const small = draft.classes.filter((cls) => sizeOf(cls) > 0 && sizeOf(cls) < MIN_CLASS_SIZE);
    if (small.length > 0)
      warnings.push(
        `${MIN_CLASS_SIZE}명보다 적은 반: ${small.map((cls) => `${nameOf(cls)} ${sizeOf(cls)}명`).join(' · ')}. 몇 명이 빠지면 반을 유지하기 어렵습니다.`,
      );
  }
  if (count !== 'auto' && count > draft.recommended && count > existing.length) {
    warnings.push(`크루 ${draft.population}명이면 반 ${draft.recommended}개를 권장합니다.`);
  }

  // 경고 수가 바뀔 때만 알린다 — 목록 전체를 다시 읽히지 않게
  const warningCount = warnings.length;
  const lastWarningCount = useRef(warningCount);
  useEffect(() => {
    if (warningCount === lastWarningCount.current) return;
    lastWarningCount.current = warningCount;
    const count = warningCount > 0 ? `경고 ${warningCount}개` : '경고가 없습니다';
    setAnnounce(moveNote.current ? `${moveNote.current} ${count}` : count);
  }, [warningCount]);
  // 이번 렌더의 이동 안내는 여기서 끝난다
  useEffect(() => {
    moveNote.current = '';
  });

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
        : root?.querySelector<HTMLElement>(`[data-move-crew="${focusTarget.id}"]`);
    el?.focus();
  }, [focusTarget]);

  const countMax = Math.max(draft.recommended, Math.min(10, draft.population));
  const countMin = Math.max(1, existing.length);
  const countOptions = [
    { value: 'auto', label: `자동 (권장 ${draft.recommended}개)` },
    ...Array.from({ length: Math.max(0, countMax - countMin + 1) }, (_, i) => ({
      value: String(countMin + i),
      label: `${countMin + i}개`,
    })),
  ];
  const classOptions = [
    ...draft.classes.map((cls) => ({ value: cls.key, label: cls.isDefault ? `${nameOf(cls)} (기본반)` : nameOf(cls) })),
    { value: UNASSIGNED, label: '배정 안 함' },
  ];
  // 결과 반 수의 까닭 — 일어난 일을 모두 한 문장에
  const reasons = [
    draft.extra > 0 && '갈 반이 없는 크루에게 반을 더 만들고',
    draft.merged > 0 && '5명이 안 되는 반을 합쳐',
    draft.short > 0 && draft.extra === 0 && '크루가 되는 시각이 모자라',
  ].filter(Boolean);
  const resultNote =
    draft.classes.length > 0 && reasons.length > 0
      ? `${reasons.join(' ')} 반 ${draft.classes.length}개로 편성했습니다.`
      : undefined;

  function apply() {
    setStep('applying');
    // TODO(api): 새 반마다 POST /api/admin/studies/{id}/groups { name } → PATCH …/groups/{groupId} { daysOfWeek, startTime, timezone }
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
        navigators: draft.navigators,
      });
    }, 600);
  }

  const crewRow = (c: SuggestCrew, cls: DraftClass | undefined) => {
    const local = cls ? localSlot(c, cls, now) : null;
    const status = cls ? fitStatus(c, cls, now) : 'fits';
    return (
      <li key={c.id} data-anno='suggest:3-6' className='flex flex-wrap items-center gap-x-3 gap-y-1 py-2'>
        <span className='min-w-0 type-label-lg'>{c.name}</span>
        <span className='type-body-sm text-fg-muted'>
          {local && `현지 ${dayLabel(local.weekday)} ${hhmm(local.hour, local.minute)} ${zoneSymbol(local.zone)} · `}
          신청서 {availableDaysText(c.days) || '-'}
        </span>
        {status !== 'fits' && (
          <span data-anno='suggest:3-7' className='inline-flex items-center gap-1 type-label-sm text-warning-fg'>
            <TriangleAlert size={14} aria-hidden />
            {FIT_LABEL[status]}
          </span>
        )}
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

  const footer =
    step === 'edit' ? (
      <div key='edit' data-anno='suggest:5' className='flex w-full flex-wrap items-center gap-2'>
        <Button variant='tertiary' size='md' data-anno='suggest:5-1' onClick={() => regenerate(count)}>
          다시 만들기
        </Button>
        <span className='ml-auto flex gap-2'>
          <Button variant='secondary' onClick={onClose}>
            취소
          </Button>
          <Button
            ref={applyRef}
            data-anno='suggest:5-2'
            disabled={created.length === 0 && moved === 0 && Object.keys(draft.navigators).length === 0}
            onClick={() => {
              setTouched(true);
              if (invalid) setFocusTarget({ kind: 'invalid', n: Date.now() });
              else setStep('confirm');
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
      description={
        step === 'edit'
          ? `기본반에 남은 크루 ${targets.length}명을 참여 가능 요일로 나눴습니다. 고친 뒤 적용해야 저장됩니다.`
          : undefined
      }
      size='lg'
      footer={footer}
    >
      <div ref={bodyRef}>
        <p role='status' className='sr-only'>
          {step === 'applying' ? '적용하는 중입니다.' : announce}
        </p>
        {step === 'edit' ? (
          <div data-anno='suggest:2' className='flex flex-col gap-4'>
            <div className='flex flex-wrap items-end gap-x-4 gap-y-2'>
              <div data-anno='suggest:2-1' className='w-44'>
                <Select
                  size='sm'
                  label='반 개수'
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
              <p data-anno='suggest:2-2' className='type-body-sm text-fg-secondary'>
                크루 가능 시간은 평일 저녁(현지 17 ~ 24시) · 주말 낮과 저녁(현지 7 ~ 24시)으로 봅니다. 반 시간대{' '}
                {zones.map(zoneSymbol).join(' · ')}
              </p>
            </div>
            {(resultNote || existing.length > 0) && (
              <p className='-mt-2 type-body-sm text-fg-muted'>
                {[
                  existing.length > 0 && `반 개수는 시각이 정해진 기본반 · 기존 반 ${existing.length}개를 포함합니다.`,
                  resultNote,
                ]
                  .filter(Boolean)
                  .join(' ')}
              </p>
            )}

            {warnings.length > 0 && (
              <ul data-anno='suggest:2-3' className='flex flex-col gap-1 rounded-card bg-warning-bg px-4 py-3'>
                {warnings.map((w) => (
                  <li key={w} className='flex items-start gap-2 type-body-sm text-warning-fg'>
                    <TriangleAlert size={16} aria-hidden className='mt-0.5 shrink-0' />
                    {w}
                  </li>
                ))}
              </ul>
            )}

            {draft.classes.length === 0 ? (
              <p className='type-body-md text-fg-secondary'>
                참여 가능 요일을 고른 크루가 없어 편성안을 만들 수 없습니다.
              </p>
            ) : (
              <ul data-anno='suggest:3' className='flex flex-col gap-3'>
                {draft.classes.map((cls) => {
                  const members = membersOf(cls.key);
                  const isNew = !cls.existingId;
                  const n = newIndex(cls.key);
                  const titleErr = touched && isNew && members.length > 0 ? titleError(cls) : undefined;
                  const timeErr =
                    touched && isNew && members.length > 0 && !cls.time ? '시각을 입력해 주세요.' : undefined;
                  return (
                    <li key={cls.key} className='card px-4 py-3'>
                      <div className='flex flex-wrap items-start gap-x-3 gap-y-2'>
                        <span data-anno='suggest:3-1' className='pt-1.5'>
                          <Badge tone='neutral'>{isNew ? '새 반' : cls.isDefault ? '기본반' : '기존'}</Badge>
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
                        {isNew ? (
                          <div data-anno='suggest:3-3' className='flex flex-wrap items-start gap-1.5'>
                            <div className='w-20'>
                              <Select
                                size='sm'
                                aria-label={`새 반 ${n} 요일`}
                                value={String(cls.days[0] ?? 0)}
                                onChange={(ev) => {
                                  const day = Number(ev.target.value);
                                  const wasDefault =
                                    cls.time === DEFAULT_TIME.weekday || cls.time === DEFAULT_TIME.weekend;
                                  // 기본 시각을 그대로 두었으면 평일 ↔ 주말을 바꿀 때 기본 시각도 따라간다
                                  patchClass(cls.key, {
                                    days: [day],
                                    ...(wasDefault
                                      ? { time: day >= 5 ? DEFAULT_TIME.weekend : DEFAULT_TIME.weekday }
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
                                aria-label={`새 반 ${n} 시각`}
                                value={cls.time}
                                error={timeErr}
                                onChange={(time) => patchClass(cls.key, { time })}
                              />
                            </div>
                            <div className='w-28'>
                              <Select
                                size='sm'
                                aria-label={`새 반 ${n} 반 시간대`}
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
                        <span data-anno='suggest:3-4' className='tnum ml-auto pt-1.5 type-body-sm text-fg-secondary'>
                          {sizeOf(cls)}명{cls.baseCount > 0 && ` (기존 ${cls.baseCount} + 새로 ${members.length})`}
                        </span>
                      </div>
                      {members.length > 0 ? (
                        <>
                          <div data-anno='suggest:3-5' className='mt-2 w-56'>
                            <Select
                              size='sm'
                              label='네비게이터'
                              aria-label={`${nameOf(cls)} 네비게이터`}
                              value={draft.navigators[cls.key] ?? ''}
                              onChange={(ev) =>
                                setDraft((d) => {
                                  const navigators = { ...d.navigators };
                                  if (ev.target.value) navigators[cls.key] = ev.target.value;
                                  else delete navigators[cls.key];
                                  return { ...d, navigators };
                                })
                              }
                            >
                              <option value=''>고르지 않음</option>
                              {members.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name}
                                </option>
                              ))}
                            </Select>
                          </div>
                          <ul className='mt-1 divide-y divide-border'>{members.map((c) => crewRow(c, cls))}</ul>
                        </>
                      ) : (
                        <p className='mt-2 type-body-sm text-fg-muted'>
                          {isNew
                            ? '크루가 없는 반은 만들지 않습니다.'
                            : cls.isDefault
                              ? '기본반 시각에 맞는 크루가 없습니다.'
                              : '이번 편성에서 새로 든 크루가 없습니다.'}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {unplaced.length > 0 && (
              <section data-anno='suggest:4' className='card px-4 py-3'>
                <h3 className='type-label-lg'>
                  배정 못 함 <span className='tnum text-fg-muted'>{unplaced.length}</span>
                </h3>
                <p className='type-body-sm text-fg-muted'>기본반에 그대로 남습니다.</p>
                <ul className='mt-1 divide-y divide-border'>
                  {unplaced.map((c) => (
                    <li key={c.id} className='flex flex-wrap items-center gap-x-3 gap-y-1 py-2'>
                      <span className='type-label-lg'>{c.name}</span>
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
            <p className='type-body-md'>
              {[
                created.length > 0
                  ? `새 반 ${created.length}개를 만들고 크루 ${moved}명을 옮깁니다.`
                  : moved > 0
                    ? `크루 ${moved}명을 옮깁니다.`
                    : '네비게이터만 지정합니다.',
                defaultClass && staying > 0 && `기본반 ${defaultClass.title}에 ${staying}명이 남습니다.`,
                defaultClass &&
                  staying > 0 &&
                  unplaced.length > 0 &&
                  `배정 못 한 ${unplaced.length}명도 기본반에 남습니다.`,
                defaultClass &&
                  staying === 0 &&
                  (unplaced.length > 0
                    ? `기본반 ${defaultClass.title} 시각에 맞는 크루는 없고, 배정 못 한 ${unplaced.length}명만 기본반에 남습니다.`
                    : `기본반 ${defaultClass.title}에는 남는 크루가 없습니다. 기본반 회차는 그대로 남습니다.`),
                !defaultClass && unplaced.length > 0 && `배정 못 한 ${unplaced.length}명은 기본반에 남습니다.`,
              ]
                .filter(Boolean)
                .join(' ')}
            </p>
            <ul className='flex flex-col gap-1'>
              {draft.classes
                .filter((cls) => membersOf(cls.key).length > 0)
                .map((cls) => (
                  <li key={cls.key} className='type-body-sm text-fg'>
                    {nameOf(cls)} · {slotText(cls)} ·{' '}
                    {cls.isDefault
                      ? `남는 크루 ${membersOf(cls.key).length}명`
                      : cls.existingId
                        ? `새로 ${membersOf(cls.key).length}명`
                        : `${membersOf(cls.key).length}명`}
                    {draft.navigators[cls.key] && ` · 네비게이터 ${byId.get(draft.navigators[cls.key]!)?.name ?? ''}`}
                  </li>
                ))}
            </ul>
            <p className='type-body-sm text-fg-muted'>
              회차는 만들지 않습니다. 적용한 뒤 일정 탭의 「회차 추가」로 만듭니다.
            </p>
          </div>
        )}
      </div>
    </Modal>
  );
}
