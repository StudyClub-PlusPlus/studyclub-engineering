// 미팅 회고 — specs/meeting-retro/spec.md.
// 스터디 상세 회고 탭은 사용자 사이트와 같은 경로를 캡틴(ADMIN)으로 부른다 — 반은 상태 조회의 `studyGroupId`, 목록은 회차가 정한다.
// 회고 모아보기(`/api/admin/retros`)는 필요한지 정하기 전이라 playground 프로토에만 둔다.
import { apiRetroListSchema, apiRetroStatusSchema } from '@/features/meeting-retro/response-schema';
import { http, qs } from '@/lib/http';

export function getRetroStatus(studyId: number, studyGroupId: number) {
  return http(`/api/me/studies/${studyId}/retros/status${qs({ studyGroupId })}`, apiRetroStatusSchema);
}

export function getMeetingRetros(studyId: number, meetingId: number) {
  return http(`/api/studies/${studyId}/meetings/${meetingId}/retros`, apiRetroListSchema);
}
