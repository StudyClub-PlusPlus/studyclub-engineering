import { z } from 'zod';

import { studyQuery, toStudy, toStudyFromDetail } from './model';
import { apiStudyPageSchema, apiStudyDetailSchema, apiStudyViewSchema } from './response-schema';
import type { StudySearch } from './types';
import { getVisitorId } from './visitor';
import { getUser } from '@/features/auth/auth';
import { http } from '@/lib/http';

export async function fetchBrowserStudies(search: StudySearch, timeZone: string) {
  const query = studyQuery(search);
  query.set('timeZone', timeZone);
  const page = await http(`/api/studies?${query}`, apiStudyPageSchema);
  return page.items.map(toStudy);
}
export async function fetchBrowserStudy(studyId: number, timeZone: string) {
  return toStudyFromDetail(
    await http(`/api/studies/${studyId}?${new URLSearchParams({ timeZone })}`, apiStudyDetailSchema),
  );
}

export async function recordStudyView(studyId: number) {
  // 액세스 쿠키는 15분이면 사라지고, 이 API 는 공개라 401 대신 비로그인으로 센다. 로그인한 사람은 먼저 갱신해
  // 캡틴 조회가 세이지 않게 한다. 갱신하지 못하면 기록하지 않는다(화면은 상세 응답의 숫자를 보여 준다)
  if (getUser()) {
    const refreshed = await fetch('/api/auth/refresh', { method: 'POST' });
    if (!refreshed.ok) throw new Error('로그인을 확인하지 못해 조회를 기록하지 않습니다');
  }
  return http(`/api/studies/${studyId}/views`, apiStudyViewSchema, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitorId: getVisitorId() }),
  });
}

export function fetchRecruitmentZones() {
  return http(
    '/api/studies/recruitment-zones',
    z.object({ items: z.array(z.object({ timeZone: z.string(), recruitmentZoneShortLabel: z.string() })) }),
  );
}
