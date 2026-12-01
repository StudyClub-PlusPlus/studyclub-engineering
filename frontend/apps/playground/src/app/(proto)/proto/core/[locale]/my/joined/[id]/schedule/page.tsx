'use client';

import { clubOfStudy } from '@console/lib/clubs';
import { ScheduleManager } from '@core/components/ScheduleManager';
import { useManage } from '@core/components/StudyManageShell';

import { CLUB_BOARD_SPEC, MANAGE_SPEC, SCHEDULE_SPEC } from './spec';
import { ScreenSpecRegistrar } from '@/proto/annotate';
import { ClubAttendance } from '@/proto/club/ClubAttendance';

/** 첫 탭 — 스터디는 일정(규칙 · 회차 · 발표자), 클럽은 출석 판(멤버 × 날짜, 보기만). 껍데기는 같다 */
export default function StudyManageSchedulePage() {
  const { study, group, role, canEdit, setDirty, locale, otherGroup } = useManage();
  const club = clubOfStudy(study);
  if (club)
    return (
      <>
        <ScreenSpecRegistrar spec={MANAGE_SPEC} />
        <ScreenSpecRegistrar spec={CLUB_BOARD_SPEC} />
        <ClubAttendance club={club} crew={role === 'crew'} />
      </>
    );
  return (
    <>
      <ScreenSpecRegistrar spec={MANAGE_SPEC} />
      <ScreenSpecRegistrar spec={SCHEDULE_SPEC} />
      <ScheduleManager
        // 다른 반은 그 반 회차를 보기만 한다 — 발표 신청도 그 반 명부에 있어야 해서 칸이 닫힌다
        key={group.id}
        study={study}
        group={group}
        source={otherGroup?.source}
        calendarLocale={locale === 'en' ? 'en' : 'ko'}
        canEdit={canEdit}
        onDirtyChange={setDirty}
      />
    </>
  );
}
