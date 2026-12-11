import type { z } from 'zod';

import type { apiStudySchema, apiStudyDetailSchema } from './response-schema';
export type ApiStudy = z.infer<typeof apiStudySchema>;
export type ApiStudyDetail = z.infer<typeof apiStudyDetailSchema>;
export type { ApiPage, ApiStudyApplicationForm } from '@studyclub/mock/msw';

export type StudyPhaseFilter = 'recruiting' | 'upcoming' | 'ongoing' | 'closed';
export type StudyTimezoneFilter = string;

/** 스터디 목록 조건. 전부 선택 — 비우면 그 조건을 걸지 않는다. `category` 는 API enum 값(`AI_ML` …). */
export type StudySearch = {
  keyword?: string;
  status?: StudyPhaseFilter;
  recruitmentZone?: StudyTimezoneFilter;
  category?: string;
};
