'use client';

import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';

import { Button, Modal } from '@studyclub/ui';

import { useCloseStudy } from '@/features/studies/queries';
import type { ApiStudyDetail, StudyCloseBlockedReason } from '@/features/studies/types';

/** 버튼을 잠근 이유 — 서버 판정(`closeBlockedReason`)을 그대로 옮긴다. 이미 운영 종료했으면 버튼을 그리지 않는다. */
const BLOCKED_COPY: Record<Exclude<StudyCloseBlockedReason, 'ALREADY_CLOSED'>, string> = {
  NOT_ENDED: '종료일이 지나 종료된 뒤에 운영 종료할 수 있습니다.',
  NOT_LATEST_COHORT: '다음 기수가 있는 기수는 운영 종료할 수 없습니다.',
};

export function closeBlockedReason(detail: ApiStudyDetail): string | undefined {
  if (!detail.closeBlockedReason || detail.closeBlockedReason === 'ALREADY_CLOSED') return undefined;
  return BLOCKED_COPY[detail.closeBlockedReason];
}

/**
 * 상세 머리의 「운영 종료」 (POL-0002 판정 규칙). 캡틴이 디스코드 채널을 지운 뒤 누르는 수동 전환이다 — 시스템은 채널을 확인하지 않는다.
 *
 * - 누를 수 없으면 숨기지 않고 잠근 채 이유를 아래 글로 보인다. 잠글지는 서버 판정 `canClose` 를 그린다
 * - 되돌릴 수 없어 바로 바꾸지 않고 확인 창에서 채널을 지웠는지 한 번 더 묻는다
 */
export function CloseStudyButton({
  detail,
  reasonId: externalReasonId,
  hideReason = false,
}: {
  detail: ApiStudyDetail;
  reasonId?: string;
  hideReason?: boolean;
}) {
  const router = useRouter();
  const mutation = useCloseStudy(detail.id);
  const [open, setOpen] = useState(false);
  const generatedId = useId();
  const reasonId = externalReasonId ?? generatedId;

  if (detail.closeBlockedReason === 'ALREADY_CLOSED') return null;
  const reason = closeBlockedReason(detail);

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
        // 목록은 서버 컴포넌트가 받는다 — 다시 받아야 스터디 상태가 바뀐다
        router.refresh();
      },
    });
  }

  const button = (
    <Button
      size='sm'
      variant='danger'
      aria-disabled={!detail.canClose || undefined}
      aria-describedby={reason ? reasonId : undefined}
      onClick={() => setOpen(true)}
    >
      운영 종료
    </Button>
  );

  const modal = (
    <Modal
      open={open}
      onClose={close}
      title='운영 종료'
      description={detail.title}
      busy={mutation.isPending}
      footer={
        <>
          {/* 결정을 묻는 모달 — 안전한 쪽이 기본 포커스를 받는다. Enter 로 실행되면 안 된다 (POL-0008) */}
          <Button variant='secondary' data-autofocus disabled={mutation.isPending} onClick={close}>
            취소
          </Button>
          <Button variant='destructive' loading={mutation.isPending} onClick={apply}>
            운영 종료
          </Button>
        </>
      }
    >
      <div className='py-6 text-center break-keep'>
        <p className='type-label-lg text-fg'>디스코드 채널을 모두 지웠나요?</p>
        <p className='mt-1.5 type-body-sm text-fg-muted'>
          채널을 지운 뒤에 운영 종료하세요. 시스템은 채널이 지워졌는지 확인하지 않습니다.
        </p>
        <p className='mt-1.5 type-body-sm text-fg-muted'>운영 종료는 되돌릴 수 없습니다. 명부와 출석은 그대로 남습니다.</p>
        {mutation.error && (
          <p role='alert' className='mt-3 type-label-lg text-error-600'>
            {mutation.error.message}
          </p>
        )}
      </div>
    </Modal>
  );

  if (hideReason) {
    return (
      <>
        {button}
        {modal}
      </>
    );
  }

  return (
    <div className='flex flex-col items-end gap-1'>
      {button}
      {reason && (
        <p id={reasonId} className='type-label-sm text-fg-muted'>
          {reason}
        </p>
      )}
      {modal}
    </div>
  );
}
