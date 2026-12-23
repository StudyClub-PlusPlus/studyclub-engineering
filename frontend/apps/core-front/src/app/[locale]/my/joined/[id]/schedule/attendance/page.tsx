'use client';

import { Button } from '@studyclub/ui';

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
  const { study, groupId, locale, canEdit, ownGroup, captain, notificationId } = useManage();
  const meetingQuery = useStudyMeetings(Number(study.id), groupId);
  const attendanceQuery = useStudyAttendance(Number(study.id), groupId);
  // 처음 받기가 실패한 것만 실패다. 받아 둔 data 가 있으면 다시 받기가 실패해도(isError) 격자를 그대로 둔다 —
  // 갈아엎으면 고치던 칸이 사라진다
  const attendanceFailed = attendanceQuery.isError && attendanceQuery.data === undefined;
  const meetingFailed = meetingQuery.isError && meetingQuery.data === undefined;

  // 격자는 두 응답(출석 · 회차의 발표자와 내 줄)을 함께 그린다. 못 읽은 것을 「회차 없음」으로 보이지 않는다 (POL-0008)
  // 알림에서 온 길의 대기 · 실패 화면은 StudyNotificationDestination 이 맡는다 (PRD §2-7)
  if (!notificationId && (attendanceFailed || meetingFailed)) {
    return (
      <div role='alert' className='card px-6 py-10 text-center'>
        <p className='type-label-lg'>출석부를 불러오지 못했습니다.</p>
        <Button
          size='sm'
          variant='secondary'
          className='mt-4'
          onClick={() => {
            if (attendanceFailed) void attendanceQuery.refetch();
            if (meetingFailed) void meetingQuery.refetch();
          }}
        >
          다시 시도
        </Button>
      </div>
    );
  }
  if (!notificationId && (attendanceQuery.isPending || meetingQuery.isPending)) {
    return (
      <p role='status' className='card px-6 py-10 text-center type-body-sm text-fg-muted'>
        불러오는 중…
      </p>
    );
  }

  return (
    <StudyNotificationDestination queries={[meetingQuery, attendanceQuery]}>
      <AttendanceTabContent
        study={study}
        groupId={groupId}
        meetingData={meetingQuery.data}
        attendanceData={attendanceQuery.data}
        refetchAttendance={attendanceQuery.refetch}
        // 주소의 ?group= 이 아니라 껍데기가 확인한 반 — 없는 반 값이 붙어 와도 그대로 넘기지 않는다
        scheduleHref={`/${locale}/my/joined/${study.id}/schedule${ownGroup ? '' : `?group=${groupId}`}`}
        canEdit={canEdit}
        captain={captain}
      />
    </StudyNotificationDestination>
  );
}
