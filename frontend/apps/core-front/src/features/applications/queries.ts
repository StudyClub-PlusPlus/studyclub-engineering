// 크루 스터디 신청 — 신청 폼 조회·내 신청 상태 조회·신청서 제출. 키·fetcher·훅을 한곳에. 브라우저가 백엔드를 직접 부른다.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { getApplicationForm, getMyApplication, submitApplication } from './repository';
import type { ApiMyApplication, SubmitApplicationPayload } from './types';

export const applicationKeys = {
  all: ['applications'] as const,
  form: (studyId: number) => [...applicationKeys.all, 'form', studyId] as const,
  my: (studyId: number) => [...applicationKeys.all, 'my', studyId] as const,
};

/**
 * 스터디 신청 폼 조회 (질문, 모집 기한, 확정 일정 등).
 * GET /api/studies/{studyId}/application-form
 */
export function useStudyApplicationForm(studyId: number, enabled = true) {
  return useQuery({
    queryKey: applicationKeys.form(studyId),
    queryFn: () => getApplicationForm(studyId),
    enabled: enabled && studyId > 0,
    staleTime: 60 * 1000,
    retry: false,
  });
}

/**
 * 내 신청 여부 조회.
 * GET /api/studies/{studyId}/applications/me
 */
export function useMyApplication(studyId: number, enabled = true) {
  return useQuery({
    queryKey: applicationKeys.my(studyId),
    queryFn: () => getMyApplication(studyId),
    enabled: enabled && studyId > 0,
    staleTime: 60 * 1000,
    retry: false,
  });
}

/**
 * 스터디 신청서 제출.
 * POST /api/studies/{studyId}/applications
 */
export function useSubmitApplication(studyId: number) {
  const queryClient = useQueryClient();

  return useMutation({
    // 403 PROFILE_REQUIRED 는 신청 창이 쓰던 내용을 보관한 뒤 직접 보충 입력으로 보낸다 — 전역 이동과 겹치지 않게 한다
    meta: { handlesProfileRequired: true },
    mutationFn: (payload: SubmitApplicationPayload) =>
      submitApplication(studyId, payload),
    onSuccess: () => {
      // 신청 완료 시 내 신청 여부 캐시를 즉시 '신청 완료' 상태로 반영
      queryClient.setQueryData<ApiMyApplication>(applicationKeys.my(studyId), {
        applied: true,
        applicationId: 1,
        submittedAt: new Date().toISOString(),
        withdrawn: false,
      });
    },
  });
}
