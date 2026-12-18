import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import attendanceRepository from './repository';
import {
  type ApiAttendance,
  type ApiAttendanceStatus as ApiStatus,
  type AttendanceSavePayload,
  type AttendanceUpdate,
} from '@/features/attendance/repository';
import { scheduleKeys } from '@/features/schedule/api';
import type { AttendanceBook, AttendanceStatus } from '@/features/schedule/store';
import { studyKeys } from '@/features/studies/queries';

// 출석 탭의 서버 상태 — 명부 응답을 출석부 모양으로 바꾸고(`toBook` · `toUpdates`), React Query 로 읽고 쓴다.
// 서버 호출 자체는 `repository.ts` 에 있다. 열(회차)은 일정 탭과 같은 반 회차 목록(`schedule/api.ts` 의 `useGroupMeetings`)이다.

const FROM_API: Record<ApiStatus, AttendanceStatus> = {
  PRESENT: 'present',
  LATE: 'late',
  ABSENT: 'absent',
  EXCUSED: 'excused',
};
const TO_API = Object.fromEntries(Object.entries(FROM_API).map(([k, v]) => [v, k])) as Record<
  AttendanceStatus,
  ApiStatus
>;

/**
 * 응답 → 출석부(참가자 ID → 회차 ID → 상태). ID 는 회차 표와 같이 문자열이다.
 * 미입력(null) 칸과 **시작 전 회차의 결석** 칸은 비운다 — 서버는 회차를 추가할 때 시작 전 회차에도 결석(`ABSENT`)을 미리 만든다.
 */
export function toBook(res: ApiAttendance, now: Date = new Date()): AttendanceBook {
  const upcoming = new Set(res.meetings.filter((m) => Date.parse(m.scheduledAt) > now.getTime()).map((m) => m.id));
  const shown = (a: { meetingId: number; status: ApiStatus | null }) =>
    a.status !== null && !(a.status === 'ABSENT' && upcoming.has(a.meetingId));
  return Object.fromEntries(
    res.participants.map((p) => [
      String(p.participantId),
      Object.fromEntries(
        p.attendances.filter(shown).map((a) => [String(a.meetingId), FROM_API[a.status as ApiStatus]]),
      ),
    ]),
  );
}

/** 저장할 칸 — 지금 열(회차)에서 값이 바뀐 칸만. status = null 은 미체크로 되돌리기(행 삭제). */
export function toUpdates(
  saved: AttendanceBook,
  next: AttendanceBook,
  columnIds: string[],
): { updates: AttendanceUpdate[] } {
  const updates: AttendanceUpdate[] = [];
  for (const pid of new Set([...Object.keys(saved), ...Object.keys(next)])) {
    for (const mid of columnIds) {
      const before = saved[pid]?.[mid];
      const after = next[pid]?.[mid];
      if (before === after) continue;
      if (after === undefined) {
        updates.push({ meetingId: Number(mid), participantId: Number(pid), status: null });
      } else {
        updates.push({ meetingId: Number(mid), participantId: Number(pid), status: TO_API[after] });
      }
    }
  }
  return { updates };
}

/** 참여를 중단한 사람까지 — 출석부 맨 아래 흐린 줄로 남는다. */
export function useGroupAttendance(studyId: number, groupId: number | undefined) {
  return useQuery({
    queryKey: scheduleKeys.attendance(studyId, groupId ?? 0),
    queryFn: ({ signal }) => attendanceRepository.fetchBook(studyId, groupId!, signal),
    enabled: groupId !== undefined,
  });
}

/** 스터디 전체(모든 반) 출석률 0 ~ 1 — 상세 위 카드. 체크된 회차가 없으면 null. */
export function useStudyAttendanceRate(studyId: number) {
  return useQuery({
    queryKey: studyKeys.attendanceSummary(studyId),
    queryFn: ({ signal }) => attendanceRepository.fetchSummary(studyId, signal),
    select: (res) => res.attendanceRate,
  });
}

/** 출석과 참여 중단을 한 요청으로. */
export function useSaveAttendance(studyId: number, groupId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: Omit<AttendanceSavePayload, 'studyGroupId'>) =>
      attendanceRepository.save(studyId, { studyGroupId: groupId, ...body }),
    // 출석만이면 그 반(출석 · 회차)과 위 카드의 출석률만. 참여 중단 · 취소는 참여 명단 · 다른 탭 숫자도 바꿔 스터디 아래를 모두 다시 읽는다.
    // 성공했을 때만 — 저장은 전부 아니면 전무라 실패하면 서버 값이 그대로다. 실패 뒤 다시 읽으면 그 사이 다른 곳(디스코드 출석 등)에서
    // 바뀐 값으로 출석부가 새로 열려 고친 칸이 사라진다
    onSuccess: (_data, body) =>
      body.withdrawals.length > 0 || (body.undoWithdrawals?.length ?? 0) > 0
        ? client.invalidateQueries({ queryKey: studyKeys.detail(studyId) })
        : Promise.all([
            client.invalidateQueries({ queryKey: scheduleKeys.group(studyId, groupId) }),
            client.invalidateQueries({ queryKey: studyKeys.attendanceSummary(studyId), exact: true }),
          ]),
  });
}
