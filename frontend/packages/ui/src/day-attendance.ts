import { attendanceRate, LATE_WEIGHT } from '@studyclub/utils';

/** 출석 값 — 스터디와 같은 네 가지. 순서가 칸을 누를 때 도는 순서다. */
export type DayAttendanceStatus = 'present' | 'late' | 'absent' | 'excused';

export const DAY_ATTENDANCE_STATUSES: DayAttendanceStatus[] = ['present', 'late', 'absent', 'excused'];

/** 멤버 ID → 날짜(YYYY-MM-DD) → 값. 키가 없으면 기록 없음. */
export type DayAttendanceBook = Record<string, Record<string, DayAttendanceStatus>>;

/** 「YYYY-MM」 달의 1일~말일 「YYYY-MM-DD」. */
export function monthDays(month: string): string[] {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: last }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

/** 그 시각의 한국 날짜 「YYYY-MM-DD」 — 클럽 기수의 날짜는 KST 다. */
export function seoulDay(at: Date | string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date(at));
}

/** 출석 일수 — 지각은 0.5일. */
export function attendedDays(row: Record<string, DayAttendanceStatus> | undefined): number {
  let n = 0;
  for (const s of Object.values(row ?? {})) {
    if (s === 'present') n += 1;
    if (s === 'late') n += LATE_WEIGHT;
  }
  return n;
}

/** 저장 전 미리보기 출석률(정수 %) — 스터디 산식 그대로(utils `attendanceRate`). 기록이 없으면 undefined. */
export function dayRate(row: Record<string, DayAttendanceStatus> | undefined): number | undefined {
  return attendanceRate(row);
}

/** 두 판에서 값이 다른 칸 수. */
export function changedCells(a: DayAttendanceBook, b: DayAttendanceBook): number {
  let n = 0;
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)]))
    for (const d of new Set([...Object.keys(a[id] ?? {}), ...Object.keys(b[id] ?? {})]))
      if (a[id]?.[d] !== b[id]?.[d]) n += 1;
  return n;
}

/**
 * 출석 → 지각 → 결석 → 휴가 → 기록 없음 → 출석.
 * 오늘 뒤 날(`future`)은 미리 내는 휴가만 — 휴가 ↔ 기록 없음 (specs/club-cohort 「출석」, 2026-12-06).
 */
export function nextDayStatus(
  cur: DayAttendanceStatus | undefined,
  future = false,
): DayAttendanceStatus | undefined {
  if (future) return cur === 'excused' ? undefined : 'excused';
  if (!cur) return DAY_ATTENDANCE_STATUSES[0];
  const i = DAY_ATTENDANCE_STATUSES.indexOf(cur);
  return DAY_ATTENDANCE_STATUSES[i + 1];
}

/** 한 칸 바꾸기 — 값이 없으면 기록을 지운다. */
export function setDayCell(
  book: DayAttendanceBook,
  id: string,
  day: string,
  v: DayAttendanceStatus | undefined,
): DayAttendanceBook {
  const row = { ...(book[id] ?? {}) };
  if (v) row[day] = v;
  else delete row[day];
  return { ...book, [id]: row };
}

/* ── 출석 명부 응답 ↔ 날짜 판 ───────────────────────────────────────────
 * 백오피스(`/api/admin/…/attendances`)와 사용자 사이트(`/api/me/…/attendances`)가 같은 모양이라 여기 한 벌만 둔다.
 * 클럽 기수는 날마다 회차가 하나라 회차의 날(`date`, 없으면 `scheduledAt` 의 KST 날짜)이 곧 열이다 (specs/club-cohort 「출석」). */

type ApiStatus = 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED';

export type DayRosterResponse = {
  meetings: { id: number; scheduledAt: string; date?: string | null }[];
  participants: {
    participantId: number;
    displayName: string;
    /** 「출석부 표시」 질문(2개까지)의 답 — 폼 질문 순서대로, 답이 없으면 그 자리는 null. */
    rosterAnswers?: Array<string | null>;
    leftAt: string | null;
    attendanceRate: number | null;
    attendances: { meetingId: number; status: ApiStatus | null }[];
  }[];
};

export type DayUpdate = { meetingId: number; participantId: number; status: ApiStatus | null };

const FROM_API: Record<ApiStatus, DayAttendanceStatus> = {
  PRESENT: 'present',
  LATE: 'late',
  ABSENT: 'absent',
  EXCUSED: 'excused',
};
const TO_API: Record<DayAttendanceStatus, ApiStatus> = {
  present: 'PRESENT',
  late: 'LATE',
  absent: 'ABSENT',
  excused: 'EXCUSED',
};

/**
 * 응답 → 판. `today` 뒤 날의 결석은 비운다 — 서버는 회차를 만들 때 오지 않은 회차에도 결석을 미리 둔다.
 * `days` 는 날 → 회차 ID(저장할 때 되짚는다).
 */
export function toDayBoard(res: DayRosterResponse, today: string) {
  const dayOf = new Map(res.meetings.map((m) => [m.id, m.date ?? seoulDay(m.scheduledAt)]));
  const days = new Map(res.meetings.map((m) => [dayOf.get(m.id)!, m.id]));
  const book: DayAttendanceBook = {};
  const members = res.participants.map((p) => {
    const id = String(p.participantId);
    book[id] = {};
    for (const a of p.attendances) {
      const day = dayOf.get(a.meetingId);
      if (!day || a.status === null || (a.status === 'ABSENT' && day > today)) continue;
      book[id][day] = FROM_API[a.status];
    }
    return {
      id,
      name: p.displayName,
      extras: p.rosterAnswers ?? [],
      ...(p.leftAt && { leftOn: seoulDay(p.leftAt) }),
      serverRate: p.attendanceRate,
    };
  });
  return { members, book, days };
}

/**
 * 신청 답 열 머리 — 답이 하나라도 있으면 답 자리 수만큼. 이름은 신청 폼에서 「출석부 표시」를 고른 질문의 제목(폼 순서),
 * 폼을 아직 못 읽었으면 「신청 답」.
 */
export function rosterLabels(
  members: { extras?: Array<string | null> }[],
  questions?: { label: string; showInRoster?: boolean | null }[],
): string[] {
  if (!members.some((m) => m.extras?.some(Boolean))) return [];
  const count = Math.max(...members.map((m) => m.extras?.length ?? 0));
  const picked = (questions ?? []).filter((q) => q.showInRoster);
  return Array.from({ length: count }, (_, i) => picked[i]?.label ?? '신청 답');
}

/** 저장할 칸 — 값이 바뀐 칸만. status = null 은 기록 지우기(행 삭제). */
export function toDayUpdates(
  saved: DayAttendanceBook,
  next: DayAttendanceBook,
  days: Map<string, number>,
): DayUpdate[] {
  const updates: DayUpdate[] = [];
  for (const id of new Set([...Object.keys(saved), ...Object.keys(next)]))
    for (const day of new Set([...Object.keys(saved[id] ?? {}), ...Object.keys(next[id] ?? {})])) {
      const after = next[id]?.[day];
      const meetingId = days.get(day);
      if (saved[id]?.[day] === after || meetingId === undefined) continue;
      updates.push({ meetingId, participantId: Number(id), status: after ? TO_API[after] : null });
    }
  return updates;
}
