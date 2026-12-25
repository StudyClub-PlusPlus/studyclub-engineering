'use client';

import { useMemo, useState, type ReactNode } from 'react';

import { DayAttendanceBoard, MonthStepper, rosterLabels, seoulDay, toDayBoard, toDayUpdates, toast } from '@studyclub/ui';

import { useApplicationForm } from '@/features/application-form/queries';
import { useGroupAttendance, useSaveAttendance } from '@/features/attendance/api';
import { useParticipants } from '@/features/participants/queries';
import { useClubCohorts } from '@/features/studies/queries';
import type { ApiStudyDetail } from '@/features/studies/types';

/**
 * 출석 탭(클럽 기수) — 멤버 × 그 달 1일~말일 날짜 판. 구글 시트를 대신한다 (ST-043, specs/club-cohort 「출석」).
 *
 * 클럽 기수는 반이 하나(기본 반)이고 날마다 회차가 하나라, 기존 출석 명부 · 저장 API 를 그대로 쓴다.
 * 제목 옆 화살표로 같은 클럽의 다른 달(기수)을 연다 — 캡틴은 모든 달. 지난 기수는 기록만 고치고 참여 중단 · 취소는 진행 중인 기수만.
 */
export function ClubAttendanceTab({
  detail,
  onDirtyChange,
}: {
  detail: ApiStudyDetail;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const today = seoulDay(new Date());
  const ownMonth = detail.cohortMonth ?? (detail.startAt ? seoulDay(detail.startAt) : today).slice(0, 7);
  const [month, setMonth] = useState(ownMonth);
  const cohorts = useClubCohorts(detail.programId, detail.programTitle).data;
  const months = cohorts?.some((c) => c.month === ownMonth)
    ? cohorts.map((c) => c.month)
    : [...(cohorts ?? []).map((c) => c.month), ownMonth].sort();
  const studyId = cohorts?.find((c) => c.month === month)?.studyId ?? detail.id;

  return (
    <ClubMonth
      // 달을 바꾸면 판을 새로 연다 — 고르던 사람 · 일괄 날짜는 그 달의 것이다
      key={studyId}
      studyId={studyId}
      month={month}
      today={today}
      titleExtra={(dirty) => <MonthStepper months={months} value={month} onChange={setMonth} locked={dirty} />}
      onDirtyChange={onDirtyChange}
    />
  );
}

function ClubMonth({
  studyId,
  month,
  today,
  titleExtra,
  onDirtyChange,
}: {
  studyId: number;
  month: string;
  today: string;
  titleExtra: (dirty: boolean) => ReactNode;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const participants = useParticipants(studyId);
  const groupId = participants.data?.groups[0]?.groupId;
  const attendance = useGroupAttendance(studyId, groupId);
  const save = useSaveAttendance(studyId, groupId ?? 0);
  // 신청 답 열 이름 — 그 기수 신청 폼에서 「출석부 표시」를 고른 질문의 제목
  const form = useApplicationForm(studyId);
  const board = useMemo(() => (attendance.data ? toDayBoard(attendance.data, today) : null), [attendance.data, today]);

  if (!board) {
    const error = participants.error ?? attendance.error;
    const noGroup = participants.isSuccess && groupId === undefined;
    return (
      <p role={error ? 'alert' : 'status'} className='card px-6 py-10 text-center type-body-sm text-fg-muted'>
        {error
          ? error.message || '출석부를 불러오지 못했습니다.'
          : noGroup
            ? '이 기수에는 아직 출석부가 없습니다.'
            : '출석부를 불러오는 중입니다.'}
      </p>
    );
  }

  return (
    <DayAttendanceBoard
      month={month}
      days={board.days.size > 0 ? [...board.days.keys()].sort() : undefined}
      today={today}
      members={board.members}
      book={board.book}
      extraLabels={rosterLabels(board.members, form.data?.questions)}
      note='칸을 누를 때마다 출석 → 지각 → 결석 → 휴가 → 기록 없음 순서로 바뀝니다. 오늘 뒤 날짜는 휴가만 미리 넣을 수 있습니다. 「저장」을 눌러야 반영됩니다.'
      titleExtra={titleExtra}
      cellDays={[...board.days.keys()]}
      current={month === today.slice(0, 7)}
      saving={save.isPending}
      onDirtyChange={onDirtyChange}
      onSubmit={({ book, withdraw, reinstate }) => {
        const updates = toDayUpdates(board.book, book, board.days);
        if (updates.length === 0 && withdraw.length === 0 && reinstate.length === 0) return;
        save.mutate(
          {
            updates,
            withdrawals: withdraw.map(Number),
            ...(reinstate.length > 0 && { undoWithdrawals: reinstate.map(Number) }),
          },
          {
            onSuccess: () => toast.success('출석부를 저장했습니다.'),
            onError: (err) => toast.error(err.message || '출석부를 저장하지 못했습니다.'),
          },
        );
      }}
    />
  );
}
