'use client';

import { useId, useState } from 'react';

import { Button } from '@studyclub/ui';

import { useApplicationForm } from '@/features/application-form/queries';
import { PublishConfirmDialog, type PublishTarget } from '@/features/studies/PublishConfirmDialog';
import type { ApiStudyDetail } from '@/features/studies/types';

/**
 * 상세 머리의 「사이트 공개」 단추 — 목록 「스터디 공개」 칸과 같은 규칙, 같은 확인 팝업 (captain-publish-study 1 · 1-1 · 4).
 * 토글이 아니라 단추인 이유는 design-system.md §9 Switch.
 *
 * - 신청 폼에 질문이 없으면 공개하지 못한다. 상세 응답에 폼 여부가 없어 신청 폼 조회로 판단한다(서버 공개 조건과 같은 「질문 1개 이상」)
 * - 서버는 작성 중(DRAFT)만 공개하고, 시작 전(OPEN)만 비공개로 돌린다. 진행 중·종료는 바꿀 수 없어 그리지 않는다
 * - 막힌 이유는 단추 아래 글로 바로 보인다 — 말풍선을 찾아 짚지 않아도 되게
 */
export function publishBlockedReason(
  detail: ApiStudyDetail,
  form: { isPending: boolean; data?: { questions: unknown[] } },
): string | undefined {
  if (detail.status !== 'DRAFT') return undefined;
  const blocked = (form.data?.questions.length ?? 0) === 0;
  return blocked && !form.isPending ? '신청 폼을 먼저 연결하세요.' : undefined;
}

export function PublishButton({
  detail,
  reasonId: externalReasonId,
  hideReason = false,
}: {
  detail: ApiStudyDetail;
  reasonId?: string;
  hideReason?: boolean;
}) {
  const form = useApplicationForm(detail.id);
  const [confirm, setConfirm] = useState<PublishTarget | null>(null);
  const generatedId = useId();
  const reasonId = externalReasonId ?? generatedId;

  if (detail.status !== 'DRAFT' && detail.status !== 'OPEN') return null;
  const draft = detail.status === 'DRAFT';
  // 폼을 아직 못 받았으면 공개 가능 여부를 모른다 — 이유 없이 잠깐 막아 둔다
  const blocked = draft && (form.data?.questions.length ?? 0) === 0;
  const reason = publishBlockedReason(detail, form);

  const button = (
    <Button
      size='sm'
      variant={draft ? 'primary' : 'secondary'}
      aria-disabled={blocked || undefined}
      aria-describedby={reason ? reasonId : undefined}
      onClick={() => {
        if (!blocked) setConfirm({ studyId: detail.id, title: detail.title, next: draft });
      }}
    >
      {draft ? '사이트 공개' : '비공개 전환'}
    </Button>
  );

  if (hideReason) {
    return (
      <>
        {button}
        <PublishConfirmDialog target={confirm} onClose={() => setConfirm(null)} />
      </>
    );
  }

  return (
    <div className='flex flex-col items-end gap-1'>
      {button}
      {reason && (
        <p id={reasonId} className='text-right type-label-sm text-fg-muted'>
          {reason}
        </p>
      )}
      <PublishConfirmDialog target={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}
