'use client';

import { useMemo } from 'react';

import { Button } from '@studyclub/ui';
import { CalendarPlus } from 'lucide-react';

import { toBook, toUpdates, useGroupAttendance, useSaveAttendance } from '@/features/attendance/api';
import { AttendanceBook, type BookColumn, type BookRow } from '@/features/attendance/AttendanceBook';
import { useParticipants } from '@/features/participants/queries';
import { toMeetings, useGroupMeetings } from '@/features/schedule/api';
import { GroupPicker } from '@/features/schedule/GroupPicker';
import { useScheduleGroups } from '@/features/schedule/groups';
import { hasTime, isKickoff } from '@/features/schedule/meetings';
import { wallParts } from '@/features/schedule/time';
import type { ApiStudyDetail } from '@/features/studies/types';
import { ApiError } from '@/lib/http';

/** 서버가 이유(errorCode)를 준 거절(4xx)은 그 문구를, 아니면(네트워크 · 5xx · 이유 없는 4xx) 무엇을 못 했는지만 — 다음 할 일은 옆 「다시 시도」다. */
function loadFailedText(error: Error | null, fallback: string) {
  return error instanceof ApiError && error.status < 500 && error.code ? error.message : fallback;
}

function LoadFailed({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div className='card px-6 py-10 text-center'>
      <p role='alert' className='type-body-sm text-fg-muted'>
        {text}
      </p>
      <Button size='sm' variant='secondary' className='mt-4' onClick={onRetry}>
        다시 시도
      </Button>
    </div>
  );
}

function Loading() {
  return (
    <p role='status' className='card px-6 py-10 text-center type-body-sm text-fg-muted'>
      출석부를 불러오는 중입니다.
    </p>
  );
}

/**
 * 출석 탭 — 반마다 누가 몇 번 나왔는지 보고 고친다. 명세: playground `console/studies/[id]/spec.ts` 의 `ATTENDANCE_SPEC`.
 *
 * 출석부는 **반마다 하나**다 — 반이 다르면 모이는 날이 다르다. 고른 반은 일정 탭과 같이 쓴다.
 * 열은 그 반의 회차다 — 일정 탭에서 더하고 고친 회차가 그대로 열이 된다. 회차는 여기서 만들지 않는다.
 * 반 칩으로 한 반씩 본다. 모든 반을 이어 보는 전체 보기는 두지 않는다 (2026-10-17 기획 결정).
 *
 * 줄(참가자) · 칸(출석)은 출석 명부 API, 열(회차)은 일정 탭과 같은 반 회차 목록이다 — `./api.ts` · `features/schedule/api.ts`.
 * 저장은 바뀐 칸만 `updates[]` 로, 참여 중단은 `withdrawals[]` 로 한 요청에 보낸다.
 * 불러오는 동안 · 못 불러왔을 때는 그 사실을 카드로 말한다 — 빈 화면이나 「아직 반이 없습니다」로 보이지 않게.
 */
export function AttendanceTab({
  detail,
  groupId,
  onGroup,
  onDirtyChange,
  guard,
  zone,
  onGoCrew,
  onAddMeeting,
}: {
  detail: ApiStudyDetail;
  /** 고른 반. 비었거나 없는 반이면 첫 반. */
  groupId: string;
  onGroup: (id: string) => void;
  onDirtyChange: (dirty: boolean) => void;
  /** 저장하지 않은 고침이 있으면 먼저 묻고, 나가기로 하면 `go` 를 부른다. */
  guard: (go: () => void) => void;
  /** 회차 머리의 시간대 — 반을 바꿔도 남는다. */
  zone: string;
  onGoCrew: () => void;
  /** 회차가 없는 반 — 일정 탭으로 가서 회차 추가(스터디 시간이 없으면 스터디 시간 정하기) 창을 연다. */
  onAddMeeting: () => void;
}) {
  const studyId = detail.id;

  // 신청자 탭에서 만든 서버 반 — 둘 이상이면 반 칩이 선다
  const { groups, loading, error: groupsError } = useScheduleGroups(studyId);
  // 반 목록은 참여 명단에서 온다 — 못 읽었을 때 「다시 시도」가 다시 부른다
  const participants = useParticipants(studyId);
  const group = groups.find((g) => g.id === groupId) ?? groups[0];
  const serverGroupId = group ? Number(group.id) : undefined;
  const meetingsQuery = useGroupMeetings(studyId, serverGroupId);
  const attendanceQuery = useGroupAttendance(studyId, serverGroupId);
  const meetings = useMemo(() => (meetingsQuery.data ? toMeetings(meetingsQuery.data) : []), [meetingsQuery.data]);
  const attendance = useMemo(() => (attendanceQuery.data ? toBook(attendanceQuery.data) : {}), [attendanceQuery.data]);
  const save = useSaveAttendance(studyId, serverGroupId ?? 0);

  // 줄은 출석 명부(중단한 사람 포함). 디스코드 닉네임은 명부 응답에서 직접 읽는다 (share D6).
  // 중단한 사람은 맨 아래로. 누구나 골라 출석을 바꿀 수 있고, 네비게이터는 참여 중단이 잠긴다 —
  // 신청자 탭에서 네비게이터 권한을 회수(크루로)한 뒤 중단한다. 역할은 명부의 LEADER.
  // 끝난 스터디의 참여자(COMPLETED)는 참여 중단이 잠긴다 — 끝났는지는 서버가 정한 명부 상태로 본다.
  const rows = useMemo<BookRow[]>(() => {
    return (attendanceQuery.data?.participants ?? [])
      .map((p) => ({
        id: String(p.participantId),
        name: p.displayName,
        discordNickname: p.discordNickname ?? null,
        ...(p.participantRole === 'LEADER' && { role: 'navigator' as const }),
        leftAt: p.leftAt ?? undefined,
        serverRate: p.attendanceRate,
        ...(p.participantStatus === 'COMPLETED' && { completed: true }),
      }))
      .sort((a, b) => Number(Boolean(a.leftAt)) - Number(Boolean(b.leftAt)));
  }, [attendanceQuery.data]);

  const columns = useMemo<BookColumn[]>(
    () =>
      meetings.map((m) => {
        const ymd = wallParts(new Date(m.scheduledAt), zone).date;
        return {
          id: m.id,
          head: isKickoff(m) ? '킥오프' : `${m.no}회`,
          day: `${Number(ymd.slice(5, 7))}/${ymd.slice(8, 10)}`,
          scheduledAt: m.scheduledAt,
          notCounted: isKickoff(m),
          presenters: [m.presenter1, m.presenter2].filter(Boolean),
        };
      }),
    [meetings, zone],
  );

  if (loading) return <Loading />;

  // 반 목록(참여 명단)을 못 읽었다 — 「아직 반이 없습니다」와 반 만들기를 보이면 반이 사라진 것처럼 보인다
  if (!group && groupsError) {
    return (
      <LoadFailed
        text={loadFailedText(groupsError, '반 목록을 불러오지 못했습니다.')}
        onRetry={() => void participants.refetch()}
      />
    );
  }

  // 반이 없으면 출석부도 없다. 그 사실과 갈 곳을 같이 말한다 — 할 일은 버튼이 말해 둘째 줄 안내를 두지 않는다
  if (!group) {
    return (
      <div className='card px-6 py-10 text-center'>
        <p className='type-label-lg text-fg'>아직 반이 없습니다.</p>
        <Button size='sm' className='mt-4' leadingIcon={<CalendarPlus size={15} />} onClick={onGoCrew}>
          반 만들기
        </Button>
      </div>
    );
  }

  return (
    <div>
      <GroupPicker groups={groups} groupId={group.id} onPick={(id) => guard(() => onGroup(id))} />

      {!meetingsQuery.data || !attendanceQuery.data ? (
        // 받아 둔 것이 없을 때만 — 다시 받기가 실패해도 받아 둔 출석부와 고친 칸은 그대로 둔다
        meetingsQuery.isError || attendanceQuery.isError ? (
          <LoadFailed
            text={loadFailedText(meetingsQuery.error ?? attendanceQuery.error, '출석부를 불러오지 못했습니다.')}
            onRetry={() => {
              if (meetingsQuery.isError) void meetingsQuery.refetch();
              if (attendanceQuery.isError) void attendanceQuery.refetch();
            }}
          />
        ) : (
          <Loading />
        )
      ) : meetings.length === 0 ? (
        // 반은 있는데 회차가 없다 — 회차는 일정 탭에서 만든다. 반 칩은 위에 남겨 다른 반으로 옮길 수 있게 한다.
        // 킥오프는 회차로 센다: 서버가 반마다 붙여 주는 킥오프 열에 크루의 킥오프 출석을 적는다(attendance 스펙 2026-12-11).
        // 정규 회차가 없다고 안내로 가리면 킥오프 날 출석을 못 적는다 — 일정 탭(정규 회차로만 가른다)과 다르다
        // 버튼은 일정 탭에서 여는 창의 이름과 같다(POL-0011 §5.1) — 할 일을 버튼이 말해 둘째 줄 안내를 두지 않는다
        <div className='card px-6 py-10 text-center'>
          <p className='type-label-lg text-fg'>
            {hasTime(group) ? '이 반에는 아직 회차가 없습니다.' : '이 반은 아직 스터디 시간이 없습니다.'}
          </p>
          <Button size='sm' className='mt-4' leadingIcon={<CalendarPlus size={15} />} onClick={onAddMeeting}>
            {hasTime(group) ? '회차 추가' : '스터디 시간 정하기'}
          </Button>
        </div>
      ) : (
        // 반을 바꾸면 출석부를 새로 연다 — 고치던 칸은 그 반의 것이다
        <AttendanceBook
          key={group.id}
          rows={rows}
          columns={columns}
          attendance={attendance}
          onDirtyChange={onDirtyChange}
          onSave={async (next, withdrawIds) => {
            const { updates } = toUpdates(
              attendance,
              next,
              columns.map((c) => c.id),
            );
            if (updates.length === 0 && withdrawIds.length === 0) return;
            // 결과는 표가 말한다(테두리가 걷히고 중단한 줄이 아래로 간다) — 토스트를 띄우지 않는다 (POL-0008 「창과 알림」 · 「저장을 기다리는 동안」).
            // 실패는 출석부가 작업 바 · 확인 창 안에 알린다. 다시 받은 값이 들어온 뒤에 끝난다(onSuccess 를 기다린다)
            await save.mutateAsync({ updates, withdrawals: withdrawIds.map(Number) });
          }}
        />
      )}
    </div>
  );
}
