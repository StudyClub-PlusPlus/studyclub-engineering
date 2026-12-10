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

export function closeStudy(studyId: number) {
  return http(`/api/admin/studies/${studyId}/close`, emptyResponseSchema, { method: 'POST' });
}
