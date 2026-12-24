import { z } from 'zod';

import {
  apiStudyDetailSchema,
  clubCohortsSchema,
  clubPeriodSchema,
  emptyResponseSchema,
  nextCohortPreviewSchema,
  nextCohortSchema,
  studyDiscordLinkSchema,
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

export function studyDetail(studyId: number) {
  return http(`/api/admin/studies/${studyId}${qs({ displayTimeZone: getDisplayTimeZone() })}`, apiStudyDetailSchema);
}

/** 가벼운 스터디 검색 — ID·제목만 받는다. 고른 뒤 내용은 studyDetail 로 받는다. */
export function searchStudies(
  keyword: string,
  { studyKind, statuses }: { studyKind?: 'STUDY' | 'CLUB'; statuses?: readonly string[] } = {},
) {
  return http(
    '/api/admin/studies/search' + qs({ keyword, studyKind, statuses: statuses?.join(','), limit: 20 }),
    z.object({ items: z.array(z.object({ studyId: z.number(), title: z.string() })), total: z.number() }),
  );
}

/** 새 클럽 첫 기수의 기본 진행 기간 — 규칙은 서버가 갖는다. */
export function clubPeriod() {
  return http('/api/admin/studies/club-period', clubPeriodSchema);
}

export function nextCohortPreview(studyId: number) {
  return http(`/api/admin/studies/${studyId}/next-cohort`, nextCohortPreviewSchema);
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

/**
 * 다음 달 기수 만들기 (specs/club-cohort). 복사 · 기간 · 이어서 참여는 서버가 정하고 화면은 정원만 보낸다.
 * 정원을 비우면(제한 없음) 빈 객체를 보낸다 — 본문이 없으면 400 이다.
 */
export function createNextCohort(studyId: number, capacity: number | null) {
  return http(`/api/admin/studies/${studyId}/next-cohort`, nextCohortSchema, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(capacity === null ? {} : { capacity }),
  });
}
