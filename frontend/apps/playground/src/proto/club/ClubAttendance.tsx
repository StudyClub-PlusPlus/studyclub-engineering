'use client';

import { useState } from 'react';

import { ClubStudyAttendance } from '@console/components/ClubBookSection';
import { CLUB_MONTHS, MY_CLUB_MONTHS } from '@console/lib/club-seed';
import type { ClubConfig } from '@console/lib/clubs';

import { ClubBoard } from './ClubBoard';
import { MonthNav } from './MonthNav';
import { CURRENT_MONTH, useClubSheet } from './sheet';

/**
 * 사용자 사이트 › 스터디 일정(클럽) › 출석 — 지금 멤버에게 열어 두는 구글 시트를 대신한다.
 *
 * - 크루: 멤버 전원의 출석 판을 **보기만** 한다. 내 줄이 맨 위. 달은 내가 참여한 기수만 넘긴다
 * - 캡틴: 모든 달을 넘긴다. 운영 콘솔 출석부와 같은 편집 판(칸 누르기 · 일괄 변경 · 참여 중단 · 저장)을 그대로 쓴다.
 *   스터디에서 네비게이터가 사용자 사이트 출석 탭에서 출석을 고치는 것과 같다. 같은 기록이라 어디서 고쳐도 같다
 *
 * TODO(api): 크루 GET /api/me/studies/{studyId}/attendances — 그 기수 멤버만
 *            캡틴 GET · POST /api/admin/studies/{studyId}/attendances (운영 콘솔과 같은 API)
 */
export function ClubAttendance({
  club,
  captain = false,
  initialMonth = CURRENT_MONTH,
  onDirtyChange,
}: {
  club: ClubConfig;
  /** 캡틴이면 고친다. 캡틴은 명단에 없어 「나」 줄이 없다 */
  captain?: boolean;
  initialMonth?: string;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [month, setMonth] = useState(initialMonth);
  const [sheet] = useClubSheet(club, month);
  if (captain) return <ClubStudyAttendance club={club} months={CLUB_MONTHS} onDirtyChange={onDirtyChange} />;
  const months = MY_CLUB_MONTHS.includes(initialMonth) ? MY_CLUB_MONTHS : [...MY_CLUB_MONTHS, initialMonth].sort();
  return (
    <ClubBoard
      sheet={sheet}
      title='출석'
      titleExtra={<MonthNav months={months} value={month} onChange={setMonth} anno='clubboard:1-1' />}
      note='출석은 캡틴이 디스코드 인증을 보고 입력합니다.'
      // 프로토의 「나」 — 명단 첫 사람
      meId={sheet.members[0]?.id}
      anno={{
        head: 'clubboard:1',
        legend: 'clubboard:2',
        table: 'clubboard:3',
        name: 'clubboard:3-1',
        extra: 'clubboard:3-2',
        dayHead: 'clubboard:3-3',
        cell: 'clubboard:3-4',
        total: 'clubboard:3-5',
        counts: 'clubboard:3-6',
      }}
    />
  );
}
