'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { AttendanceTab } from '@console/components/AttendanceTab';
import { ruleFromMeetings } from '@console/lib/schedule';
import { useManage } from '@core/components/StudyManageShell';
import { getMyAttendance, meetingWindow, meetingsOf } from '@core/lib/attendance';
import { bookFromSchedule, wallParts, zonedInstant, type ProtoMeeting } from '@core/lib/meetings';
import { getGroupAttendance, saveGroupAttendance, type AttendanceBook } from '@core/lib/navigator-attendance';
import { ME_ID, participantsOf, withdrawParticipant } from '@core/lib/schedule-board';
import { dropPresenters, studySource } from '@core/lib/schedule-source';
import { scheduleZoneTitle } from '@core/lib/schedule-timezone';
import { type OtherGroupView } from '@core/lib/study-groups';
import { useDisplayTimeZone } from '@core/lib/use-display-timezone';
import { Button } from '@studyclub/ui';

import { ATTENDANCE_SPEC, MANAGE_SPEC } from '../spec';
import { ScreenSpecRegistrar } from '@/proto/annotate';

/**
 * 출석부 — 백오피스 출석부와 같은 격자. 다른 점은 범위뿐이다: 여기는 **내 분반의 참여자만**.
 * 다른 반은 백오피스 출석부에서 반 칩으로 골라 본다 — 캡틴에게는 정보 카드 바로가기 줄 맨 앞(「디스코드」 왼쪽)에 그리로 가는 버튼을 둔다.
 *
 * 구글 시트처럼 출석과 발표를 한 격자에 보인다. 발표는 일정의 발표자1·2에서 가져온다.
 * 크루는 분반 전원의 기록을 보기만 한다. 킥오프 열은 출석률에 넣지 않는다.
 *
 * 캡틴·네비게이터는 체크박스로 참여자를 골라 출석을 한 번에 적용하거나 「중단 예정」으로 둔다.
 * 운영진(나 · 캡틴 · 네비게이터)도 고를 수 있다 — 참여 중단만 막는다.
 * 회차 머리의 날짜는 내 프로필 시간대로 표시한다. 출석 판정·집계는 반 기준을 유지한다.
 * 저장을 누르면 확인 창을 거쳐 출석과 참여 중단이 함께 반영된다. 되돌리기는 없다.
 * 하차·제명을 가르지 않는다 — 사유는 묻지도 남기지도 않는다.
 */
/**
 * 참여 중단이 잠긴 이유 — 고른 사람 중 막힌 사람의 역할로 말한다. 사용자 사이트는 나 · 캡틴 · 네비게이터를 모두 막는다.
 * 「나」는 운영진이라 늘 역할이 있다(크루는 이 화면을 고치지 않는다).
 * 캡틴이 네비게이터를 골랐으면 다음 할 일을 붙인다 (POL-0011 §3.4) — 백오피스 출석부 화면도 네비게이터를 잠그니,
 * 백오피스 신청자 탭에서 역할을 크루로 바꾼 뒤 중단한다. 네비게이터에게는 붙이지 않는다 — 백오피스에 들어가지 못한다.
 */
function withdrawBlockedText(blocked: { role?: 'captain' | 'navigator' }[], captain: boolean): string {
  const navigator = blocked.some((c) => c.role === 'navigator');
  const roles = [blocked.some((c) => c.role === 'captain') && '캡틴', navigator && '네비게이터'].filter(
    (r): r is string => Boolean(r),
  );
  const reason = `${roles.join(' · ')}${roles.at(-1) === '캡틴' ? '은' : '는'} 참여 중단할 수 없습니다.`;
  if (!captain || !navigator) return reason;
  return `${reason} ${roles.length > 1 ? '네비게이터는 ' : ''}백오피스 신청자 탭에서 역할을 크루로 바꾼 뒤 참여 중단해 주세요.`;
}

/** 클럽 기수는 이 탭이 없다 — 첫 탭이 곧 출석 판이다 (`schedule/page.tsx`) */
export default function StudyManageAttendancePage() {
  const { otherGroup } = useManage();
  if (otherGroup)
    return (
      <>
        <ScreenSpecRegistrar spec={MANAGE_SPEC} />
        <ScreenSpecRegistrar spec={ATTENDANCE_SPEC} />
        <OtherGroupAttendance view={otherGroup} />
      </>
    );
  if (otherGroup)
    return (
      <>
        <ScreenSpecRegistrar spec={MANAGE_SPEC} />
        <ScreenSpecRegistrar spec={ATTENDANCE_SPEC} />
        <OtherGroupAttendance view={otherGroup} />
      </>
    );
  return <StudyAttendance />;
}

/** 반 칩으로 고른 다른 반 — 그 반 전원의 출석을 보기만 한다. 체크 · 저장 · 참여 중단은 없다. */
function OtherGroupAttendance({ view }: { view: OtherGroupView }) {
  const { study, locale } = useManage();
  const zone = useDisplayTimeZone();
  const rows = view.crew
    .map((c) => ({
      ...c,
      left: c.left && { label: '참여 중단', at: c.left.at },
      manageable: false,
      withdrawable: false,
    }))
    .sort((a, b) => Number(Boolean(a.left)) - Number(Boolean(b.left)));
  const instantOf = (m: ProtoMeeting) =>
    m.scheduledAt ? new Date(m.scheduledAt) : zonedInstant(m.date, m.time ?? view.group.startAt, view.group.timeZone);
  if (view.meetings.length === 0) {
    return (
      <div className='card px-6 py-10 text-center'>
        <p className='type-label-lg text-fg'>아직 회차가 없습니다.</p>
        <p className='mt-1.5 type-body-sm text-fg-muted'>회차가 생기면 출석부가 보입니다.</p>
      </div>
    );
  }
  return (
    <div data-anno='book:3'>
      <AttendanceTab
        key={view.cls.id}
        study={study}
        crew={rows}
        meetings={view.meetings}
        attendance={view.attendance}
        classes={[view.cls]}
        classId={view.cls.id}
        onClass={() => {}}
        onSave={async () => {}}
        onGoCrew={() => {}}
        readOnly
        presentersOf={view.book.presentersOf}
        notCounted={view.book.notCounted}
        headOf={view.book.headOf}
        startAt={view.group.startAt}
        title='출석'
        toolbar={
          <span className='type-label-sm text-fg-secondary'>
            내 시간대: {scheduleZoneTitle(zone, locale === 'en' ? 'en' : 'ko')}
          </span>
        }
        instantOf={instantOf}
        whenOf={(m) => wallParts(instantOf(m as ProtoMeeting), zone)}
      />
    </div>
  );
}

function StudyAttendance() {
  const router = useRouter();
  const { study, group, locale, canEdit, captain, setDirty } = useManage();
  const [book, setBook] = useState<AttendanceBook | null>(null);
  const zone = useDisplayTimeZone();
  /** 중단·재개 뒤 다시 그려 명단을 새로 읽는다 — 프로토는 브라우저 저장소에서 읽는다. */
  const [, rerender] = useState(0);

  // 프로토의 「나」는 분반 명부 밖에 있다 — 내 출석 기록(내 스터디 카드와 같은 값)을 내 줄에 채운다.
  useEffect(() => {
    const group = getGroupAttendance(study);
    setBook(group[ME_ID] ? group : { ...group, [ME_ID]: { ...getMyAttendance(study.id) } });
  }, [study]);

  const meetings = meetingsOf(study);
  // 중단한 사람은 맨 아래로. 하차·제명을 가르지 않고 누구에게나 「참여 중단」.
  // 누구나 골라 출석을 적용할 수 있다. 나 · 캡틴 · 네비게이터는 참여 중단만 못 한다 — 운영진의 역할은 백오피스에서 캡틴이 바꾼다.
  const crew = participantsOf(study)
    .map((p) => ({
      ...p,
      // 닉네임 열에는 닉네임만 — 동명이인은 옆 「디스코드 닉네임」 열이 가른다
      name: p.nickname ?? p.name,
      left: p.left && { label: '참여 중단', at: p.left.at },
      manageable: true,
      withdrawable: !p.me && !p.role,
    }))
    .sort((a, b) => Number(Boolean(a.left)) - Number(Boolean(b.left)));

  /** 저장 때 출석과 함께 불린다 — 확인 창은 출석 격자가 띄운다. */
  async function withdraw(ids: string[]) {
    // TODO(api): 출석 저장과 한 요청으로 — POST /api/studies/{studyId}/attendances 의 withdrawals[]
    await new Promise((r) => setTimeout(r, 200));
    for (const id of ids) withdrawParticipant(study.id, id);
    // 중단한 뒤에 시작하는 회차의 발표자 칸은 비운다 — 이미 지난 회차의 발표 기록은 남긴다
    dropPresenters(studySource(study, group.timeZone), ids, new Date());
    rerender((v) => v + 1);
  }
  const { presentersOf, notCounted, headOf } = bookFromSchedule(meetings);
  const schedulePath = `/proto/core/${locale}/my/joined/${study.study_id}/schedule`;

  async function save(next: AttendanceBook) {
    // TODO(api): GET  /api/me/studies/{id}/attendances?studyGroupId={groupId}
    //            POST /api/admin/studies/{id}/attendances — body: { studyGroupId, updates[] }
    await new Promise((r) => setTimeout(r, 400));
    saveGroupAttendance(study, next);
    setBook(next);
  }

  return (
    <>
      <ScreenSpecRegistrar spec={MANAGE_SPEC} />
      <ScreenSpecRegistrar spec={ATTENDANCE_SPEC} />

      {meetings.length === 0 ? (
        <div data-anno='book:4' className='card px-6 py-10 text-center'>
          <p className='type-label-lg text-fg'>아직 회차가 없습니다.</p>
          {/* 운영진은 아래 「일정으로 가기」가 할 일을 말한다. 크루만 언제 보이는지 한 줄 덧붙인다 */}
          {!canEdit && <p className='mt-1.5 type-body-sm text-fg-muted'>회차가 생기면 출석부가 보입니다.</p>}
          {canEdit && (
            <Button size='sm' className='mt-4' onClick={() => router.push(schedulePath)}>
              일정으로 가기
            </Button>
          )}
        </div>
      ) : !book ? (
        // 브라우저 저장소를 읽는 한 순간 — 「회차 없음」이나 빈 화면으로 보이지 않게 (POL-0008)
        <p role='status' className='card px-6 py-10 text-center type-body-sm text-fg-muted'>
          불러오는 중…
        </p>
      ) : (
        <div data-anno='book:3'>
          <AttendanceTab
            study={study}
            crew={crew}
            meetings={meetings}
            attendance={book}
            classes={[{ id: group.id, title: group.name, rule: ruleFromMeetings(study, meetings) }]}
            classId={group.id}
            onClass={() => {}}
            onSave={save}
            onGoCrew={() => router.push(schedulePath)}
            onDirtyChange={setDirty}
            readOnly={!canEdit}
            presentersOf={presentersOf}
            notCounted={notCounted}
            headOf={headOf}
            onWithdraw={withdraw}
            startAt={group.startAt}
            title='출석'
            toolbar={
              <span data-anno='book:3-11' className='type-label-sm text-fg-secondary'>
                내 시간대: {scheduleZoneTitle(zone, locale === 'en' ? 'en' : 'ko')}
              </span>
            }
            instantOf={(m) => meetingWindow(study, m).start}
            whenOf={(m) => wallParts(meetingWindow(study, m).start, zone)}
            withdrawBlockedText={(blocked) => withdrawBlockedText(blocked, captain)}
          />
        </div>
      )}
    </>
  );
}
