import { apiAttendanceSchema, apiClubRosterSchema, clubCohortsSchema } from '@/features/attendance/response-schema';
import { emptyResponseSchema } from '@/lib/http';
import { http } from '@/lib/http';

export function getStudyAttendance(studyId: number, studyGroupId: number) {
  return http(`/api/me/studies/${studyId}/attendances?studyGroupId=${studyGroupId}`, apiAttendanceSchema);
}

export function saveStudyAttendance(
  studyId: number,
  body: {
    studyGroupId: number;
    /** status = null 은 미체크로 되돌리기(행 삭제). */
    updates: Array<{ meetingId: number; participantId: number; status: string | null }>;
    withdrawals?: number[];
  },
) {
  return http(`/api/me/studies/${studyId}/attendances`, emptyResponseSchema, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/**
 * 클럽 기수의 날짜 판 — 참여 중단한 사람까지. 크루는 `/api/me`(보기만), 캡틴은 백오피스와 같은 `/api/admin` 이다
 * (specs/club-cohort 「출석」).
 */
export function getClubRoster(studyId: number, studyGroupId: number, captain: boolean) {
  const base = captain ? '/api/admin' : '/api/me';
  return http(
    `${base}/studies/${studyId}/attendances?studyGroupId=${studyGroupId}&includeWithdrawn=true`,
    apiClubRosterSchema,
  );
}

/** 캡틴의 클럽 출석 저장 — 백오피스 출석부와 같은 API · 같은 기록. */
export function saveClubRoster(
  studyId: number,
  body: {
    studyGroupId: number;
    updates: Array<{ meetingId: number; participantId: number; status: string | null }>;
    withdrawals: number[];
    undoWithdrawals?: number[];
  },
) {
  return http(`/api/admin/studies/${studyId}/attendances`, emptyResponseSchema, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/** 같은 클럽의 모든 기수 — 캡틴의 달 넘기기. 기수 제목은 프로그램 제목 그대로라 제목으로 좁혀 받고 프로그램 ID 로 거른다. */
export async function getClubCohorts(programId: number, programTitle: string) {
  const keyword = encodeURIComponent(programTitle);
  const page = await http(`/api/admin/studies?studyKind=CLUB&keyword=${keyword}&limit=100`, clubCohortsSchema);
  return page.items.filter((s) => s.programId === programId);
}
