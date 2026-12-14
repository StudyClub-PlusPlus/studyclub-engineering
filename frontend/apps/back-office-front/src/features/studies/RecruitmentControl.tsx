'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Button, Checkbox, DatePicker, Input, Modal } from '@studyclub/ui';

import { useCloseRecruitment, useReopenRecruitment } from '@/features/studies/queries';
import { canControlRecruitment, stageOf } from '@/features/studies/study-stage';
import type { ApiStudyDetail } from '@/features/studies/types';
import { useDisplayTimeZone } from '@/lib/use-display-timezone';

function todayIn(zone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    now,
  );
}

/**
 * 상세 머리의 모집 단추 (specs/study-recruit-status 「즉시 마감」 · 「추가 모집」). 마감일 · 정원 자동 판정 위에 캡틴이 손으로 닫거나 다시 연다.
 *
 * - 공개했고 끝나지 않은 스터디에만 보인다. 진행 중이어도 된다
 * - 모집 중이면 「모집 즉시 마감」, 마감이면 「추가 모집 열기」 하나만 보인다 — 서버 `recruitStatus` 를 그린다
 */
export function RecruitmentControl({ detail }: { detail: ApiStudyDetail }) {
  if (!canControlRecruitment(stageOf(detail))) return null;
  return detail.recruitStatus === 'RECRUITING' ? <CloseNow detail={detail} /> : <Reopen detail={detail} />;
}

function CloseNow({ detail }: { detail: ApiStudyDetail }) {
  const router = useRouter();
  const mutation = useCloseRecruitment(detail.id);
  const [open, setOpen] = useState(false);

  function close() {
    if (mutation.isPending) return;
    mutation.reset();
    setOpen(false);
  }

  function apply() {
    if (mutation.isPending) return;
    mutation.mutate(undefined, {
      onSuccess: () => {
        mutation.reset();
        setOpen(false);
        router.refresh();
      },
    });
  }

  return (
    <>
      <Button size='sm' variant='secondary' onClick={() => setOpen(true)}>
        모집 즉시 마감
      </Button>
      <Modal
        open={open}
        onClose={close}
        title='모집 즉시 마감'
        description={detail.title}
        busy={mutation.isPending}
        footer={
          <>
            {/* 결정을 묻는 모달 — 안전한 쪽이 기본 포커스를 받는다 (POL-0008) */}
            <Button variant='secondary' data-autofocus disabled={mutation.isPending} onClick={close}>
              취소
            </Button>
            <Button loading={mutation.isPending} onClick={apply}>
              지금 마감
            </Button>
          </>
        }
      >
        <div className='py-6 text-center break-keep'>
          <p className='type-label-lg text-fg'>지금 바로 모집을 마감할까요?</p>
          <p className='mt-1.5 type-body-sm text-fg-muted'>
            사용자 사이트의 신청이 바로 닫히고 모집 마감일이 지금으로 바뀝니다. 다시 받으려면 「추가 모집 열기」를 누르세요.
          </p>
          {mutation.error && (
            <p role='alert' className='mt-3 type-label-lg text-error-600'>
              {mutation.error.message}
            </p>
          )}
        </div>
      </Modal>
    </>
  );
}

function Reopen({ detail }: { detail: ApiStudyDetail }) {
  const router = useRouter();
  const zone = useDisplayTimeZone();
  const mutation = useReopenRecruitment(detail.id);
  const [open, setOpen] = useState(false);
  const [deadline, setDeadline] = useState('');
  const [capacity, setCapacity] = useState('');
  const [unlimited, setUnlimited] = useState(false);
  const [errors, setErrors] = useState<{ deadline?: string; capacity?: string }>({});
  const today = todayIn(zone);

  function close() {
    if (mutation.isPending) return;
    mutation.reset();
    setErrors({});
    setOpen(false);
  }

  function submit() {
    if (mutation.isPending) return;
    const next: typeof errors = {};
    if (!deadline) next.deadline = '모집 마감일을 입력하세요.';
    else if (deadline < today) next.deadline = '오늘이나 그 뒤 날짜를 고르세요.';
    if (!unlimited && !/^[1-9]\d*$/.test(capacity.trim()))
      next.capacity = '1 이상의 정수로 입력하세요. 제한이 없으면 「제한 없음」을 체크하세요.';
    setErrors(next);
    if (next.deadline || next.capacity) return;
    mutation.mutate(
      { recruitDeadline: deadline, capacity: unlimited ? null : Number(capacity) },
      {
        onSuccess: () => {
          mutation.reset();
          setOpen(false);
          router.refresh();
        },
      },
    );
  }

  return (
    <>
      <Button
        size='sm'
        variant='secondary'
        onClick={() => {
          setDeadline('');
          setCapacity(detail.capacity ? String(detail.capacity) : '');
          setUnlimited(detail.capacity === null);
          setOpen(true);
        }}
      >
        추가 모집 열기
      </Button>
      <Modal
        open={open}
        onClose={close}
        title='추가 모집 열기'
        description={detail.title}
        busy={mutation.isPending}
        footer={
          <>
            <Button variant='secondary' disabled={mutation.isPending} onClick={close}>
              취소
            </Button>
            <Button loading={mutation.isPending} onClick={submit}>
              모집 열기
            </Button>
          </>
        }
      >
        <div className='flex flex-col gap-4 py-4'>
          <p className='type-body-sm text-fg-muted break-keep'>
            새 모집 회차를 엽니다. 진행 중이어도 신청을 받고, 신청서와 질문은 지금 것을 그대로 씁니다.
          </p>
          <DatePicker
            id='reopen-deadline'
            label='모집 마감일'
            required
            min={today}
            today={today}
            value={deadline}
            onChange={setDeadline}
            error={errors.deadline}
            helper='진행 종료일보다 앞이어야 합니다.'
          />
          <Input
            label='모집 정원'
            inputMode='numeric'
            value={capacity}
            onChange={(ev) => setCapacity(ev.target.value.replace(/[^\d]/g, ''))}
            disabled={unlimited}
            placeholder={unlimited ? '제한 없음' : undefined}
            suffix={unlimited ? undefined : '명'}
            error={errors.capacity}
            helper='이미 참여 중인 크루를 포함한 기수 전체 정원입니다.'
            labelHint={
              <Checkbox
                label='제한 없음'
                checked={unlimited}
                onChange={(ev) => {
                  setUnlimited(ev.target.checked);
                  setCapacity('');
                }}
              />
            }
          />
          {mutation.error && (
            <p role='alert' className='type-label-lg text-error-600'>
              {mutation.error.message}
            </p>
          )}
        </div>
      </Modal>
    </>
  );
}
