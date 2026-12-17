'use client';

import { AttendanceTabContent } from '@/features/attendance/AttendanceTabContent';
import { ClubAttendanceSection } from '@/features/attendance/ClubAttendanceSection';
import { useStudyAttendance } from '@/features/attendance/queries';
import { useStudyMeetings } from '@/features/schedule/queries';
import { useManage } from '@/features/schedule/StudyManageShell';
import { StudyNotificationDestination } from '@/features/schedule/StudyNotificationDestination';

export default function StudyManageAttendancePage() {
  const { study } = useManage();
  // 클럽 기수의 출석은 스터디 일정 첫 탭이다 — 예전 주소로 와도 같은 판을 보인다
  if (study.kind === 'club') return <ClubAttendanceSection />;
  return <StudyAttendance />;
}

function StudyAttendance() {
  const { study, group, groupId, canEdit } = useManage();
  const meetingQuery = useStudyMeetings(Number(study.id), groupId);
  const attendanceQuery = useStudyAttendance(Number(study.id), groupId);
  return (
    <StudyNotificationDestination queries={[meetingQuery, attendanceQuery]}>
      <AttendanceTabContent
        study={study}
        group={group}
        groupId={groupId}
        meetingData={meetingQuery.data}
        attendanceData={attendanceQuery.data}
        refetchAttendance={attendanceQuery.refetch}
        canEdit={canEdit}
      />
    </StudyNotificationDestination>
  );
}
