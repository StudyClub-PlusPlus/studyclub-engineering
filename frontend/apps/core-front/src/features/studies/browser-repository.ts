import { z } from 'zod';

import { studyQuery, toStudy, toStudyFromDetail } from './model';
import { apiStudyPageSchema, apiStudyDetailSchema, apiStudyViewSchema } from './response-schema';
import type { StudySearch } from './types';
import { getVisitorId } from './visitor';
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

export function recordStudyView(studyId: number) {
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
