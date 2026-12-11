import {
  apiStudyDetailSchema,
  clubCohortsSchema,
  emptyResponseSchema,
  studyDiscordLinkSchema,
  studyProgramsSchema,
} from '@/features/studies/response-schema';
import type { StudyCreatePayload, StudyUpdatePayload } from '@/features/studies/types';
import { http, qs } from '@/lib/http';
import { getDisplayTimeZone } from '@/lib/use-display-timezone';

export const JSON_HEADERS = { 'Content-Type': 'application/json' };

/**
 * 같은 클럽의 기수들 — 출석 탭의 달 넘기기. 기수 제목은 프로그램 제목 그대로라(specs/club-cohort) 제목으로 좁혀 받고
 * 프로그램 ID 로 거른다. 기수가 100개를 넘을 일은 없다(한 달에 하나).
 */
export async function clubCohorts(programId: number, programTitle: string) {
  const page = await http(
    `/api/admin/studies${qs({ studyKind: 'CLUB', keyword: programTitle, limit: 100 })}`,
    clubCohortsSchema,
  );
  return page.items.filter((s) => s.programId === programId);
}

export function clubPrograms() {
  return http('/api/admin/study-programs?studyKind=CLUB', studyProgramsSchema);
}

export function studyDetail(studyId: number) {
  return http(`/api/admin/studies/${studyId}${qs({ displayTimeZone: getDisplayTimeZone() })}`, apiStudyDetailSchema);
}

export function createStudy(payload: StudyCreatePayload) {
  return http('/api/admin/studies' + qs({ displayTimeZone: getDisplayTimeZone() }), emptyResponseSchema, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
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
