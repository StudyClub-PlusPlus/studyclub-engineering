import { CAPTAIN_STUDY_IDS, getWithdrawnParticipants } from './meetings';
import type { studies } from '../../data';

type MockStudy = (typeof studies)[number];
type Status = 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED';

/**
 * 클럽 기수의 출석 명부 — 날마다 회차 하나, 열이 곧 날짜다 (specs/club-cohort 「출석」).
 * 오늘(KST) 뒤 날은 캡틴이 미리 넣은 휴가만 있고, 명부는 구글 시트처럼 닉네임 · 목표 시간(`rosterAnswers`) 줄이다.
 *
 * 실제 API(구현완료, #588): GET /api/me/studies/:studyId/attendances · GET · POST /api/admin/studies/:studyId/attendances
 * — 회차 `date` · 참가자 `rosterAnswers` · 저장의 `undoWithdrawals[]` 이름을 그대로 따른다.
 */

const MEMBERS: Array<{ name: string; goal: string }> = [
  { name: '새벽세시', goal: '오전 5시' },
  { name: '모닝커피', goal: '오전 6시' },
  { name: '코딩하는곰', goal: '오전 6시' },
  { name: '꾸준함', goal: '오전 5시' },
  { name: '하루한걸음', goal: '오전 7시' },
  { name: '오늘도출근', goal: '오전 6시' },
  { name: '데이터덕후', goal: '오전 6시' },
  { name: '아침산책', goal: '오전 6시 30분' },
];
/** 그 달 10일에 참여를 중단한 사람 — 맨 아래 흐린 줄 */
const LEFT_MEMBER = 4;
const LEFT_DAY = 10;
const CYCLE: Array<Status | null> = [
  'PRESENT',
  'PRESENT',
  'PRESENT',
  'LATE',
  'PRESENT',
  'EXCUSED',
  'PRESENT',
  'ABSENT',
  'PRESENT',
  null,
];

const seoulDay = (at: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(
    new Date(at),
  );

/** 캡틴이 저장한 칸 — 참여자 ID → 회차 ID → 값(null = 지움). 참여 중단 취소한 사람. */
const savedState = new Map<number, Map<number, Map<number, Status | null>>>();
const reinstatedState = new Map<number, Set<number>>();

export function isClubStudy(study: MockStudy | undefined): boolean {
  return study?.kind === 'club' && Boolean(study.startAt);
}

export function saveClubRoster(
  studyId: number,
  body: {
    updates?: Array<{
      meetingId: number;
      participantId: number;
      status: Status | null;
    }>;
    undoWithdrawals?: number[];
  },
) {
  const saved =
    savedState.get(studyId) ?? new Map<number, Map<number, Status | null>>();
  for (const u of body.updates ?? []) {
    const row = saved.get(u.participantId) ?? new Map<number, Status | null>();
    row.set(u.meetingId, u.status);
    saved.set(u.participantId, row);
  }
  savedState.set(studyId, saved);
  if (body.undoWithdrawals?.length) {
    const back = reinstatedState.get(studyId) ?? new Set<number>();
    for (const id of body.undoWithdrawals) {
      back.add(id);
      getWithdrawnParticipants(studyId).delete(id);
    }
    reinstatedState.set(studyId, back);
  }
}

export function clubRoster(study: MockStudy, myName: string) {
  const studyId = study.study_id;
  const month = study.startAt!.slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const today = seoulDay(Date.now());
  const meetings = Array.from({ length: last }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, '0')}`;
    return {
      id: studyId * 100 + i + 1,
      scheduledAt: `${date}T00:00:00+09:00`,
      date,
    };
  });
  const captain = CAPTAIN_STUDY_IDS.has(studyId);
  const withdrawn = getWithdrawnParticipants(studyId);
  const reinstated = reinstatedState.get(studyId) ?? new Set<number>();
  const saved = savedState.get(studyId);

  // 크루 기수는 나(1번)가 명단에 있고 캡틴은 따로 줄이 있다. 캡틴 기수는 캡틴(나)이 명단에 없다
  const people = [
    ...(captain ? [] : [{ name: myName, goal: '오전 6시' }]),
    ...MEMBERS,
    ...(captain ? [] : [{ name: '얼리캡틴', goal: '오전 5시', captain: true }]),
  ];

  let score = 0;
  let total = 0;
  const participants = people.map((p, i) => {
    const participantId = captain ? i + 2 : i + 1;
    const seededLeft = i === LEFT_MEMBER && !reinstated.has(participantId);
    const leftOn = seededLeft
      ? `${month}-${String(LEFT_DAY).padStart(2, '0')}`
      : withdrawn.has(participantId)
        ? today
        : null;
    const override = saved?.get(participantId);
    const attendances = meetings
      // 오늘 뒤는 저장한 칸(미리 낸 휴가)만
      .filter((mt) => (mt.date <= today || override?.has(mt.id)) && !(leftOn && mt.date > leftOn))
      .map((mt, d) => {
        const status = override?.has(mt.id)
          ? override.get(mt.id)!
          : CYCLE[(d * 3 + i * 7) % CYCLE.length];
        return { meetingId: mt.id, status };
      })
      .filter((a) => a.status !== null);
    let s = 0;
    let t = 0;
    for (const a of attendances) {
      if (a.status === 'EXCUSED') continue;
      t += 1;
      if (a.status === 'PRESENT') s += 1;
      if (a.status === 'LATE') s += 0.5;
    }
    score += s;
    total += t;
    return {
      participantId,
      displayName: p.name,
      discordNickname: null,
      rosterAnswers: [p.goal],
      participantRole: 'MEMBER',
      captain: 'captain' in p,
      participantStatus: leftOn ? 'WITHDRAWN' : 'ACTIVE',
      leftAt: leftOn ? `${leftOn}T09:00:00+09:00` : null,
      attendances,
      attendanceRate: t === 0 ? null : s / t,
    };
  });

  return {
    study: {
      id: studyId,
      title: study.title.ko,
      participantCount: participants.length,
      totalMeetings: meetings.length,
      avgAttendanceRate: total === 0 ? null : score / total,
    },
    meetings,
    participants,
  };
}
