'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Button, HelpPopover, Input, Modal, seoulDay, toast } from '@studyclub/ui';

import { useParticipants } from '@/features/participants/queries';
import { useCreateNextCohort } from '@/features/studies/queries';
import type { ApiStudyDetail } from '@/features/studies/types';

/** 달력 날짜를 「2027/1/1(금)」로 — 기수 기간은 해를 넘길 수 있어 연도까지 적는다. UTC 로 만들어 UTC 로 읽어 시간대에 밀리지 않는다. */
function fullDate(date: Date): string {
  return `${date.getUTCFullYear()}/${date.getUTCMonth() + 1}/${date.getUTCDate()}(${'일월화수목금토'[date.getUTCDay()]})`;
}

/**
 * 이번 기수의 시작 시각에서 다음 기수 기간과 모집 마감을 읽는다 — 서버가 정하는 값과 같다 (specs/club-cohort).
 * 「이번 기수의 달」은 시작 시각을 한국 시간으로 본 달이다. 다음 달 1일~말일에 진행하고, 이번 달 말일에 모집을 마감한다.
 */
export function nextCohortDates(startAt: string) {
  const [year, month] = seoulDay(startAt).split('-').map(Number);
  return {
    start: fullDate(new Date(Date.UTC(year, month, 1))),
    end: fullDate(new Date(Date.UTC(year, month + 1, 0))),
    deadline: fullDate(new Date(Date.UTC(year, month, 0))),
  };
}

/**
 * 다음 달 기수 만들기 창 (ST-021 PRD 명세 1~4). 캡틴은 정원만 정한다 — 복사 · 기간 · 이어서 참여는 서버가 정한다.
 * 이어서 참여 목록은 이번 기수 명부의 참여 중 · 완료 멤버 전원이고, 이 창에서 고르지 않는다.
 */
export function NextCohortDialog({
  detail,
  onClose,
  onGoAttendance,
}: {
  detail: ApiStudyDetail;
  onClose: () => void;
  /** 「출석 탭으로」 — 뺄 사람을 참여 중단하러 간다 */
  onGoAttendance: () => void;
}) {
  const router = useRouter();
  const roster = useParticipants(detail.id);
  const create = useCreateNextCohort(detail.id);
  const [capacity, setCapacity] = useState(detail.capacity == null ? '' : String(detail.capacity));
  const [failure, setFailure] = useState<string | null>(null);
  const dates = detail.startAt ? nextCohortDates(detail.startAt) : null;
  // 서버가 넘기는 사람과 같다 — 참여 중(ACTIVE) · 완료(COMPLETED). 참여 중단은 넘어가지 않는다
  const carried = (roster.data?.participants ?? []).filter((p) => p.status === 'ACTIVE' || p.status === 'COMPLETED');
  const ready = roster.data !== undefined;

  const capacityError =
    capacity !== '' && !/^[1-9]\d*$/.test(capacity)
      ? '1 이상의 정수를 입력하세요.'
      : capacity !== '' && ready && Number(capacity) < carried.length
        ? `이어서 참여하는 ${carried.length}명보다 작을 수 없습니다.`
        : undefined;

  async function submit() {
    if (create.isPending) return;
    setFailure(null);
    try {
      const { studyId, carried: count } = await create.mutateAsync(capacity === '' ? null : Number(capacity));
      onClose();
      toast.success(`다음 달 기수를 미공개로 만들었습니다 · ${count}명 이어서 참여`);
      router.push(`/studies/${studyId}`);
    } catch (err) {
      // 그 사이 다른 캡틴이 만들었으면 409, 명부가 바뀌어 정원이 모자라면 400 — 서버 문구를 그대로 보인다
      setFailure(err instanceof Error ? err.message : '만들지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }
  }

  return (
    <Modal
      open
      onClose={() => {
        if (!create.isPending) onClose();
      }}
      title='다음 달 기수 만들기'
      size='lg'
      footer={
        <Button onClick={() => void submit()} loading={create.isPending} disabled={!ready || Boolean(capacityError)}>
          미공개로 만들기
        </Button>
      }
    >
      <div className='flex flex-col gap-5 py-2'>
        {failure && (
          <p role='alert' className='rounded-control bg-error-50 px-3 py-2 type-body-sm text-error-700'>
            {failure}
          </p>
        )}
        <dl className='grid grid-cols-[6rem_1fr] gap-x-4 gap-y-2 type-body-sm'>
          <dt className='text-fg-muted'>제목</dt>
          <dd className='text-fg'>{detail.programTitle}</dd>
          {dates && (
            <>
              <dt className='text-fg-muted'>진행</dt>
              <dd className='tnum text-fg'>
                {dates.start} ~ {dates.end}
              </dd>
              <dt className='text-fg-muted'>모집 마감</dt>
              <dd className='tnum text-fg'>{dates.deadline} 23:59 (한국 시간)</dd>
            </>
          )}
          <dt className='text-fg-muted'>복사 항목</dt>
          <dd className='flex items-center gap-1 text-fg'>
            이번 기수와 같음
            <HelpPopover label='복사 항목 설명'>
              <span className='block'>
                한 줄 소개 · 상세 설명 · 카테고리 · 신청 폼 · 디스코드 · 자료실을 이번 기수에서 가져옵니다.
              </span>
              <span className='mt-1.5 block'>썸네일 · 진행 일정 · 모집 시간대는 가져오지 않습니다.</span>
            </HelpPopover>
          </dd>
        </dl>

        <div className='w-40'>
          <Input
            label='정원'
            inputMode='numeric'
            suffix={capacity === '' ? undefined : '명'}
            placeholder='제한 없음'
            value={capacity}
            error={capacityError}
            onChange={(e) => setCapacity(e.target.value.replace(/[^\d]/g, ''))}
          />
        </div>

        <section className='flex flex-col gap-2'>
          <h3 className='flex items-center gap-1 type-label-lg text-fg'>
            이어서 참여 {ready && <span className='tnum text-fg-muted'>{carried.length}명</span>}
            <HelpPopover label='이어서 참여 설명'>
              <p>이번 기수에서 참여 중인 멤버는 다시 신청하지 않아도 다음 달 명단에 들어갑니다.</p>
              <p className='mt-1.5'>참여 중단한 사람은 넣지 않습니다. 이어서 참여한 인원도 정원에 셉니다.</p>
            </HelpPopover>
          </h3>
          {roster.isError ? (
            <p role='alert' className='type-body-sm text-error-700'>
              명단을 불러오지 못했습니다. 창을 닫고 다시 열어 주세요.
            </p>
          ) : !ready ? (
            <p className='type-body-sm text-fg-muted'>명단을 불러오는 중…</p>
          ) : (
            <p className='rounded-md bg-surface-1 px-4 py-3 type-body-sm text-fg'>
              {carried.length > 0 ? carried.map((p) => p.nickname).join(' · ') : '이어서 참여하는 사람이 없습니다.'}
            </p>
          )}
          <p className='flex flex-wrap items-center gap-x-2 type-label-sm text-fg-muted'>
            다음 달에 넣지 않을 사람은 먼저 출석 탭에서 참여 중단하세요.
            <Button
              size='sm'
              variant='tertiary'
              onClick={() => {
                onClose();
                onGoAttendance();
              }}
            >
              출석 탭으로
            </Button>
          </p>
        </section>
      </div>
    </Modal>
  );
}
