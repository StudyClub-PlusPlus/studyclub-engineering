'use client';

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
  const { study, group, groupId, canEdit, setDirty } = useManage();
  const meetingQuery = useStudyMeetings(Number(study.id), groupId);
  const attendanceQuery = useStudyAttendance(Number(study.id), groupId);
  async function refetchAll() {
    await Promise.all([meetingQuery.refetch(), attendanceQuery.refetch()]);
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
        onDirty={setDirty}
      />
    </StudyNotificationDestination>
  );
}
