'use client';

import { useMemo, useState, type ReactNode } from 'react';

import { DayAttendanceBoard, MonthStepper, rosterLabels, seoulDay, toDayBoard, toDayUpdates, toast } from '@studyclub/ui';

import { useStudyApplicationForm } from '@/features/applications/queries';
import { useClubMonths, useClubRoster, useSaveClubRoster } from '@/features/attendance/queries';
import { useStudyGroupInfo } from '@/features/schedule/queries';
import { useManage } from '@/features/schedule/StudyManageShell';
import { StudyNotificationDestination } from '@/features/schedule/StudyNotificationDestination';

/**
 * 스터디 일정(클럽 기수) › 출석 — 지금 멤버에게 열어 두는 구글 시트를 대신하는 날짜 판 (ST-044 · ST-043).
 *
 * - 크루: 멤버 전원을 보기만 한다. 내 줄이 맨 위. 내가 참여한 달만 넘긴다
 * - 캡틴: 백오피스 출석부와 같은 편집 판 · 같은 API. 이 클럽의 모든 달을 넘긴다
 */
export function ClubAttendanceSection() {
  const { study, captain, setDirty } = useManage();
  const today = seoulDay(new Date());
  const ownMonth = study.cohortMonth ?? (study.startAt ? seoulDay(study.startAt) : today).slice(0, 7);
  const [month, setMonth] = useState(ownMonth);
  const cohorts = useClubMonths(
    { id: Number(study.program?.id), title: study.program?.title.ko ?? study.title.ko },
    captain,
  );
  const months = cohorts?.some((c) => c.month === ownMonth)
    ? cohorts.map((c) => c.month)
    : [...(cohorts ?? []).map((c) => c.month), ownMonth].sort();
  const studyId = cohorts?.find((c) => c.month === month)?.studyId ?? study.study_id;

  return (
    <ClubMonth
      // 달을 바꾸면 판을 새로 연다 — 고르던 사람 · 일괄 날짜는 그 달의 것이다
      key={studyId}
      studyId={studyId}
      month={month}
      today={today}
      captain={captain}
      titleExtra={(dirty) => <MonthStepper months={months} value={month} onChange={setMonth} locked={dirty} />}
      onDirtyChange={setDirty}
    />
  );
}

function ClubMonth({
  studyId,
  month,
  today,
  captain,
  titleExtra,
  onDirtyChange,
}: {
  studyId: number;
  month: string;
  today: string;
  captain: boolean;
  titleExtra: (dirty: boolean) => ReactNode;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const info = useStudyGroupInfo(studyId);
  const groupId = info.data?.studyGroup.id;
  const roster = useClubRoster(studyId, groupId, captain);
  const save = useSaveClubRoster(studyId, groupId ?? 0);
  const board = useMemo(() => (roster.data ? toDayBoard(roster.data, today) : null), [roster.data, today]);
  // 신청 답 열 이름 — 그 기수 신청 폼에서 「출석부 표시」를 고른 질문의 제목. 답이 있을 때만 읽는다
  const hasAnswers = board?.members.some((m) => m.extras.some(Boolean)) ?? false;
  const form = useStudyApplicationForm(studyId, hasAnswers);

  const error = info.error ?? roster.error;
  const me = info.data?.me.participantId;
  const content = !board ? (
    <p role={error ? 'alert' : 'status'} className='card px-6 py-10 text-center type-body-sm text-fg-muted'>
      {error ? error.message || '출석 판을 불러오지 못했습니다.' : '출석 판을 불러오는 중입니다.'}
    </p>
  ) : (
    <DayAttendanceBoard
      month={month}
      days={board.days.size > 0 ? [...board.days.keys()].sort() : undefined}
      today={today}
      members={board.members}
      book={board.book}
      extraLabels={rosterLabels(board.members, form.data?.questions)}
      meId={me == null ? undefined : String(me)}
      note={
        captain
          ? '칸을 누를 때마다 출석 → 지각 → 결석 → 휴가 → 기록 없음 순서로 바뀝니다. 오늘 뒤 날짜는 휴가만 미리 넣을 수 있습니다. 「저장」을 눌러야 반영됩니다.'
          : '출석은 캡틴이 디스코드 인증을 보고 입력합니다. 고칠 곳이 있으면 캡틴에게 말해 주세요.'
      }
      titleExtra={titleExtra}
      cellDays={[...board.days.keys()]}
      current={month === today.slice(0, 7)}
      saving={save.isPending}
      onDirtyChange={onDirtyChange}
      onSubmit={
        captain
          ? ({ book, withdraw, reinstate }) => {
              const updates = toDayUpdates(board.book, book, board.days);
              if (updates.length === 0 && withdraw.length === 0 && reinstate.length === 0) return;
              save.mutate(
                {
                  updates,
                  withdrawals: withdraw.map(Number),
                  ...(reinstate.length > 0 && { undoWithdrawals: reinstate.map(Number) }),
                },
                {
                  onSuccess: () => toast.success('출석을 저장했습니다.'),
                  onError: (err) => toast.error(err.message || '출석을 저장하지 못했습니다.'),
                },
              );
            }
          : undefined
      }
    />
  );
  return <StudyNotificationDestination queries={[info, roster]}>{content}</StudyNotificationDestination>;
}
