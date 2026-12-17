'use client';

import { isKickoff, withAdded, zonedInstant, zoneOfStudy, type ProtoMeeting } from '@core/lib/meetings';
import { demoMyAttendance, getStudyCrew, studies } from '@studyclub/mock';
import { type Study, type StudyMeeting } from '@studyclub/types';
import { attendancePoint } from '@studyclub/utils';

/**
 * 회원 본인의 출석.
 *
 * **휴가는 크루가 신청한다.** 지금 참석은 디스코드 채널만 연다. 출석 확정은 네비게이터 디스코드 명령.
 *
 * - 지금 참석 버튼은 예정 시작 30분 전부터 활성 — 누르면 디스코드로 간다. 출석으로 저장하지 않는다
 * - 회차 생성 시 전원 ABSENT. 시작 전 화면은 결석을 그리지 않는다
 * - 휴가는 미리 알리는 것이라 언제든 신청 가능
 * - 휴가 취소는 회차 시작 전까지만. 거두면 ABSENT로 돌아가고, 시작 전이면 칸은 비어 보인다
 *
 * TODO(api): POST/DELETE 휴가는 크루. 출석 PRESENT/LATE 는 네비게이터 연동
 */

const KEY = 'sc_my_attendance';

/** 휴가는 회원이 미리 알리는 부재다. 운영자 출석부의 출석/지각/결석과는 별개 축. */
export type MyStatus = 'present' | 'late' | 'absent' | 'excused';

export const STATUS_LABEL: Record<MyStatus, string> = {
  present: '출석',
  late: '지각',
  absent: '결석',
  excused: '휴가',
};

export const STATUS_STYLE: Record<MyStatus, string> = {
  present: 'bg-success-100 text-success-700',
  late: 'bg-warning-100 text-warning-700',
  absent: 'bg-error-50 text-error-700',
  excused: 'bg-surface-2 text-fg-secondary',
};

type Store = Record<string, Record<string, MyStatus>>;

function read(): Store {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Store) : {};
  } catch {
    return {};
  }
}

function write(store: Store) {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // 저장 실패해도 화면 동작은 막지 않는다
  }
}

/**
 * 저장된 내 출석이 없거나 비었으면 데모 기록을 보인다 — 미리보기에 처음 들어온 날짜에 따라 시드가 비어 있을 수 있고,
 * 캡처처럼 시드 없이 열면 내 줄 · 내 스터디룸 카드가 늘 비어 화면을 판단할 수 없다.
 */
export function getMyAttendance(studyId: string): Record<string, MyStatus> {
  const stored = read()[studyId];
  if (stored && Object.keys(stored).length > 0) return stored;
  const study = studies.find((s) => s.id === studyId);
  return study ? demoMyAttendance(study, meetingsOf(study), new Date().toISOString().slice(0, 10)) : {};
}

/**
 * 프로토 미리보기용 내 출석. 회차 칸·출석률·완주 점수판이 같은 시드를 본다.
 * 시작전은 비우고, 참여중은 지난 회차만, 완주는 전 회차를 채운다.
 */
export function seedMyAttendance(studyIds: string[]) {
  const store: Store = {};
  const today = new Date().toISOString().slice(0, 10);
  for (const id of studyIds) {
    const study = studies.find((s) => s.id === id);
    if (!study) continue;
    store[id] = demoMyAttendance(study, meetingsOf(study), today);
  }
  write(store);
}

function save(studyId: string, meetingId: string, status: MyStatus) {
  const store = read();
  store[studyId] = { ...getMyAttendance(studyId), [meetingId]: status };
  write(store);
}

function clear(studyId: string, meetingId: string) {
  const store = read();
  const row = { ...getMyAttendance(studyId) };
  delete row[meetingId];
  store[studyId] = row;
  write(store);
}

/** 「매주 목 20:00 · 8주 과정」에서 시각을 뽑는다. 없으면 20:00 으로 본다. */
function startHour(study: Study): { h: number; m: number } {
  const raw = study.schedule?.ko ?? '';
  const m = raw.match(/(\d{1,2}):(\d{2})/);
  return m ? { h: Number(m[1]), m: Number(m[2]) } : { h: 20, m: 0 };
}

/** 회차 1회는 2시간으로 본다 — 종료 시각을 넘기면 더 이상 체크인할 수 없다. */
const DURATION_MIN = 120;
/** 이 시간을 넘겨 체크인하면 지각. */
const LATE_AFTER_MIN = 15;
/** 시작 이 시간 전부터 참석 버튼이 켜진다. */
const CHECKIN_OPEN_BEFORE_MIN = 30;

/** 예정 창 (SCHEDULED_AT). 실제 STARTS_AT/ENDS_AT는 네비게이터가 열 때. 프로토는 예정이 곧 창이다. */
export function meetingWindow(study: Study, meeting: StudyMeeting) {
  const proto = meeting as ProtoMeeting;
  let start: Date;
  if (proto.scheduledAt) {
    // 저장값(UTC) 그대로가 시작 순간이다.
    start = new Date(proto.scheduledAt);
  } else {
    // mock 회차는 일정 문구의 시각을 스터디 기준 시간대의 벽시계로 본다.
    const { h, m } = startHour(study);
    const hhmm = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    start = zonedInstant(meeting.date, proto.time ?? hhmm, zoneOfStudy(study.id));
  }
  const end = new Date(start.getTime() + DURATION_MIN * 60_000);
  return { start, end };
}

/** 시작 30분 전 ~ 회차 종료(예정). 지금 참석(디스코드) 버튼. 출석으로 저장하지 않는다. */
export function canCheckIn(study: Study, meeting: StudyMeeting, now = new Date()): boolean {
  const { start, end } = meetingWindow(study, meeting);
  const open = start.getTime() - CHECKIN_OPEN_BEFORE_MIN * 60_000;
  const t = now.getTime();
  return t >= open && t <= end.getTime();
}

/**
 * 화면에 보일 상태.
 * 저장값이 있으면 그것. 없으면 회차 생성 시 ABSENT.
 * 회차 시작 전의 결석은 칸에 그리지 않는다.
 */
export function resolveStatus(
  study: Study,
  meeting: StudyMeeting,
  stored: Record<string, MyStatus>,
  now = new Date(),
): MyStatus | undefined {
  const saved = stored[meeting.id];
  // 킥오프는 출석률에 넣지 않는다 — 기록이 없으면 결석이 아니라 빈 칸이다.
  if (isKickoff(meeting) && saved === undefined) return undefined;
  const started = now.getTime() >= meetingWindow(study, meeting).start.getTime();
  const raw: MyStatus = saved ?? 'absent';
  if (raw === 'absent' && !started) return undefined;
  return raw;
}

/** 네비게이터가 출석을 찍는 흐름의 프로토 흉내. 내 스터디룸 지금 참석은 이 함수를 부르지 않는다. */
export function checkIn(study: Study, meeting: StudyMeeting, now = new Date()): MyStatus | undefined {
  if (!canCheckIn(study, meeting, now)) return undefined;
  const { start } = meetingWindow(study, meeting);
  const status: MyStatus = now.getTime() <= start.getTime() + LATE_AFTER_MIN * 60_000 ? 'present' : 'late';
  save(study.id, meeting.id, status);
  return status;
}

export function takeLeave(study: Study, meeting: StudyMeeting): MyStatus {
  save(study.id, meeting.id, 'excused');
  return 'excused';
}

/** 회차가 시작되기 전인지. 시작된 휴가은 거두면 결석이 된다. */
export function canCancelLeave(study: Study, meeting: StudyMeeting, now = new Date()): boolean {
  return now.getTime() < meetingWindow(study, meeting).start.getTime();
}

/** 휴가 신청을 거둔다. 시작 후면 지우지 않는다. 지우면 ABSENT로 돌아가고, 시작 전이면 칸은 비어 보인다. */
export function cancelLeave(study: Study, meeting: StudyMeeting, now = new Date()): boolean {
  if (!canCancelLeave(study, meeting, now)) return false;
  if (getMyAttendance(study.id)[meeting.id] !== 'excused') return false;
  clear(study.id, meeting.id);
  return true;
}

/** 오늘 회차. 없으면 undefined — 오늘 모이지 않는 스터디다. */
export function todayMeeting(study: Study, today = new Date().toISOString().slice(0, 10)): StudyMeeting | undefined {
  return meetingsOf(study).find((m) => m.date === today);
}

/** 스터디 회차 + 네비게이터가 추가한 회차. 번호는 날짜순. */
export function meetingsOf(study: Study): ProtoMeeting[] {
  const { meetings, crew } = getStudyCrew(study);
  return withAdded(withDemoPresenters(meetings, crew), study.id);
}

/**
 * 프로토 예시 발표자 — 앞의 세 회차. 발표자가 하나도 없으면 출석부의 마이크 · 발표 횟수 · 일정 탭 발표자 열을 볼 수 없다.
 * 명부 5번째 · 9번째(프로토에서 참여 중단한 사람)는 넣지 않는다. 일정 탭에서 바꾸거나 비우면 그 값이 덮는다.
 * TODO(api): 회차 응답의 presenter1 · presenter2
 */
function withDemoPresenters(meetings: StudyMeeting[], crew: { id: string }[]): ProtoMeeting[] {
  const pairs = [
    [crew[1], crew[2]],
    [crew[3], undefined],
    [crew[0], crew[1]],
  ];
  return meetings.map((m, i) =>
    pairs[i] ? { ...m, presenter1: pairs[i][0]?.id, presenter2: pairs[i][1]?.id } : m,
  );
}

/** 내 출석률(%). (present + late × 0.5) / 대상 회차. 대상은 시작된 정규 회차 중 휴가가 아닌 것 — 킥오프는 뺀다. */
export function myRate(study: Study, stored: Record<string, MyStatus>, now = new Date()): number | undefined {
  const started = meetingsOf(study).filter(
    (m) => !isKickoff(m) && now.getTime() >= meetingWindow(study, m).start.getTime(),
  );
  if (started.length === 0) return undefined;
  const target = started.filter((m) => (stored[m.id] ?? 'absent') !== 'excused');
  if (target.length === 0) return undefined;
  const score = target.reduce((sum, m) => sum + attendancePoint(stored[m.id] ?? 'absent'), 0);
  return Math.round((score / target.length) * 100);
}

/** 표시 날짜가 달라도 기본 출석 대상은 실제로 시작한 가장 최근 회차다. */
export function latestStartedMeeting<T extends StudyMeeting>(meetings: T[], startOf: (meeting: T) => Date, now = Date.now()) {
  return meetings.map((meeting) => ({ meeting, start: startOf(meeting).getTime() }))
    .filter(({ start }) => start <= now)
    .sort((a, b) => b.start - a.start)[0]?.meeting;
}
