'use client';

import { clubOfStudy } from '@console/lib/clubs';
import { ScheduleManager } from '@core/components/ScheduleManager';
import { useManage } from '@core/components/StudyManageShell';

import { CLUB_BOARD_SPEC, MANAGE_SPEC, SCHEDULE_SPEC } from './spec';
import { ScreenSpecRegistrar } from '@/proto/annotate';
import { cohortMonthOf } from '@/proto/club/club-card';
import { ClubAttendance } from '@/proto/club/ClubAttendance';
import { CLUBBOOK_SPEC } from '@/proto/specs/club-cohort';

/** 첫 탭 — 스터디는 일정(규칙 · 회차 · 발표자), 클럽은 출석 판(멤버 × 날짜 — 크루는 보기만, 캡틴은 고친다). 껍데기는 같다 */
export default function StudyManageSchedulePage() {
  const { study, group, role, canEdit, scheduleOnly, setDirty, locale, otherGroup } = useManage();
  const club = clubOfStudy(study);
  if (club)
    return (
      <>
        <ScreenSpecRegistrar spec={MANAGE_SPEC} />
        {/* 캡틴은 운영 콘솔 출석부와 같은 편집 판 — 번호도 그 명세(ST-043)를 따른다 */}
        <ScreenSpecRegistrar spec={role === 'captain' ? CLUBBOOK_SPEC : CLUB_BOARD_SPEC} />
        <ClubAttendance
          key={study.id}
          club={club}
          initialMonth={cohortMonthOf(study, study.status !== 'closed')}
          captain={role === 'captain'}
          onDirtyChange={setDirty}
        />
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
        allowPresenterSignup={!scheduleOnly}
        onDirtyChange={setDirty}
      />
    </>
  );
}
