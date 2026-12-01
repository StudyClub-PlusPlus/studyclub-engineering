'use client';

import type { ClubConfig } from '@console/lib/clubs';

import { ClubBoard } from './ClubBoard';
import { useClubSheet } from './sheet';

/**
 * 사용자 사이트 › 스터디 일정(클럽) › 출석 — 멤버 전원의 출석 판을 **보기만** 한다.
 * 지금 멤버에게 열어 두는 구글 시트를 대신한다. 입력은 캡틴이 운영 콘솔에서 한다.
 *
 * TODO(api): GET /api/me/studies/{studyId}/attendances — 그 기수 멤버만
 */
export function ClubAttendance({
  club,
  crew = true,
}: {
  club: ClubConfig;
  /** 캡틴은 명단에 없다 — 「나」 줄이 없다 */ crew?: boolean;
}) {
  const [sheet] = useClubSheet(club);
  const month = Number(sheet.today.slice(5, 7));
  return (
    <ClubBoard
      sheet={sheet}
      title={`${month}월 출석`}
      note={
        crew
          ? '출석은 캡틴이 디스코드 인증을 보고 입력합니다.'
          : '여기서는 보기만 합니다. 입력은 「백오피스 출석부」에서 합니다.'
      }
      // 프로토의 「나」 — 크루면 명단 첫 사람
      meId={crew ? sheet.members[0]?.id : undefined}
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
