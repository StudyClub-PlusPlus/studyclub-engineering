'use client';

import { useSearchParams } from 'next/navigation';

import { Button } from '@studyclub/ui';

import { AttendanceTabContent } from '@/features/attendance/AttendanceTabContent';
import { ClubAttendanceSection } from '@/features/attendance/ClubAttendanceSection';
import { useStudyAttendance } from '@/features/attendance/queries';
import { useStudyMeetings } from '@/features/schedule/queries';
import { useManage } from '@/features/schedule/StudyManageShell';

export default function StudyManageAttendancePage() {
  const { study } = useManage();
  // 클럽 기수의 출석은 스터디 일정 첫 탭이다 — 예전 주소로 와도 같은 판을 보인다
  if (study.kind === 'club') return <ClubAttendanceSection />;
  return <StudyAttendance />;
}

function StudyAttendance() {
  const { study, groupId, locale, canEdit } = useManage();
  const otherGroup = useSearchParams().get('group');
  const meetingQuery = useStudyMeetings(Number(study.id), groupId);
  const attendanceQuery = useStudyAttendance(Number(study.id), groupId);

  // 격자는 두 응답(출석 · 회차의 발표자와 내 줄)을 함께 그린다. 못 읽은 것을 「회차 없음」으로 보이지 않는다 (POL-0008)
  if (attendanceQuery.isError || meetingQuery.isError) {
    return (
      <div role='alert' className='card px-6 py-10 text-center'>
        <p className='type-label-lg'>출석부를 불러오지 못했습니다.</p>
        <Button
          size='sm'
          variant='secondary'
          className='mt-4'
          onClick={() => {
            if (attendanceQuery.isError) void attendanceQuery.refetch();
            if (meetingQuery.isError) void meetingQuery.refetch();
          }}
        >
          다시 시도
        </Button>
      </div>
    );
  }
  if (attendanceQuery.isPending || meetingQuery.isPending) {
    return (
      <p role='status' className='card px-6 py-10 text-center type-body-sm text-fg-muted'>
        불러오는 중…
      </p>
    );
  }

  return (
    <AttendanceTabContent
      study={study}
      groupId={groupId}
      meetingData={meetingQuery.data}
      attendanceData={attendanceQuery.data}
      refetchAttendance={attendanceQuery.refetch}
      scheduleHref={`/${locale}/my/joined/${study.id}/schedule${otherGroup ? `?group=${otherGroup}` : ''}`}
      canEdit={canEdit}
    />
  );
}
