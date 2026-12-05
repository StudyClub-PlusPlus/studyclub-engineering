import { useQuery } from '@tanstack/react-query';

import { getMeetingRetros, getRetroStatus } from '@/features/meeting-retro/repository';

export const retroKeys = {
  all: ['meeting-retros'] as const,
  status: (studyId: number, groupId: number) => [...retroKeys.all, 'status', studyId, groupId] as const,
  list: (studyId: number, meetingId: number) => [...retroKeys.all, 'list', studyId, meetingId] as const,
};

const valid = (a: number, b: number | undefined): b is number =>
  Number.isFinite(a) && a > 0 && b != null && Number.isFinite(b) && b > 0;

export function useRetroStatus(studyId: number, groupId: number | undefined) {
  return useQuery({
    queryKey: retroKeys.status(studyId, groupId ?? 0),
    queryFn: () => getRetroStatus(studyId, groupId!),
    enabled: valid(studyId, groupId),
    retry: false,
  });
}

export function useMeetingRetros(studyId: number, meetingId: number | undefined) {
  return useQuery({
    queryKey: retroKeys.list(studyId, meetingId ?? 0),
    queryFn: () => getMeetingRetros(studyId, meetingId!),
    enabled: valid(studyId, meetingId),
    retry: false,
  });
}
