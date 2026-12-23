'use client';

import { Button } from '@studyclub/ui';

import { ClubAttendanceSection } from '@/features/attendance/ClubAttendanceSection';
import { useStudyAttendance } from '@/features/attendance/queries';
import { useStudyMeetings } from '@/features/schedule/queries';
import { ScheduleTab } from '@/features/schedule/ScheduleTab';
import { useManage } from '@/features/schedule/StudyManageShell';
import { StudyNotificationDestination } from '@/features/schedule/StudyNotificationDestination';

export default function StudyManageSchedulePage() {
  const { study } = useManage();
  // 클럽 기수는 첫 탭이 날짜 출석 판이다 — 일정 탭이 없다 (ST-044)
  if (study.kind === 'club') return <ClubAttendanceSection />;
  return <StudySchedule />;
}

function StudySchedule() {
  const { study, group, groupId, canEdit, ownGroup, notificationId, setDirty } = useManage();
  const meetingQuery = useStudyMeetings(Number(study.id), groupId);
  const attendanceQuery = useStudyAttendance(Number(study.id), groupId);
  async function refetchAll() {
    await Promise.all([meetingQuery.refetch(), attendanceQuery.refetch()]);
  }

  // 알림에서 온 길의 대기 · 실패 화면은 StudyNotificationDestination 이 맡는다 (PRD §2-7)
  if (!notificationId && meetingQuery.isPending) {
    return (
      <p role='status' className='card px-6 py-10 text-center type-body-sm text-fg-muted'>
        불러오는 중…
      </p>
    );
  }
  // 받아 둔 표가 있으면 다시 받기가 실패해도 그대로 둔다 — 저장하지 않은 고침을 지우지 않게
  if (!notificationId && !meetingQuery.data) {
    return (
      <div role='alert' className='card px-6 py-10 text-center type-body-sm text-fg-muted'>
        <p>일정을 불러오지 못했습니다.</p>
        <Button variant='secondary' size='sm' className='mt-3' onClick={() => void meetingQuery.refetch()}>
          다시 시도
        </Button>
      </div>
    );
  }

  return (
    <StudyNotificationDestination queries={[meetingQuery]}>
      <ScheduleTab
        study={study}
        group={group}
        groupId={groupId}
        meetingData={meetingQuery.data}
        attendanceData={attendanceQuery.data}
        refetchMeetings={refetchAll}
        canEdit={canEdit}
        // 끝났는지는 스터디 상세의 phase(서버 판정)로 본다 — 회차 쓰기를 409 로 막는 판정과 같은 기준이다
        ended={study.status === 'closed'}
        showCalendar={ownGroup}
        onDirty={setDirty}
      />
    </StudyNotificationDestination>
  );
}
