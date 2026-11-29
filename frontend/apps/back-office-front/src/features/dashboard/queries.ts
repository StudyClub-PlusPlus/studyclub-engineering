import { useEffect, useRef } from 'react';

import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import {
  attendanceTrend,
  crewTimezones,
  dashboardSummary,
  studiesByCategory,
  studyBoard,
} from '@/features/dashboard/repository';
import type {
  ApiAttendanceTrend,
  ApiDashboardSummary,
  ApiStudyBoard,
  StudyBoardView,
} from '@/features/dashboard/types';

// 운영 대시보드 — 키·fetcher·훅을 한 파일에 둔다.
// 영역마다 따로 부른다. 하나가 실패해도 나머지는 그린다 (PRD §3 API · spec 2.4).

/** 보드 칸마다 보여 주는 최대 행 수. 나머지는 「외 N개」로 접는다. */

/** 추세 구간. 서버는 12만 받는다. */

/** 기간 집계를 바꾸는 헤더 시간대는 캐시 키에도 포함한다. */
export const dashboardKeys = {
  all: ['dashboard'] as const,
  summaryAll: () => [...dashboardKeys.all, 'summary'] as const,
  summary: (timeZone: string | undefined) => [...dashboardKeys.summaryAll(), timeZone ?? null] as const,
  board: (view: StudyBoardView, timeZone: string | undefined) =>
    [...dashboardKeys.all, 'study-board', view, timeZone ?? null] as const,
  crewTimezones: () => [...dashboardKeys.all, 'crew-timezones'] as const,
  trendAll: () => [...dashboardKeys.all, 'attendance-trend'] as const,
  trend: (timeZone: string | undefined) => [...dashboardKeys.trendAll(), timeZone ?? null] as const,
  categories: () => [...dashboardKeys.all, 'studies-by-category'] as const,
};

/**
 * 들어올 때마다 다시 읽는다 (spec 2.1). 앱 기본값(1분)이면 1분 안에 돌아왔을 때 옛 수가 그대로 남는다.
 * 다시 읽는 동안에는 받아 둔 값을 그대로 보인다 — 실패하면 그 카드만 실패로 바꾼다(이전 값을 남기지 않는다).
 */
const ON_ENTRY = { staleTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false } as const;

export function useDashboardSummary(timeZone: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: dashboardKeys.summary(timeZone),
    queryFn: () => dashboardSummary(timeZone),
    enabled,
    ...ON_ENTRY,
  });
}

export function useStudyBoard(view: StudyBoardView, timeZone: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: dashboardKeys.board(view, timeZone),
    queryFn: () => studyBoard(view, timeZone),
    enabled,
    ...ON_ENTRY,
  });
}

/** 회원 설정 시간대로 분류한다 — 조회자 시간대와 상관없어 Query 가 없다. */
export function useCrewTimezones() {
  return useQuery({
    queryKey: dashboardKeys.crewTimezones(),
    queryFn: () => crewTimezones(),
    ...ON_ENTRY,
  });
}

export function useAttendanceTrend(timeZone: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: dashboardKeys.trend(timeZone),
    queryFn: () => attendanceTrend(timeZone),
    enabled,
    ...ON_ENTRY,
  });
}

/** 진행중·누적을 한 번에 받는다 — 범위를 바꿀 때 다시 부르지 않는다 (spec 4.7). */
export function useStudiesByCategory() {
  return useQuery({
    queryKey: dashboardKeys.categories(),
    queryFn: () => studiesByCategory(),
    ...ON_ENTRY,
  });
}

/**
 * 영역마다 따로 부르므로 그 사이에 기준이 바뀔 수 있다 (spec 2.3). 어긋나면 **한 번만** 다시 부른다.
 *
 * - 요약·보드·추세의 `timeZone` 이 서로 다르면 — 전체를 다시 부른다
 *   (조회 사이에 회원 설정이 바뀐 경우다)
 * - 요약의 이번 주와 추세의 이번 주가 다르면 — 조회 중에 주가 바뀐 것이다. 요약·추세를 함께 다시 부른다
 *
 * 다시 불러도 어긋나면 그대로 둔다 — 경계 시각에 걸리면 계속 부르다 끝나지 않을 수 있다.
 * 다시 읽는 중인 응답이 있으면 비교하지 않는다 — 지난 방문의 캐시와 새 응답이 잠깐 섞인 것을 어긋남으로 보지 않게.
 */
export function useDashboardConsistency({
  summary: summaryQuery,
  boards: boardQueries,
  trend: trendQuery,
}: {
  summary: Pick<UseQueryResult<ApiDashboardSummary>, 'data' | 'isFetching'>;
  boards: Pick<UseQueryResult<ApiStudyBoard>, 'data' | 'isFetching'>[];
  trend: Pick<UseQueryResult<ApiAttendanceTrend>, 'data' | 'isFetching'>;
}) {
  const queryClient = useQueryClient();
  const retried = useRef(false);

  const settled = ![summaryQuery, ...boardQueries, trendQuery].some((q) => q.isFetching);
  const summary = settled ? summaryQuery.data : undefined;
  const boards = settled ? boardQueries.map((q) => q.data) : [];
  const trend = settled ? trendQuery.data : undefined;

  const zones = new Set(
    [summary?.timeZone, ...boards.map((b) => b?.timeZone), trend?.timeZone].filter((z) => z !== undefined),
  );
  const zoneMismatch = zones.size > 1;
  const summaryWeek = summary?.attendanceComparison?.currentWeekStart;
  const trendWeek = trend?.points.find((p) => p.isCurrentWeek)?.weekStart;
  const weekMismatch = summaryWeek !== undefined && trendWeek !== undefined && summaryWeek !== trendWeek;

  useEffect(() => {
    if (retried.current || (!zoneMismatch && !weekMismatch)) return;
    retried.current = true;
    if (zoneMismatch) {
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
      return;
    }
    void queryClient.invalidateQueries({ queryKey: dashboardKeys.summaryAll() });
    void queryClient.invalidateQueries({ queryKey: dashboardKeys.trendAll() });
  }, [zoneMismatch, weekMismatch, queryClient]);
}

export { BOARD_PREVIEW, TREND_WEEKS } from './repository';
