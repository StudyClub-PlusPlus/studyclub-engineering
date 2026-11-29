'use client';

import { ClubAttendanceBoard } from '@console/components/ClubAttendanceBoard';
import { CLUBS, type ClubConfig } from '@console/lib/clubs';

import { useClubSheet, type ClubSheet } from '@/proto/club/sheet';

/**
 * 스터디 상세(클럽 기수)의 이번 기수 시트 — 위 요약 칸(출석률 · 참석자)과 출석 탭 · 다음 달 기수 창이 같은 값을 본다.
 * 클럽이 아니면 쓰지 않는다 (훅은 늘 부르므로 아무 클럽 자리를 연다).
 *
 * TODO(api): GET /api/admin/studies/{studyId}/attendances
 */
export function useClubCohort(club: ClubConfig | undefined): [ClubSheet, (next: ClubSheet) => void] {
  return useClubSheet(club ?? CLUBS[0]);
}

/** 스터디 상세(클럽 기수) › 출석 — 구글 시트를 대신하는 출석부 */
export function ClubStudyAttendance({
  sheet,
  setSheet,
  onDirtyChange,
}: {
  sheet: ClubSheet;
  setSheet: (next: ClubSheet) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { today } = sheet;
  return (
    <ClubAttendanceBoard
      sheet={sheet}
      onDirtyChange={onDirtyChange}
      onSave={async (book) => {
        // TODO(api): POST /api/admin/studies/{studyId}/attendances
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
