import type { BadgeTone } from '@studyclub/ui';

import type { ApiStudyDetail } from '@/features/studies/types';

/**
 * 스터디 상태(진행 축) — 작성 중 → 시작 전 → 진행 중 → 종료 → 운영 종료. 모집 상태(모집중 · 마감)와 따로 본다 (POL-0002).
 * 작성 중 · 운영 종료는 캡틴이, 나머지는 날짜가 정한다. 날짜 판정은 서버의 `phase` 를 따른다.
 */
export type StudyStage = 'DRAFT' | 'BEFORE_START' | 'ONGOING' | 'ENDED' | 'CLOSED';

export const STAGE_LABEL: Record<StudyStage, string> = {
  DRAFT: '작성 중',
  BEFORE_START: '시작 전',
  ONGOING: '진행 중',
  ENDED: '종료',
  CLOSED: '운영 종료',
};

/** 목록 「스터디 상태」 칸과 같은 색 */
export const STAGE_TONE: Record<StudyStage, BadgeTone> = {
  DRAFT: 'neutral',
  BEFORE_START: 'recruiting',
  ONGOING: 'inprogress',
  ENDED: 'error',
  CLOSED: 'closed',
};

export function stageOf(detail: Pick<ApiStudyDetail, 'status' | 'phase'>): StudyStage {
  if (detail.status === 'DRAFT' || detail.status === 'CLOSED' || detail.status === 'ENDED') return detail.status;
  if (detail.phase === 'CLOSED') return 'ENDED';
  if (detail.phase === 'ONGOING' || detail.status === 'ONGOING') return 'ONGOING';
  return 'BEFORE_START';
}

/** 모집을 열고 닫을 수 있는 단계 — 공개했고 끝나지 않았다. 진행 중이어도 된다 */
export function canControlRecruitment(stage: StudyStage): boolean {
  return stage === 'BEFORE_START' || stage === 'ONGOING';
}
