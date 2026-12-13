import { z } from 'zod';

import {
  apiStudyDetailSchema,
  emptyResponseSchema,
  studyDiscordLinkSchema,
  studyProgramsSchema,
} from '@/features/studies/response-schema';
import type { StudyCreatePayload, StudyUpdatePayload } from '@/features/studies/types';
import { http, qs } from '@/lib/http';
import { getDisplayTimeZone } from '@/lib/use-display-timezone';

export const JSON_HEADERS = { 'Content-Type': 'application/json' };

export function clubPrograms() {
  return http('/api/admin/study-programs?studyKind=CLUB', studyProgramsSchema);
}

export function studyDetail(studyId: number) {
  return http(`/api/admin/studies/${studyId}${qs({ displayTimeZone: getDisplayTimeZone() })}`, apiStudyDetailSchema);
}

export function copySources(offset: number) {
  return http(
    '/api/admin/studies' + qs({ studyKind: 'STUDY', statuses: 'ENDED,CLOSED', offset, limit: 20 }),
    z.object({ items: z.array(z.object({ studyId: z.number(), title: z.string() })), total: z.number() }),
  );
}

export async function createStudy(payload: StudyCreatePayload) {
  let location: string | null = null;
  await http(
    '/api/admin/studies' + qs({ displayTimeZone: getDisplayTimeZone() }),
    emptyResponseSchema,
    {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify(payload),
    },
    (response) => {
      location = response.headers.get('Location');
    },
  );
  const id = String(location).match(/\/api\/admin\/studies\/(\d+)$/)?.[1];
  return id ? Number(id) : undefined;
}

export function updateStudy(studyId: number, payload: StudyUpdatePayload) {
  return http(`/api/admin/studies/${studyId}${qs({ displayTimeZone: getDisplayTimeZone() })}`, emptyResponseSchema, {
    method: 'PATCH',
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
}

export function deleteStudy(studyId: number) {
  return http(`/api/admin/studies/${studyId}`, emptyResponseSchema, { method: 'DELETE' });
}

export function linkStudyDiscord(studyId: number, studyName: string) {
  return http(`/api/admin/studies/${studyId}/discord-link`, studyDiscordLinkSchema, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ studyName }),
  });
}

export function publishStudy(studyId: number, publish: boolean) {
  return http(`/api/admin/studies/${studyId}/${publish ? 'publish' : 'unpublish'}`, emptyResponseSchema, {
    method: 'POST',
  });
}

/** 모집 즉시 마감 — 최신 모집 회차의 마감을 지금으로 당긴다 (specs/study-recruit-status 「즉시 마감」). */
export function closeRecruitment(studyId: number) {
  return http(`/api/admin/studies/${studyId}/recruitment/close`, emptyResponseSchema, { method: 'POST' });
}

/** 추가 모집 — 새 모집 회차를 연다. 마감은 표시 시간대 날짜, 정원은 기수 전체 정원(null 이면 제한 없음). */
export function reopenRecruitment(studyId: number, payload: { recruitDeadline: string; capacity: number | null }) {
  return http(
    `/api/admin/studies/${studyId}/recruitments${qs({ displayTimeZone: getDisplayTimeZone() })}`,
    emptyResponseSchema,
    { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) },
  );
}

export function closeStudy(studyId: number) {
  return http(`/api/admin/studies/${studyId}/close`, emptyResponseSchema, { method: 'POST' });
}
