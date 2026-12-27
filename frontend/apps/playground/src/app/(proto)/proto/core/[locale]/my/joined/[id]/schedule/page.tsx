'use client';

import { CLUBS, clubOfStudy } from '@console/lib/clubs';
import { ScheduleManager } from '@core/components/ScheduleManager';
import { useManage } from '@core/components/StudyManageShell';

import { CLUB_BOARD_SPEC, MANAGE_SPEC, SCHEDULE_SPEC } from './spec';
import { SPEC as LEAD_SPEC } from '../meeting/[meetingId]/spec';
import { ScreenSpecRegistrar } from '@/proto/annotate';
import { cohortMonthOf } from '@/proto/club/club-card';
import { ClubAttendance } from '@/proto/club/ClubAttendance';
import { kindRules } from '@/proto/lib/study-kind';
import { CLUBBOOK_SPEC } from '@/proto/specs/club-cohort';

/** 첫 탭 — 스터디는 일정(규칙 · 회차 · 발표자), 클럽은 출석 판(멤버 × 날짜 — 크루는 보기만, 캡틴은 고친다). 껍데기는 같다 */
export default function StudyManageSchedulePage() {
  const { study, group, role, canEdit, scheduleOnly, setDirty, locale, otherGroup } = useManage();
  // 탭 이름(출석)과 같은 종류 규칙 표로 가른다. 설정에 없는 클럽(르네상스 등)은 내 스터디 카드처럼 첫 클럽의 판을 빌린다
  if (!kindRules(study).meetings) {
    const club = clubOfStudy(study) ?? CLUBS[0];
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
  }
  // 끝난 스터디는 회차를 바꾸지 않는다 — 실제 앱은 스터디 상세의 phase(CLOSED)로 같은 판정을 받는다
  const ended = study.status === 'closed';
  return (
    <>
      <ScreenSpecRegistrar spec={MANAGE_SPEC} />
      <ScreenSpecRegistrar spec={SCHEDULE_SPEC} />
      <ScreenSpecRegistrar spec={LEAD_SPEC} />
      <ScheduleManager
        // 다른 반은 그 반 회차를 보기만 한다 — 발표 신청도 그 반 명부에 있어야 해서 칸이 닫힌다
        key={group.id}
        study={study}
        group={group}
        source={otherGroup?.source}
        // 다른 반 회차는 내 일정이 아니다 — 캘린더에 넣는 버튼은 내 반에서만
        calendarLocale={otherGroup ? undefined : locale === 'en' ? 'en' : 'ko'}
        meetingHref={
          otherGroup
            ? undefined
            : (meetingId) => `/proto/core/${locale}/my/joined/${study.study_id}/meeting/${encodeURIComponent(meetingId)}`
        }
        canEdit={canEdit && !ended}
        allowPresenterSignup={!scheduleOnly && !ended}
        onDirtyChange={setDirty}
      />
    </>
  );
}
