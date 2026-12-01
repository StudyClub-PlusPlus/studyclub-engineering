'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Input, Modal, FilterChip, TimePicker, DatePicker } from '@studyclub/ui';
import { localDateTime, relativeTimeChanges, scheduleZoneTitle } from '@studyclub/utils';
import { useForm } from 'react-hook-form';

import { FoldField } from './FoldField';
import { meetingSchema, type MeetingValues } from '@/features/schedule/form-schemas';
import {
  DEFAULT_TIME,
  defaultDate,
  defaultUntil,
  isKickoff,
  maxUntil,
  planDraft,
  previewOf,
  REPEAT_SPAN_LABEL,
  TITLE_MAX,
  type Meeting,
  type MeetingDraft,
  type Repeat,
  type ScheduleGroup,
} from '@/features/schedule/meetings';
import {
  addDaysYmd,
  dayLabel,
  dateWithDow,
  DOW_LABEL,
  dowOf,
  wallParts,
  zoneLabel,
  zoneTitle,
} from '@/features/schedule/time';
import { useDisplayTimeZone } from '@/lib/use-display-timezone';
import { resolveDateField } from '@/lib/wall-time';

const REPEAT_OPTIONS: { key: Repeat; label: string }[] = [
  { key: 'none', label: '반복 안 함' },
  { key: 'daily', label: '매일' },
  { key: 'weekly', label: '매주' },
];

/** 월요일부터 — 주간 일정과 같은 순서. */
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/**
 * 회차 추가 창 — 한 번 또는 매일 · 매주 반복 (PRD §7). 회차를 만드는 곳은 여기 하나다.
 * 시각은 반 시간대의 벽시계로 받는다. 저장은 UTC.
 */
export function AddMeetingDialog({
  group,
  existing,
  onCancel,
  onAdd,
}: {
  group: ScheduleGroup;
  existing: Meeting[];
  onCancel: () => void;
  onAdd: (input: { scheduledAts: string[]; title: string }, label: string) => void;
}) {
  const viewer = useDisplayTimeZone();
  const tz = group.time.tz;
  const schema = meetingSchema(existing, tz);
  const {
    watch,
    setValue,
    handleSubmit,
    trigger,
    formState: { errors, isSubmitted: touched },
  } = useForm<MeetingValues>({
    resolver: zodResolver(schema),
    defaultValues: initialDraft(group, existing),
  });
  const draft = watch();
  const { plan, ambiguous, errors: live } = planDraft(draft, existing, tz);

  function change(patch: Partial<MeetingDraft>) {
    const next = { ...draft, ...patch };
    if (patch.repeat && patch.repeat !== 'none' && !next.until) next.until = defaultUntil(next.date, patch.repeat);
    // 매주를 처음 고르면 시작 일자의 요일을 켜 둔다 — 빈 채로 두면 무엇을 눌러야 할지 모른다
    if (patch.repeat === 'weekly' && next.weekdays.length === 0 && next.date) next.weekdays = [dowOf(next.date)];
    for (const key of Object.keys(patch) as (keyof MeetingValues)[]) {
      setValue(key, next[key], { shouldDirty: true });
    }
    setValue('until', next.until, { shouldDirty: true });
    setValue('weekdays', next.weekdays, { shouldDirty: true });
    // 한 번 막힌 뒤에는 고치는 즉시 문구가 풀려야 한다
    if (touched) void trigger();
  }

  function toggleWeekday(d: number) {
    const on = draft.weekdays.includes(d);
    change({ weekdays: on ? draft.weekdays.filter((x) => x !== d) : [...draft.weekdays, d].sort() });
  }

  const submit = handleSubmit((draft) => {
    const plan = planDraft(draft, existing, tz).plan;
    if (!plan) return;
    const { from } = previewOf(plan, existing);
    const first = plan.dates[0];
    const last = plan.dates[plan.dates.length - 1];
    onAdd(
      { scheduledAts: plan.scheduledAts, title: draft.title },
      plan.dates.length === 1
        ? `${from}회차 · ${dayLabel(first)} ${draft.time}`
        : `회차 ${plan.dates.length}개 · ${dayLabel(first)} ~ ${dayLabel(last)} ${draft.time}`,
    );
  });

  const preview = plan ? previewOf(plan, existing) : undefined;
  const first = plan?.dates[0];
  const inputIso = resolveDateField(draft.date + 'T' + draft.time, tz, { pickedIso: draft.occurrences?.[draft.date] }).iso;
  const inputInstant = inputIso ? new Date(inputIso) : undefined;
  const timeChanges = plan ? relativeTimeChanges(plan.scheduledAts, tz, viewer) : [];

  return (
    <Modal
      open
      onClose={onCancel}
      title='회차 추가'
      description={`${group.title} · ${zoneTitle(tz, inputInstant)} 기준`}
      footer={
        <>
          <Button variant='secondary' onClick={onCancel}>
            취소
          </Button>
          <Button onClick={submit}>
            {plan && plan.dates.length > 1 ? `회차 ${plan.dates.length}개 추가` : '추가'}
          </Button>
        </>
      }
    >
      <div className='flex flex-col gap-4 py-2'>
        <div className='grid gap-3 sm:grid-cols-2'>
          <DatePicker
            label={draft.repeat === 'none' ? '일자' : '시작 일자'}
            required
            value={draft.date}
            error={errors.date?.message}
            onChange={(value) => change({ date: value })}
          />
          <TimePicker
            label={`시작 시각 (${zoneLabel(tz, inputInstant)})`}
            required
            value={draft.time}
            error={live.time ?? errors.time?.message}
            onChange={(time) => change({ time })}
          />
        </div>

        {inputInstant && viewer !== tz && (
          <p className='type-label-sm text-fg-muted' aria-live='polite'>
            {scheduleZoneTitle(viewer)} 기준 · {localDateTime(inputInstant, viewer)}
          </p>
        )}

        <div className='flex flex-col gap-1.5'>
          <span className='type-label-lg text-neutral-800'>반복</span>
          <div role='group' aria-label='반복' className='flex flex-wrap gap-1.5'>
            {REPEAT_OPTIONS.map((o) => (
              <FilterChip
                key={o.key}
                selected={draft.repeat === o.key}
                selectMode='single'
                onClick={() => change({ repeat: o.key })}
              >
                {o.label}
              </FilterChip>
            ))}
          </div>
          {draft.repeat === 'weekly' && (
            <div className='mt-1 flex flex-col gap-1'>
              <div role='group' aria-label='반복 요일' className='flex flex-wrap gap-1'>
                {WEEK_ORDER.map((d) => (
                  <FilterChip
                    key={d}
                    selected={draft.weekdays.includes(d)}
                    selectMode='single'
                    aria-label={`${DOW_LABEL[d]}요일`}
                    onClick={() => toggleWeekday(d)}
                    className='w-9 justify-center px-0'
                  >
                    {DOW_LABEL[d]}
                  </FilterChip>
                ))}
              </div>
              {errors.weekdays && <p className='type-label-sm text-error-700'>{errors.weekdays?.message}</p>}
            </div>
          )}
        </div>

        {draft.repeat !== 'none' && (
          <div className='sm:max-w-[18rem]'>
            <DatePicker
              label='종료일'
              labelHint={`이 날까지 · 시작부터 최대 ${REPEAT_SPAN_LABEL}`}
              required
              min={draft.date}
              max={maxUntil(draft.date)}
              value={draft.until}
              error={errors.until?.message}
              onChange={(value) => change({ until: value })}
            />
          </div>
        )}

        {ambiguous?.map(({ date, choices }) => (
          <FoldField
            key={date}
            date={date}
            choices={choices}
            value={draft.occurrences?.[date]}
            onChange={(iso) => change({ occurrences: { ...draft.occurrences, [date]: iso } })}
          />
        ))}
        {timeChanges.length > 0 && (
          <div className='type-label-sm text-warning-700' role='status'>
            {timeChanges.map((change) => (
              <p key={change.at}>
                {dateWithDow(wallParts(new Date(change.at), viewer).date)} 회차부터 {scheduleZoneTitle(viewer)}{' '}
                기준 {change.before} → {change.after} · 서머타임
              </p>
            ))}
          </div>
        )}
        <Input
          label='제목'
          labelHint={`선택 · ${draft.title.trim().length}/${TITLE_MAX}`}
          placeholder={draft.repeat === 'none' ? '예: 3장 저장소와 검색' : '반복하면 모든 회차에 같은 제목이 붙습니다'}
          value={draft.title}
          error={errors.title?.message}
          onChange={(ev) => change({ title: ev.target.value })}
        />

        <div className='rounded-control border border-border px-3.5 py-2.5 type-body-sm'>
          {plan && preview && first ? (
            <>
              <p className='font-semibold text-fg'>
                {plan.dates.length === 1 ? (
                  <>
                    <span className='tnum'>{preview.from}</span>회차로 추가됩니다
                  </>
                ) : (
                  <>
                    회차 <span className='tnum'>{plan.dates.length}</span>개 ·{' '}
                    <span className='tnum'>
                      {preview.from}~{preview.to}
                    </span>
                    회차로 추가됩니다
                  </>
                )}
              </p>
              <ul className='mt-1 flex flex-col gap-0.5 type-label-sm text-fg-secondary'>
                {plan.dates.length > 1 && (
                  <li className='tnum'>
                    {dayLabel(first)} ~ {dayLabel(plan.dates[plan.dates.length - 1])}
                  </li>
                )}
                {plan.skipped.length > 0 && (
                  <li className='text-warning-700'>
                    건너뜀 <b className='tnum'>{plan.skipped.length}</b>개:{' '}
                    {plan.skipped.map((s) => `${dayLabel(s.date)} ${s.reason}`).join(', ')}
                  </li>
                )}
                {preview.shifted > 0 && (
                  <li>
                    기존 회차 <b className='tnum'>{preview.shifted}</b>개의 번호가 뒤로 밀립니다.
                  </li>
                )}
                {preview.extendsTo && <li>마지막 회차 뒤라 스터디 기간이 {preview.extendsTo}까지 늘어납니다.</li>}
              </ul>
            </>
          ) : touched && errors.root?.message ? (
            <p className='font-semibold text-error-700'>{errors.root?.message}</p>
          ) : (
            <p className='text-fg-muted'>
              일자와 시작 시각을 정하면 몇 회차가 되는지 보여 드립니다. 반복은 시작부터 {REPEAT_SPAN_LABEL}까지.
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}

/**
 * 처음 값. 회차가 하나도 없는 반은 반의 스터디 요일 매주 반복 · 스터디 시각 · 다음 그 요일부터 4주로 채운다 (일정 탭 14-2).
 * 아니면 한 번, 마지막 회차의 다음 주 같은 요일.
 */
function initialDraft(group: ScheduleGroup, existing: Meeting[]): MeetingDraft {
  const today = wallParts(new Date(), group.time.tz).date;
  const time = group.time.time || DEFAULT_TIME;
  const days = group.time.weekdays;
  if (existing.filter((m) => !isKickoff(m)).length === 0 && days.length > 0) {
    let date = addDaysYmd(today, 1);
    while (!days.includes(dowOf(date))) date = addDaysYmd(date, 1);
    return { date, time, title: '', repeat: 'weekly', until: defaultUntil(date, 'weekly'), weekdays: days };
  }
  return { date: defaultDate(existing, today), time, title: '', repeat: 'none', until: '', weekdays: [] };
}
