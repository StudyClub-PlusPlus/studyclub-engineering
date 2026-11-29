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
export function ClubAttendance({ club }: { club: ClubConfig }) {
  const [sheet] = useClubSheet(club);
  const month = Number(sheet.today.slice(5, 7));
  return (
    <div className='flex flex-col gap-3'>
      <div data-anno='clubboard:1' className='flex flex-wrap items-baseline gap-2'>
        <h2 className='type-title-md text-fg'>{month}월 출석</h2>
        <span className='tnum type-label-sm text-fg-muted'>멤버 {sheet.members.length}</span>
        <span className='type-label-sm text-fg-muted'>· 출석은 캡틴이 디스코드 인증을 보고 입력합니다</span>
      </div>
      <ClubBoard
        sheet={sheet}
        // 프로토의 「나」 — 명단 첫 사람
        meId={sheet.members[0]?.id}
        anno={{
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
    </div>
  );
}
