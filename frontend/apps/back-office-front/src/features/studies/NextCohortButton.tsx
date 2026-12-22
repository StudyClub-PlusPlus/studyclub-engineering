'use client';

import { useState } from 'react';

import { Button } from '@studyclub/ui';
import { Plus } from 'lucide-react';

import { NextCohortDialog } from '@/features/studies/NextCohortDialog';
import { stageOf } from '@/features/studies/study-stage';
import type { ApiStudyDetail } from '@/features/studies/types';

/**
 * 클럽 기수 상세 머리의 「다음 달 기수 만들기」 (ST-021 PRD 명세 0 · POL-0012).
 *
 * 열고 닫기는 서버 판정 `canCreateNextCohort` 를 따른다 — 진행 중인 클럽 기수이고 다음 달 기수가 없을 때만 true.
 * 진행 중인데 false 면 다음 달 기수를 이미 만든 것이라 「다음 달 기수 만듦」으로 닫아 보인다.
 * 진행 중이 아닌 기수(작성 중 · 시작 전 · 종료)와 스터디에는 버튼이 없다.
 */
export function NextCohortButton({ detail, onGoAttendance }: { detail: ApiStudyDetail; onGoAttendance: () => void }) {
  const [open, setOpen] = useState(false);
  if (detail.studyKind !== 'CLUB') return null;
  const canCreate = detail.canCreateNextCohort === true;
  if (!canCreate && stageOf(detail) !== 'ONGOING') return null;

  return (
    <>
      <Button
        size='sm'
        variant='secondary'
        leadingIcon={<Plus size={14} />}
        disabled={!canCreate}
        onClick={() => setOpen(true)}
      >
        {canCreate ? '다음 달 기수 만들기' : '다음 달 기수 만듦'}
      </Button>
      {open && <NextCohortDialog detail={detail} onClose={() => setOpen(false)} onGoAttendance={onGoAttendance} />}
    </>
  );
}
