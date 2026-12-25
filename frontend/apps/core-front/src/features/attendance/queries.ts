import { seoulDay } from '@studyclub/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { getClubCohorts, getClubRoster, getStudyAttendance, saveClubRoster } from '@/features/attendance/repository';
import { useJoinedStudyMemberships } from '@/features/my-studies/queries';
import { useProfileCompleted } from '@/features/profile-fields/use-profile-completed';
import { studyKeys } from '@/features/studies/keys';

export function useStudyAttendance(studyId: number, groupId: number) {
  // 프로필이 비어 있으면 출석부 API 가 403 PROFILE_REQUIRED 다 — 일정 화면이 들어오자마자 부르지 않는다
  const profileCompleted = useProfileCompleted();
  return useQuery({
    queryKey: studyKeys.attendance(studyId, groupId),
    queryFn: () => getStudyAttendance(studyId, groupId),
    enabled: profileCompleted && Number.isFinite(studyId) && Number.isFinite(groupId),
  });
}

/** 클럽 기수의 날짜 판. 캡틴은 백오피스 경로라 키를 나눈다 — 받는 줄이 다르다. */
export function useClubRoster(studyId: number, groupId: number | undefined, captain: boolean) {
  const profileCompleted = useProfileCompleted();
  return useQuery({
    queryKey: [...studyKeys.attendance(studyId, groupId ?? 0), captain ? 'admin' : 'me'] as const,
    queryFn: () => getClubRoster(studyId, groupId!, captain),
    // 캡틴 경로(/api/admin)는 프로필을 묻지 않는다
    enabled: (captain || profileCompleted) && groupId !== undefined,
  });
}

export function useSaveClubRoster(studyId: number, groupId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      updates: Parameters<typeof saveClubRoster>[1]['updates'];
      withdrawals: number[];
      undoWithdrawals?: number[];
    }) => saveClubRoster(studyId, { studyGroupId: groupId, ...body }),
    onSettled: () => client.invalidateQueries({ queryKey: studyKeys.attendance(studyId, groupId) }),
  });
}

type Cohort = { studyId: number; month: string };

const byMonth = (a: Cohort, b: Cohort) => a.month.localeCompare(b.month);

/**
 * 출석 판에서 오갈 수 있는 달(기수) — 오래된 것부터.
 * 캡틴은 이 클럽의 모든 기수, 크루는 내가 참여한 기수만. 내 스터디 목록에는 프로그램 ID 가 없어 제목으로 맞춘다 —
 * 클럽 기수의 제목은 프로그램 제목 그대로다 (specs/club-cohort 「다음 달 기수 만들기」).
 */
export function useClubMonths(program: { id: number; title: string }, captain: boolean) {
  const all = useQuery({
    queryKey: [...studyKeys.all, 'club-cohorts', program.id] as const,
    queryFn: () => getClubCohorts(program.id, program.title),
    enabled: captain,
    select: (items) =>
      items
        .flatMap((s) =>
          s.startAt ? [{ studyId: s.studyId, month: s.cohortMonth ?? seoulDay(s.startAt).slice(0, 7) }] : [],
        )
        .sort(byMonth),
  });
  const mine = useJoinedStudyMemberships();
  if (captain) return all.data;
  return mine.data?.items
    .filter((s) => s.studyKind === 'CLUB' && s.title === program.title && s.startAt)
    .map((s) => ({ studyId: s.studyId, month: s.cohortMonth ?? seoulDay(s.startAt!).slice(0, 7) }))
    .sort(byMonth);
}
