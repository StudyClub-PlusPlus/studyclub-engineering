// 스터디 목록 조회 — 키·fetcher·훅을 한곳에. 브라우저가 백엔드를 직접 부른다.
import type { Study } from '@studyclub/types';
import { useQuery } from '@tanstack/react-query';

import { fetchBrowserStudies, fetchBrowserStudy, fetchRecruitmentZones, recordStudyView } from './browser-repository';
import { studyKeys } from './keys';
import { getDisplayTimeZone, useViewerKey } from '@/features/profile/use-display-timezone';
import type { StudySearch } from '@/features/studies/types';

/** SSR의 공개 목록을 먼저 보여주고, 로그인·지역이 바뀌면 해당 회원 기준으로 다시 조회한다. */
export function useStudies(search: StudySearch, initial?: Study[]) {
  const viewer = useViewerKey();
  const isDefault = Object.values(search).every((v) => v === undefined);
  return useQuery({
    queryKey: [...studyKeys.list(search), viewer],
    queryFn: () => fetchBrowserStudies(search, getDisplayTimeZone()),
    staleTime: 0,
    refetchOnMount: 'always',
    // 필터를 바꾸는 동안 이전 목록을 지우지 않는다 — 비었다 다시 차면 어디를 보고 있었는지 잃는다
    placeholderData: (previous) => previous ?? (isDefault ? initial : undefined),
  });
}

/** 상세. GET /api/studies/{studyId} */
/** initial = 서버에서 미리 받은 값 — 첫 HTML 에 본문이 실리게 한다(크롤러는 JS 를 거의 안 돌린다) */
export function useStudyDetail(studyId: number, initial?: Study | null) {
  const viewer = useViewerKey();
  return useQuery({
    queryKey: [...studyKeys.detail(studyId), viewer],
    ...(initial ? { placeholderData: initial } : {}),
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: () => fetchBrowserStudy(studyId, getDisplayTimeZone()),
    retry: false,
  });
}

/**
 * 공고를 열면 기록하고 조회 수를 받는다. POST /api/studies/{studyId}/views
 * 누구를 몇 번 셀지는 서버가 정한다 (하루(UTC) 한 번 · 캡틴 제외).
 */
export function useStudyViewCount(studyId: number, enabled: boolean) {
  const viewer = useViewerKey();
  return useQuery({
    queryKey: [...studyKeys.all, 'view', studyId, viewer],
    queryFn: () => recordStudyView(studyId),
    enabled,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
}

export function useRecruitmentZones() {
  return useQuery({
    queryKey: [...studyKeys.all, 'recruitment-zones'],
    queryFn: fetchRecruitmentZones,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
}
