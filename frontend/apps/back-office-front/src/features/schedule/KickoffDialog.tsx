'use client';

import { useState } from 'react';

import { zodResolver } from '@hookform/resolvers/zod';
import { Button, DatePicker, Modal, TimePicker } from '@studyclub/ui';
import { useForm } from 'react-hook-form';

import { FoldField } from './FoldField';
import { kickoffSchema, type KickoffValues } from '@/features/schedule/form-schemas';
import { DEFAULT_TIME, isKickoff, type Meeting, type ScheduleGroup } from '@/features/schedule/meetings';
import { addDaysYmd, dayLabel, wallParts, zoneLabel, zoneTitle } from '@/features/schedule/time';
import { resolveDateField } from '@/lib/wall-time';

/**
 * 「킥오프 정하기」(없을 때) · 「킥오프 수정」(있을 때) — 반의 0회차를 캡틴이 정한다 (spec 결정 11, share 10-22).
 * 사용자 사이트에서는 네비게이터도 캡틴도 고치지 않는다. 일정 표에서도 킥오프 줄은 고치지 않는다.
 *
 * 처음 값은 지금 킥오프, 없으면 1회차 한 주 전(1회차도 없으면 오늘) · 반의 스터디 시각 — 프로토 10-1 과 같다.
 * 지난 날도 받는다 — 운영 중인 반의 킥오프를 나중에 적는다.
 */
export function KickoffDialog({
  group,
  existing,
  onCancel,
  onSave,
}: {
  group: ScheduleGroup;
  existing: Meeting[];
  onCancel: () => void;
  onSave: (input: { date: string; time: string; scheduledAt: string }, label: string) => void;
}) {
  const tz = group.time.tz;
  const current = existing.find(isKickoff);
  const firstRegular = existing
    .filter((m) => !isKickoff(m))
    .map((m) => m.date)
    .sort()[0];
  const {
    watch,
    setValue,
    handleSubmit,
    trigger,
    formState: { errors: shown, isSubmitted },
  } = useForm<KickoffValues>({
    resolver: zodResolver(kickoffSchema(existing)),
    defaultValues: {
      date: current?.date ?? (firstRegular ? addDaysYmd(firstRegular, -7) : wallParts(new Date(), tz).date),
      time: current?.time ?? (group.time.time || DEFAULT_TIME),
    },
  });
  const { date, time } = watch();
  const [picked, setPicked] = useState('');
  const resolved = resolveDateField(date + 'T' + time, tz, { savedIso: current?.scheduledAt, pickedIso: picked });
  const inputInstant = resolved.iso ? new Date(resolved.iso) : undefined;
  const submit = handleSubmit(() => {
    if (resolved.iso) onSave({ date, time, scheduledAt: resolved.iso }, dayLabel(date) + ' ' + time);
  });
  function change(field: keyof KickoffValues, value: string) {
    setValue(field, value, { shouldDirty: true });
    if (isSubmitted) void trigger();
  }

  return (
    <Modal
      open
      onClose={onCancel}
      title={current ? '킥오프 수정' : '킥오프 정하기'}
      description={`${group.title} · ${zoneTitle(tz, inputInstant)} 기준`}
      footer={
        <>
          <Button variant='secondary' onClick={onCancel}>
            취소
          </Button>
          <Button onClick={submit}>저장</Button>
        </>
      }
    >
      <div className='flex flex-col gap-4 py-2'>
        <p className='type-body-sm text-fg-secondary'>
          규칙·일정·발표자를 정하는 첫 모임입니다. 네비게이터는 이 날을 고칠 수 없습니다.
        </p>
        {/* Input 은 칸 너비를 꽉 채운다(w-full) — 두 칸이 창 너비를 반씩 나눈다 */}
        <div className='grid gap-3 sm:grid-cols-2'>
          <DatePicker
            label='일자'
            required
            value={date}
            error={shown.date?.message}
            onChange={(value) => change('date', value)}
          />
          <TimePicker
            label={`시작 시각 (${zoneLabel(tz, inputInstant)})`}
            required
            value={time}
            error={shown.time?.message ?? (time ? resolved.error : undefined)}
            onChange={(value) => change('time', value)}
          />
        </div>
        {resolved.choices.length > 1 && (
          <FoldField date={date} choices={resolved.choices} value={resolved.iso ?? undefined} onChange={setPicked} />
        )}
      </div>
    </Modal>
  );
}
