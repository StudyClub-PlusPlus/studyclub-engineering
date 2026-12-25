import { seoulDay } from '@studyclub/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  closeRecruitment,
  closeStudy,
  clubCohorts,
  clubPeriod,
  createNextCohort,
  createStudy,
  deleteStudy,
  linkStudyDiscord,
  nextCohortPreview,
  publishStudy,
  reopenRecruitment,
  studyDetail,
  updateStudy,
} from '@/features/studies/repository';
import type { ApiStudyDetail, StudyCreatePayload, StudyUpdatePayload } from '@/features/studies/types';
import { ApiError } from '@/lib/http';
import { useDisplayTimeZone } from '@/lib/use-display-timezone';

// 스터디 조회·수정·삭제 — 키·fetcher·훅을 한 파일에 둔다.
//
// 키를 딕셔너리 하나에 모으지 않는다. 그건 도메인이 수십 개라 이름이 충돌할 때 필요한 장치다.
// 여기서는 **이 기능을 고치는 사람이 이 파일만 열면 되는 것**이 더 중요하다.

/**
 * 키는 넓은 것에서 좁은 것으로 쌓는다 — `['studies']` 를 무효화하면 아래가 전부 딸려 간다.
 * 목록은 서버 컴포넌트가 직접 받는다(`lib/api.ts`) — 여기에는 상세·등록·수정만 있다.
 */
export const studyKeys = {
  all: ['studies'] as const,
  detail: (studyId: number) => [...studyKeys.all, 'detail', studyId] as const,
  /** 상세 위 카드의 출석률(모든 반) — 출석 저장 · 회차 수정이 바꾼다. */
  attendanceSummary: (studyId: number) => [...studyKeys.detail(studyId), 'attendance-summary'] as const,
};

/** 프로그램 목록은 스터디 목록과 따로 무효화된다 — 등록으로 늘어나는 건 같지만 필터·페이지가 없다. */
export const programKeys = {
  all: ['study-programs'] as const,
};

/** 같은 클럽의 기수 — 달(「YYYY-MM」, 오래된 것부터)과 그 달의 스터디 ID. 시작일이 없는 기수는 뺀다. */
export function useClubCohorts(programId: number, programTitle: string, enabled = true) {
  return useQuery({
    queryKey: [...programKeys.all, programId, 'cohorts'] as const,
    queryFn: () => clubCohorts(programId, programTitle),
    select: (items) =>
      items
        .flatMap((s) =>
          s.startAt ? [{ studyId: s.studyId, month: s.cohortMonth ?? seoulDay(s.startAt).slice(0, 7) }] : [],
        )
        .sort((a, b) => a.month.localeCompare(b.month)),
    enabled,
  });
}

/**
 * 상세·수정·삭제는 백오피스 경로(`/api/admin/studies/{id}`)를 쓴다 — 캡틴만 통과하고, 상세는 DRAFT 도 보인다.
 * 사용자 사이트(`/api/studies/{id}`)는 네비게이터용 상세·수정을 따로 받는다. 서버 로직은 같다.
 */
export function useStudyDetail(studyId: number, options: { enabled?: boolean; staleTime?: number } = {}) {
  const zone = useDisplayTimeZone();
  return useQuery({
    queryKey: [...studyKeys.detail(studyId), zone],
    queryFn: () => studyDetail(studyId),
    retry: false,
    ...options,
  });
}

export function useClubPeriod(enabled: boolean) {
  return useQuery({ queryKey: [...studyKeys.all, 'club-period'], queryFn: clubPeriod, enabled, retry: false });
}

export function useNextCohortPreview(studyId: number) {
  return useQuery({
    queryKey: [...studyKeys.detail(studyId), 'next-cohort'],
    queryFn: () => nextCohortPreview(studyId),
    retry: false,
  });
}

/**
 * 스터디 등록. 201 은 바디가 없고 `Location` 헤더만 온다 — 만들어진 id 가 필요하면 거기서 읽는다.
 * 새 프로그램을 만들었을 수도 있어 클럽 목록도 함께 무효화한다.
 */
export function useCreateStudy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: StudyCreatePayload) => createStudy(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: programKeys.all });
      return queryClient.invalidateQueries({ queryKey: studyKeys.all });
    },
  });
}

/** 바뀐 필드만 관리자 수정 API에 보낸다. */
export function useUpdateStudy(studyId: number) {
  const zone = useDisplayTimeZone();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ patch }: { patch: StudyUpdatePayload; thumbnailUrl: string | null }) => updateStudy(studyId, patch),
    onSuccess: async (_, { patch, thumbnailUrl }) => {
      const queryKey = [...studyKeys.detail(studyId), zone];
      await queryClient.cancelQueries({ queryKey, exact: true });
      queryClient.setQueryData<ApiStudyDetail>(
        queryKey,
        (detail) =>
          detail && {
            ...detail,
            title: patch.title ?? detail.title,
            oneLineSummary: patch.oneLineSummary ?? detail.oneLineSummary,
            description: patch.description ?? detail.description,
            category: patch.category ?? detail.category,
            thumbnailUrl: patch.thumbnailFileId === undefined ? detail.thumbnailUrl : thumbnailUrl,
          },
      );
      await queryClient.invalidateQueries({ queryKey: studyKeys.all });
    },
  });
}

/** 삭제 성공 후 상세 캐시를 제거하고 목록과 다음 기수 기본값을 갱신한다. */
export function useDeleteStudy(studyId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => deleteStudy(studyId),
    onSuccess: () => {
      // 지워진 상세를 다시 불러오면 404 다 — 무효화하지 않고 캐시에서 뺀다
      queryClient.removeQueries({ queryKey: studyKeys.detail(studyId) });
      void queryClient.invalidateQueries({ queryKey: programKeys.all });
      return queryClient.invalidateQueries({ queryKey: [...studyKeys.all, 'list'] });
    },
  });
}

/** 자동 연결이 안 된 스터디의 디스코드 연결을 재시도한다. 봇 호출은 자동 재시도하지 않는다. */
export function useLinkStudyDiscord(studyId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (studyName: string) => linkStudyDiscord(studyId, studyName),
    retry: false,
    onSuccess: async () => {
      const queryKey = studyKeys.detail(studyId);
      // POST 성공으로 연결은 확정됐다. 먼저 진행 중인 조회를 취소해 이전 false 응답이 덮어쓰지 못하게 한다.
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueriesData<ApiStudyDetail>(
        { queryKey, exact: false, predicate: (q) => q.queryKey.length === 4 && q.queryKey[3] !== 'attendance-summary' },
        (detail) => (detail ? { ...detail, discordLinked: true, canLinkDiscord: false } : detail),
      );
      return queryClient.invalidateQueries({ queryKey });
    },
    onError: (error) => {
      // 다른 운영자가 먼저 연결했을 수 있다. 이름 중복과 같은 409이므로 상세를 다시 확인한다.
      if (error instanceof ApiError && error.status === 409) {
        return queryClient.invalidateQueries({ queryKey: studyKeys.detail(studyId) });
      }
    },
  });
}

/**
 * 공개(= 모집 시작) · 공개 취소 — `POST /api/admin/studies/{id}/publish` · `/unpublish`.
 * 목록은 서버 컴포넌트가 받으므로 부른 쪽이 `router.refresh()` 로 다시 받는다.
 */
export function usePublishStudy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ studyId, publish }: { studyId: number; publish: boolean }) => publishStudy(studyId, publish),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: studyKeys.all }),
  });
}

/**
 * 운영 종료 — `POST /api/admin/studies/{id}/close`. 종료(ENDED) → 운영 종료(CLOSED), 되돌릴 수 없다.
 * 목록은 서버 컴포넌트가 받으므로 부른 쪽이 `router.refresh()` 로 다시 받는다.
 */
/** 다음 달 기수 만들기. 이번 기수 상세(`canCreateNextCohort`)와 출석 탭의 달 넘기기(같은 클럽의 기수)가 함께 바뀐다. */
export function useCreateNextCohort(studyId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (capacity: number | null) => createNextCohort(studyId, capacity),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: studyKeys.all }),
        queryClient.invalidateQueries({ queryKey: programKeys.all }),
      ]),
  });
}

export function useCloseStudy(studyId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => closeStudy(studyId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: studyKeys.all }),
  });
}

export function useCloseRecruitment(studyId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => closeRecruitment(studyId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: studyKeys.all }),
  });
}

export function useReopenRecruitment(studyId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { recruitDeadline: string; capacity: number | null }) => reopenRecruitment(studyId, payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: studyKeys.all }),
  });
}
