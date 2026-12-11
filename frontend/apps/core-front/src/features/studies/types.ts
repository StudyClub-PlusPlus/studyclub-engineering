import type { z } from 'zod';

import type { apiStudySchema, apiStudyDetailSchema } from './response-schema';
export type ApiStudy = z.infer<typeof apiStudySchema>;
export type ApiStudyDetail = z.infer<typeof apiStudyDetailSchema>;
export type { ApiPage, ApiStudyApplicationForm } from '@studyclub/mock/msw';

export type StudyPhaseFilter = 'recruiting' | 'ongoing' | 'closed';
/** 모집 시간대 필터 — 한국 · 미국 · 동시 (POL-0006). */
export type StudyTimezoneFilter = 'kr' | 'us' | 'both';

/** 스터디 목록 조건. 전부 선택 — 비우면 그 조건을 걸지 않는다. `category` 는 API enum 값(`AI_ML` …). */
export type StudySearch = {
  keyword?: string;
  status?: StudyPhaseFilter;
  recruitmentRegion?: StudyTimezoneFilter;
  category?: string;
};
