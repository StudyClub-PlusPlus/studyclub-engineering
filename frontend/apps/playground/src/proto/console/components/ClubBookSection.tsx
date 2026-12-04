'use client';

import { useState } from 'react';

import { ClubAttendanceBoard } from '@console/components/ClubAttendanceBoard';
import { CLUBS, type ClubConfig } from '@console/lib/clubs';

import { MonthNav } from '@/proto/club/MonthNav';
import { CURRENT_MONTH, useClubSheet, type ClubSheet } from '@/proto/club/sheet';

/**
 * 스터디 상세(클럽 기수)의 이번 기수 시트 — 위 요약 칸(출석률 · 참석자)과 출석 탭 · 다음 달 기수 창이 같은 값을 본다.
 * 클럽이 아니면 쓰지 않는다 (훅은 늘 부르므로 아무 클럽 자리를 연다).
 *
 * TODO(api): GET /api/admin/studies/{studyId}/attendances
 */
export function useClubCohort(club: ClubConfig | undefined): [ClubSheet, (next: ClubSheet) => void] {
  return useClubSheet(club ?? CLUBS[0]);
}

/**
 * 스터디 상세(클럽 기수) › 출석 — 구글 시트를 대신하는 출석부.
 * 제목 오른쪽 화살표로 달(기수)을 넘긴다 — `months` 안에서만. 기본은 이번 기수
 */
export function ClubStudyAttendance({
  club,
  months,
  onDirtyChange,
}: {
  club: ClubConfig;
  /** 볼 수 있는 달 — 캡틴은 이 클럽의 모든 기수 */
  months: string[];
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [month, setMonth] = useState(CURRENT_MONTH);
  const [sheet, setSheet] = useClubSheet(club, month);
  const { today } = sheet;
  return (
    <ClubAttendanceBoard
      sheet={sheet}
      current={month === CURRENT_MONTH}
      titleExtra={(dirty) => (
        <MonthNav months={months} value={month} onChange={setMonth} locked={dirty} anno='clubbook:1-2' />
      )}
      onDirtyChange={onDirtyChange}
      onSave={async (book) => {
        // TODO(api): POST /api/admin/studies/{studyId}/attendances — 고른 달 기수의 studyId
        await new Promise((r) => setTimeout(r, 400));
        setSheet({ ...sheet, book });
      }}
      onWithdraw={(ids) =>
        setSheet({
          ...sheet,
          members: sheet.members.map((m) => (ids.includes(m.id) ? { ...m, leftOn: today } : m)),
        })
      }
      onReinstate={(id) =>
        setSheet({ ...sheet, members: sheet.members.map((m) => (m.id === id ? { ...m, leftOn: undefined } : m)) })
      }
    />
  );
}
