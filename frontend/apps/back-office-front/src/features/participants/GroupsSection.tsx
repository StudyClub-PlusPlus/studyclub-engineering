import { useId, useState } from 'react';

import { Badge, Button, Modal } from '@studyclub/ui';

import { GroupEditor } from '@/features/participants/GroupEditor';
import { GroupSuggestDialog } from '@/features/participants/GroupSuggestDialog';
import { useDeleteGroup } from '@/features/participants/queries';
import type { ParticipantsResponse } from '@/features/participants/types';
import { ApiError } from '@/lib/http';

export function GroupsSection({
  studyId,
  data,
  disabled,
  dirty,
}: {
  studyId: number;
  data: ParticipantsResponse;
  disabled: boolean;
  /** 명단(반 · 역할)에 저장하지 않은 변경이 있다 — 반 편성안은 저장된 명단으로만 만든다 */
  dirty: boolean;
}) {
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const deletion = useDeleteGroup(studyId);
  const target = data.groups.find((group) => group.groupId === deleting);
  const busy = disabled || deletion.isPending;
  const suggestReasonId = useId();
  const deleteReasonId = useId();
  const defaultGroup = data.groups.find((group) => group.isDefault);
  const defaultCrew = data.participants.filter((p) => p.groupId === defaultGroup?.groupId);
  // 편성 대상은 기본반에 있고 참여 중(ACTIVE)인 크루다. 잠긴 이유는 버튼 옆에 글로 적는다(마우스를 올려야 보이는 title 에만 두지 않는다).
  // 끝난 스터디는 크루가 모두 완료(COMPLETED)라 서버가 반 이동을 409 로 막는다 — 크루는 있으니 「기본반 크루 없음」이 아니다
  const suggestBlocked = dirty
    ? '저장하지 않은 변경 있음'
    : !defaultCrew.some((p) => p.status === 'ACTIVE')
      ? defaultCrew.some((p) => p.status === 'COMPLETED')
        ? '참여 중인 크루 없음'
        : '기본반 크루 없음'
      : undefined;
  // 저장하지 않은 명단 변경이 있으면 반 추가 · 수정 · 삭제도 잠긴다. 이유는 제목 줄의 같은 글 하나로 잇는다
  const dirtyReason = dirty ? suggestReasonId : undefined;
  return (
    <section aria-label='반 편성' className='space-y-3'>
      <Modal
        open={target !== undefined}
        onClose={() => {
          if (!deletion.isPending) setDeleting(null);
        }}
        title='반 삭제'
        footer={
          <>
            <Button variant='secondary' disabled={deletion.isPending} onClick={() => setDeleting(null)}>
              취소
            </Button>
            <Button
              variant='danger'
              disabled={busy || !target?.canDelete}
              onClick={() => {
                if (target) deletion.mutate(target.groupId, { onSettled: () => setDeleting(null) });
              }}
            >
              삭제
            </Button>
          </>
        }
      >
        <p>이 반을 삭제하시겠습니까? 「{target?.name}」에 연결된 회차도 삭제되며 되돌릴 수 없습니다.</p>
      </Modal>
      {suggesting && <GroupSuggestDialog studyId={studyId} onClose={() => setSuggesting(false)} />}
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h2 className='flex items-baseline gap-2 font-semibold'>
          반 <span className='tnum type-label-lg text-fg-muted'>{data.groups.length}</span>
        </h2>
        <div className='flex flex-wrap items-center gap-2'>
          {suggestBlocked && (
            <span id={suggestReasonId} className='type-body-sm text-fg-muted'>
              {suggestBlocked}
            </span>
          )}
          <Button
            size='sm'
            variant='secondary'
            disabled={busy || editing !== null || suggestBlocked !== undefined}
            aria-describedby={suggestBlocked ? suggestReasonId : undefined}
            onClick={() => setSuggesting(true)}
          >
            반 편성안 만들기
          </Button>
          <Button
            size='sm'
            variant='secondary'
            disabled={busy || editing !== null}
            aria-describedby={dirtyReason}
            onClick={() => setEditing('new')}
          >
            반 추가
          </Button>
        </div>
      </div>
      {data.groups.map((group) => (
        <div key={group.groupId} className='card p-4'>
          {editing === group.groupId ? (
            <GroupEditor studyId={studyId} group={group} onClose={() => setEditing(null)} />
          ) : (
            <div className='flex items-center gap-3'>
              <span className='font-semibold'>{group.name}</span>
              {/* 이름이 그대로 「기본반」이면 표시를 겹쳐 달지 않는다 */}
              {group.isDefault && group.name.trim() !== '기본반' && <Badge>기본반</Badge>}
              <span className='type-body-sm text-fg-muted'>
                {
                  data.participants.filter(
                    (p) =>
                      p.groupId === group.groupId &&
                      (p.status === 'ACTIVE' || p.status === 'COMPLETED'),
                  ).length
                }
                명
              </span>
              <div className='ml-auto flex items-center gap-2'>
                {/* 지울 수 없는 이유는 마우스를 올려야 보이는 title 이 아니라 글로 적는다 */}
                {!group.canDelete && (
                  <span id={`${deleteReasonId}-${group.groupId}`} className='type-body-sm text-fg-muted'>
                    {group.isDefault ? '기본반은 지울 수 없음' : '크루 · 출석 기록이 있어 지울 수 없음'}
                  </span>
                )}
                <Button
                  size='sm'
                  variant='tertiary'
                  disabled={busy || editing !== null}
                  aria-label={`${group.name} 수정`}
                  aria-describedby={dirtyReason}
                  onClick={() => setEditing(group.groupId)}
                >
                  수정
                </Button>
                <Button
                  size='sm'
                  variant='danger'
                  disabled={busy || editing !== null || !group.canDelete}
                  aria-label={`${group.name} 삭제`}
                  aria-describedby={
                    [dirtyReason, !group.canDelete && `${deleteReasonId}-${group.groupId}`].filter(Boolean).join(' ') ||
                    undefined
                  }
                  onClick={() => {
                    deletion.reset();
                    setDeleting(group.groupId);
                  }}
                >
                  삭제
                </Button>
              </div>
            </div>
          )}
        </div>
      ))}
      {editing === 'new' && (
        <div className='card p-4'>
          <GroupEditor studyId={studyId} onClose={() => setEditing(null)} />
        </div>
      )}
      {data.groups.length === 0 && (
        <p className='type-body-sm text-fg-muted'>아직 반이 없습니다. 「반 추가」로 반을 만들고 크루를 나누세요.</p>
      )}
      {deletion.error && (
        <p role='alert' className='type-body-sm text-error-600'>
          {deletion.error instanceof ApiError ? deletion.error.message : '반을 삭제하지 못했습니다. 다시 시도하세요.'}
        </p>
      )}
    </section>
  );
}
