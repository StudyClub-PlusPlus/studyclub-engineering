'use client';

import { scheduleZoneTitle, zoneAbbreviation, zoneSymbol } from '@core/lib/schedule-timezone';
import { formattingZone } from '@core/lib/time-zone-rules';
import { previewStudyGroupName, previewStudyGroupNames } from '@studyclub/mock';
import type { Study, StudyMeeting } from '@studyclub/types';

/**
 * 네비게이터가 관리하는 회차 (ERD `STUDY_MEETING`).
 *
 * 회차는 스터디가 아니라 **분반(STUDY_GROUP)** 에 붙는다. 네비게이터 권한도 맡은 분반 안에서만 선다.
 * 추가·삭제는 브라우저에만 남는다 — 저장할 서버가 아직 없다.
 *
 * 저장값은 서버와 같이 UTC 예정 시각(`scheduledAt`) 하나다. 화면의 일자·시각은 분반 시간대로 바꿔 계산한 값이다.
 *
 * TODO(api): POST   /api/studies/{id}/groups/{groupId}/meetings — { scheduledAt[](UTC), title? }
 *            DELETE /api/studies/{id}/groups/{groupId}/meetings/{meetingId}
 */

/**
 * 예정 시각·제목·반복 묶음·발표자가 붙은 회차.
 * `scheduledAt`(UTC)이 저장값이고, `date`·`time` 은 분반 시간대로 계산한 값이다.
 * 기존 mock 회차는 `scheduledAt` 이 없어 시각을 스터디 일정 문구(KST)에서 뽑는다.
 * 킥오프는 `kind: 'kickoff'` — 분반마다 하나, 번호 0, 출석률에서 뺀다.
 */
export type ProtoMeeting = StudyMeeting & {
  scheduledAt?: string;
  time?: string;
  title?: string;
  seriesId?: string;
  kind?: 'kickoff';
  /** 발표자 — 분반 참가자 ID. */
  presenter1?: string;
  presenter2?: string;
};

export type NavigatorGroup = {
  id: string;
  name: string;
  /** IANA (STUDY_GROUP.TIMEZONE). 반의 기본 운영 시각·하루 한 회차 판정 기준. */
  timeZone: string;
  /** 분반 정규 시작 시각 (STUDY_GROUP.START_AT). 새 회차의 기본값은 이를 프로필 시간대로 환산한다. */
  startAt: string;
  /** 분반 스터디 요일 (0=일 … 6=토, STUDY_GROUP.DAYS_OF_WEEK). 회차가 없는 반의 「회차 추가」가 이 요일 매주 반복으로 열린다. */
  weekdays?: number[];
};

/** 이 스터디를 고칠 수 있는 역할. 둘 다 사용자 사이트 스터디 일정에서 고친다. */
export type ManageRole = 'navigator' | 'captain';

export type ManageAccess = { role: ManageRole; group: NavigatorGroup };

export const MANAGE_ROLE_LABEL: Record<ManageRole, string> = { navigator: '네비게이터', captain: '캡틴' };

/** 스터디 일정 화면의 역할. 크루는 조회하고, 빈 발표자 칸에 자기 이름만 넣고 뺄 수 있다. */
export type ScheduleRole = ManageRole | 'crew';

export const SCHEDULE_ROLE_LABEL: Record<ScheduleRole, string> = { ...MANAGE_ROLE_LABEL, crew: '크루' };

export type ScheduleAccess = { role: ScheduleRole; group: NavigatorGroup; canEdit: boolean };

/**
 * 프로토 가정 — 로그인 회원은
 * - DDIA 2판 수요일반의 네비게이터
 * - AI 논문 스터디의 담당 캡틴 (그 스터디를 생성한 캡틴)
 * - 얼리버드(클럽)의 캡틴 — 클럽에는 네비게이터가 없고 캡틴이 운영한다
 * TODO(api): GET /api/me/participations — 네비게이터 = STUDY_PARTICIPANT.PARTICIPANT_ROLE = LEADER,
 *            담당 캡틴 = ACCOUNT.SYSTEM_ROLE = ADMIN 이면서 그 스터디를 생성한 캡틴 (생성 시 명부에 들어간다)
 */
const MANAGE_OF: Record<string, ManageAccess> = {
  'ddia-2nd': {
    role: 'navigator',
    group: { id: 'ddia-2nd-wed', name: previewStudyGroupNames['ddia-2nd'].ko, timeZone: 'Asia/Seoul', startAt: '20:30' },
  },
  'ai-paper-study': {
    role: 'captain',
    group: { id: 'ai-paper-study-thu', name: previewStudyGroupNames['ai-paper-study'].ko, timeZone: 'Asia/Seoul', startAt: '20:00' },
  },
  // 클럽은 기본 반 하나 · 모임 시각이 없다 — 반 이름 · 시각은 화면에 나오지 않는다
  'early-bird': {
    role: 'captain',
    group: { id: 'early-bird-main', name: '기본 반', timeZone: 'Asia/Seoul', startAt: '00:00' },
  },
};

export function manageAccessOf(studyId: string): ManageAccess | undefined {
  // 클럽 기수(`early-bird-g3` …)는 클럽 단위로 본다 — 캡틴은 그 클럽의 모든 기수를 운영한다
  return MANAGE_OF[studyId] ?? MANAGE_OF[studyId.replace(/-g\d+$/, '')];
}

/** 일정 문구에 시간대가 없는 mock 스터디는 KST 로 본다. */
const DEFAULT_ZONE = 'Asia/Seoul';

/**
 * 스터디 일정 화면에 들어온 참가자의 역할과 분반. 참가자 누구나 들어온다.
 * 캡틴·네비게이터는 고치고, 크루는 본다.
 * TODO(api): GET /api/studies/{id}/meetings 응답의 분반 정보 · 내 역할
 */
export function scheduleAccessOf(study: Study): ScheduleAccess {
  const managed = manageAccessOf(study.id);
  if (managed) return { ...managed, canEdit: true };
  // 프로토 가정 — 예시 분반명과 KST · 일정 문구의 시각을 쓴다. 서버는 내 분반을 준다.
  const clock = (study.schedule?.ko ?? '').match(/(\d{1,2}):(\d{2})/);
  const startAt = clock ? `${clock[1].padStart(2, '0')}:${clock[2]}` : '20:00';
  return {
    role: 'crew',
    group: { id: `${study.id}-main`, name: previewStudyGroupName(study.id)?.ko ?? '참여 분반', timeZone: DEFAULT_ZONE, startAt },
    canEdit: false,
  };
}

/** 이 스터디 회차 시각의 기준 시간대 — 관리하는 분반이 있으면 그 분반 시간대. */
export function zoneOfStudy(studyId: string): string {
  return manageAccessOf(studyId)?.group.timeZone ?? DEFAULT_ZONE;
}

export const TITLE_MAX = 50;
/** 반복으로 한 번에 만들 수 있는 기간 — 시작 일자부터 1년 뒤 같은 날까지(2/29 시작이면 다음 해 2/28). 서버도 같은 상한을 본다. */
export const REPEAT_SPAN_LABEL = '1년';

/** 반복 종료일로 고를 수 있는 마지막 날. */
export function maxUntil(date: string): string {
  if (!date) return '';
  const [y, m, d] = date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y + 1, m, 0)).getUTCDate();
  return `${y + 1}-${String(m).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`;
}

/* ── 저장소 ─────────────────────────────────────────────────────────────── */

const ADDED_KEY = 'sc_added_meetings';
const DELETED_KEY = 'sc_deleted_meetings';
const EDITED_KEY = 'sc_edited_meetings';

/**
 * 원래 있던 회차에 얹는 수정값. 예전 저장분은 `date`·`time`(분반 벽시계)만 있다.
 * 비운 발표자는 `null` 로 남긴다 — 원래 회차에 깔린 발표자(프로토 예시)를 덮어야 한다.
 */
type Edit = {
  scheduledAt?: string;
  date?: string;
  time?: string;
  title?: string;
  presenter1?: string | null;
  presenter2?: string | null;
};

/** 추가한 회차. 예전 저장분은 `scheduledAt` 대신 `date`·`time` 을 갖는다. */
type Stored = Edit & { id: string; seriesId?: string };

function readJSON<T>(key: string): Record<string, T[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Record<string, T[]>) : {};
  } catch {
    return {};
  }
}

function writeJSON(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new Event('sc:meetings-change'));
  } catch {
    // 저장 실패해도 화면 동작은 막지 않는다
  }
}

export function addMeetings(
  studyId: string,
  input: { dates: string[]; time: string; timeZone: string; title?: string; scheduledAts?: string[] },
): void {
  const store = readJSON<Stored>(ADDED_KEY);
  const title = input.title?.trim() || undefined;
  const stamp = Date.now();
  // 반복으로 한꺼번에 만든 회차는 같은 묶음 ID 를 남긴다 — 지금 화면은 쓰지 않지만, 반복 단위 수정·삭제를 붙일 때 쓴다.
  const seriesId = input.dates.length > 1 ? `r${stamp}` : undefined;
  const rows: Stored[] = input.dates.map((date, i) => ({
    id: `${studyId}-a${stamp}-${i}`,
    scheduledAt: input.scheduledAts?.[i] ?? zonedInstant(date, input.time, input.timeZone).toISOString(),
    title,
    seriesId,
  }));
  store[studyId] = [...(store[studyId] ?? []), ...rows];
  writeJSON(ADDED_KEY, store);
}

/** 추가한 회차는 행을 지우고, 원래 있던 회차는 지운 목록에 올린다. */
export function deleteMeetings(studyId: string, ids: string[]): void {
  const added = readJSON<Stored>(ADDED_KEY);
  const mine = added[studyId] ?? [];
  const addedIds = new Set(mine.map((m) => m.id));
  added[studyId] = mine.filter((m) => !ids.includes(m.id));
  writeJSON(ADDED_KEY, added);

  const deleted = readJSON<string>(DELETED_KEY);
  deleted[studyId] = [...(deleted[studyId] ?? []), ...ids.filter((id) => !addedIds.has(id))];
  writeJSON(DELETED_KEY, deleted);
}

/** 회차 한 줄에서 바꾸는 값. 넘긴 것만 바꾼다. 발표자 `null` 은 비우기. */
export type MeetingPatch = {
  scheduledAt?: string;
  date?: string;
  time?: string;
  title?: string;
  presenter1?: string | null;
  presenter2?: string | null;
};

/**
 * 회차 한 줄을 고친다. **ID 는 그대로다.** 일자·시각은 분반 벽시계로 받아 UTC 로 바꿔 저장한다.
 * 추가한 회차는 행을 고치고, 원래 있던 회차(킥오프 포함)는 고친 값을 따로 얹는다.
 */
export function patchMeeting(studyId: string, id: string, patch: MeetingPatch, timeZone: string): void {
  const next: Edit = {};
  if (patch.scheduledAt) next.scheduledAt = patch.scheduledAt;
  else if (patch.date && patch.time) next.scheduledAt = zonedInstant(patch.date, patch.time, timeZone).toISOString();
  if (patch.title !== undefined) next.title = patch.title.trim() || undefined;
  if (patch.presenter1 !== undefined) next.presenter1 = patch.presenter1;
  if (patch.presenter2 !== undefined) next.presenter2 = patch.presenter2;
  // 저장값을 UTC 로 바꿨으면 예전 벽시계 값은 버린다 — 둘이 남으면 어느 쪽이 맞는지 모른다.
  const merge = <T extends Edit>(row: T): T => {
    const out = { ...row, ...next };
    if (next.scheduledAt) {
      delete out.date;
      delete out.time;
    }
    return out;
  };

  const added = readJSON<Stored>(ADDED_KEY);
  const mine = added[studyId] ?? [];
  if (mine.some((m) => m.id === id)) {
    added[studyId] = mine.map((m) => (m.id === id ? merge(m) : m));
    writeJSON(ADDED_KEY, added);
    return;
  }
  const edited = readEdits();
  const prev = edited[studyId]?.[id] ?? {};
  edited[studyId] = { ...(edited[studyId] ?? {}), [id]: merge(prev) };
  writeJSON(EDITED_KEY, edited);
}

function readEdits(): Record<string, Record<string, Edit>> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(EDITED_KEY);
    return raw ? (JSON.parse(raw) as Record<string, Record<string, Edit>>) : {};
  } catch {
    return {};
  }
}

/** 비운 발표자(`null`)는 화면에 「없음」으로 넘긴다. */
function withoutCleared<T extends { presenter1?: string | null; presenter2?: string | null }>(row: T) {
  return { ...row, presenter1: row.presenter1 ?? undefined, presenter2: row.presenter2 ?? undefined };
}

/** 저장값(UTC)에 분반 시간대로 계산한 일자·시각을 붙인다. 예전 저장분은 벽시계 값을 UTC 로 올린다. */
function withWall<T extends { scheduledAt?: string; date?: string; time?: string }>(row: T, timeZone: string): T {
  const scheduledAt =
    row.scheduledAt ?? (row.date && row.time ? zonedInstant(row.date, row.time, timeZone).toISOString() : undefined);
  if (!scheduledAt) return row;
  return { ...row, scheduledAt, ...wallParts(new Date(scheduledAt), timeZone) };
}

/* ── 킥오프 ─────────────────────────────────────────────────────────────── */

export function isKickoff(m: StudyMeeting): boolean {
  return (m as ProtoMeeting).kind === 'kickoff';
}

/** 「킥오프」 또는 「3회차」. */
export function meetingLabel(m: StudyMeeting): string {
  return isKickoff(m) ? '킥오프' : `${m.no}회차`;
}

/**
 * 분반마다 하나 있는 킥오프(0회차). 규칙·일정·발표자를 정하는 첫 모임이다. 캡틴이 백오피스 일정 탭에서 정한다.
 * mock 에는 킥오프가 없어 처음부터 회차가 있던 반은 첫 회차 한 주 전에 하나 둔다. 캡틴이 이미 정해 둔 것으로 본다.
 * 「회차 추가」는 킥오프를 만들지 않는다. 지우지 않고, 네비게이터는 고치지 않는다.
 */
function kickoffOf(base: StudyMeeting[], studyId: string): ProtoMeeting | undefined {
  const first = [...base].sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!first) return undefined;
  return { id: `${studyId}-kickoff`, no: 0, date: addDaysYmd(first.date, -7), kind: 'kickoff', title: '킥오프' };
}

const kickoffId = (studyId: string) => `${studyId}-kickoff`;

/**
 * 캡틴이 반의 킥오프를 정하거나 옮긴다. 일자·시각은 반 벽시계로 받는다. 지난 날도 받는다: 운영 중인 반의 킥오프를 나중에 적는다.
 * TODO(api): PUT /api/admin/studies/{studyId}/groups/{groupId}/kickoff, body: { scheduledAt } (UTC). 없으면 만들고 있으면 옮긴다.
 */
export function setKickoff(studyId: string, date: string, time: string, timeZone: string): void {
  patchMeeting(studyId, kickoffId(studyId), { date, time }, timeZone);
}

const wallKey = (m: StudyMeeting) => `${m.date} ${(m as ProtoMeeting).time ?? ''}`;

/**
 * 프로토 예시 발표자 — 앞의 세 회차. 발표자가 하나도 없으면 출석부의 마이크 · 발표 횟수 · 일정 탭 발표자 열을 볼 수 없다.
 * 명부 5번째 · 9번째(프로토에서 참여 중단한 사람)는 넣지 않는다. 일정 탭에서 바꾸거나 비우면 그 값이 덮는다.
 * 사용자 사이트(`meetingsOf`)와 백오피스 첫 반(`seedClasses`)이 같은 회차를 보도록 둘 다 이 함수로 깐다.
 * TODO(api): 회차 응답의 presenter1 · presenter2
 */
export function withDemoPresenters(meetings: StudyMeeting[], crew: { id: string }[]): ProtoMeeting[] {
  const pairs = [
    [crew[1], crew[2]],
    [crew[3], undefined],
    [crew[0], crew[1]],
  ];
  return meetings.map((m, i) => (pairs[i] ? { ...m, presenter1: pairs[i][0]?.id, presenter2: pairs[i][1]?.id } : m));
}

/**
 * 킥오프를 맨 앞에 두고, 기존 회차에서 지운 것을 빼고, 고친 값을 얹고, 추가한 것을 붙인다.
 * 정규 회차는 일정순으로 1부터, 킥오프는 0. 회차 번호는 저장값이 아니라 순서다.
 *
 * `studyId` 는 저장 키다. 백오피스는 반마다 키를 따로 둔다 — 반의 시간대를 `zone` 으로 넘긴다.
 */
export function withAdded(base: StudyMeeting[], studyId: string, zone = zoneOfStudy(studyId)): ProtoMeeting[] {
  const added = (readJSON<Stored>(ADDED_KEY)[studyId] ?? []).map(
    (m) => withoutCleared({ ...withWall(m, zone), no: 0 }) as ProtoMeeting,
  );
  const deleted = new Set(readJSON<string>(DELETED_KEY)[studyId] ?? []);
  const edits = readEdits()[studyId] ?? {};
  // 처음부터 회차가 있던 반은 그 첫 회차로 킥오프를 둔다. 회차 없이 만든 반은 캡틴이 「킥오프 정하기」로 정했을 때만 있다
  const kickoff =
    kickoffOf(base, studyId) ??
    (edits[kickoffId(studyId)]
      ? ({ id: kickoffId(studyId), no: 0, date: '', kind: 'kickoff', title: '킥오프' } as ProtoMeeting)
      : undefined);
  const kept: ProtoMeeting[] = [...(kickoff ? [kickoff] : []), ...base]
    .filter((m) => !deleted.has(m.id))
    .map((m) => (edits[m.id] ? (withoutCleared({ ...m, ...withWall(edits[m.id], zone) }) as ProtoMeeting) : m));
  const all = [...kept, ...added];
  const regular = all
    .filter((m) => !isKickoff(m))
    .sort((a, b) => wallKey(a).localeCompare(wallKey(b)))
    .map((m, i) => ({ ...m, no: i + 1 }));
  return [...all.filter(isKickoff).map((m) => ({ ...m, no: 0 })), ...regular];
}

/**
 * 출석부가 일정에서 읽는 것 — 회차별 발표자 · 출석률에서 뺄 킥오프 · 열 머리.
 * 사용자 사이트 출석부와 백오피스 출석 탭이 같은 규칙을 쓴다.
 */
export function bookFromSchedule(meetings: ProtoMeeting[]) {
  const byId = new Map(meetings.map((m) => [m.id, m]));
  return {
    /** 그 회차 발표자1·2 (참가자 ID). 발표 표시·횟수는 이것으로만 계산한다. */
    presentersOf: (id: string) =>
      [byId.get(id)?.presenter1, byId.get(id)?.presenter2].filter((p): p is string => Boolean(p)),
    /** 출석은 찍지만 출석률에 넣지 않는 회차. */
    notCounted: new Set(meetings.filter(isKickoff).map((m) => m.id)),
    headOf: (m: StudyMeeting) => (isKickoff(m) ? '킥오프' : `${m.no}회`),
  };
}

/* ── 날짜·시각 ───────────────────────────────────────────────────────────── */

/** 그 시간대에서 본 순간의 벽시계 부품. */
// 포매터 생성이 비싸다 — 1년 매일 반복이면 미리보기 한 번에 수천 번 부른다. 시간대마다 하나만 만든다
const zonedFormatters = new Map<string, Intl.DateTimeFormat>();

function zonedFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = zonedFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    zonedFormatters.set(timeZone, formatter);
  }
  return formatter;
}

function zonedParts(instant: Date, iana: string) {
  const parts = Object.fromEntries(
    zonedFormatter(formattingZone(iana, instant))
      .formatToParts(instant)
      .map((p) => [p.type, p.value]),
  );
  return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour, minute: parts.minute };
}

/** 그 순간 시간대의 UTC 오프셋(ms). 서머타임이 있으면 날짜마다 다르다. */
function offsetMs(instant: Date, iana: string): number {
  const p = zonedParts(instant, iana);
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return asUtc - Math.floor(instant.getTime() / 60_000) * 60_000;
}

/** 분반 시간대의 벽시계(일자 `yyyy-MM-dd` · 시각 `HH:mm`) → 순간(UTC). 서버에 보낼 값이다. */
export function zonedInstant(date: string, time: string, iana: string): Date {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  // 오프셋을 한 번 더 잰다 — 서머타임 경계를 넘는 날도 맞추기 위해.
  const first = guess - offsetMs(new Date(guess), iana);
  return new Date(guess - offsetMs(new Date(first), iana));
}

/** 순간(UTC) → 그 시간대의 일자·시각. 화면에 보이는 값이다. */
export function wallParts(instant: Date, iana: string): { date: string; time: string } {
  const p = zonedParts(instant, iana);
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** 서머타임 시작 때 사라지는 시각을 다른 시각으로 조용히 바꿔 저장하지 않는다. */
export type WallTimeChoice = { scheduledAt: string; label: string };

/** 같은 날짜·시각에 해당하는 모든 순간을 전환 전후의 시차로 찾는다. */
export function wallTimeChoices(date: string, time: string, zone: string): WallTimeChoice[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return [];
  const guess = Date.parse(`${date}T${time}:00Z`);
  if (!Number.isFinite(guess)) return [];
  const offsets = new Set([-2, -1, 0, 1, 2].map((day) => offsetMs(new Date(guess + day * 86_400_000), zone)));
  const instants = [...offsets]
    .map((offset) => new Date(guess - offset))
    .filter((at) => {
      const wall = wallParts(at, zone);
      return wall.date === date && wall.time === time;
    })
    .sort((a, b) => a.getTime() - b.getTime());
  return instants.map((at, index) => ({
    scheduledAt: at.toISOString(),
    label: `${time} · ${instants.length > 1 ? `시계 전환 ${index === 0 ? '전' : '후'} ` : ''}(${zoneLabel(zone, at)})`,
  }));
}

/** 같은 날짜·시각으로 돌아오면 원래 순간을 유지한다. 새 중복 시각은 사용자가 골라야 한다. */
export function resolveWallInput(
  date: string,
  time: string,
  zone: string,
  preferred: (string | undefined)[] = [],
): { errors: DraftErrors; instant?: Date; choices: WallTimeChoice[] } {
  const choices = wallTimeChoices(date, time, zone);
  if (!date || !time)
    return {
      choices,
      errors: {
        ...(!date && { date: '일자를 정해 주세요.' }),
        ...(!time && { time: '시작 시각을 정해 주세요.' }),
      },
    };
  if (choices.length === 0)
    return {
      choices,
      errors: { time: '올바른 날짜와 시각을 입력해 주세요. 시계 전환으로 사라지는 시각은 선택할 수 없어요.' },
    };
  for (const value of preferred) {
    if (!value) continue;
    const at = new Date(value);
    if (!Number.isFinite(at.getTime())) continue;
    const wall = wallParts(at, zone);
    if (wall.date === date && wall.time === time) return { choices, errors: {}, instant: at };
  }
  if (choices.length > 1)
    return { choices, errors: { time: '같은 시각이 두 번 있어요. 시계 전환 전후 중 하나를 선택해 주세요.' } };
  return { choices, errors: {}, instant: new Date(choices[0].scheduledAt) };
}

export function wallInputErrors(date: string, time: string, zone: string): DraftErrors {
  return resolveWallInput(date, time, zone).errors;
}

const DOW = ['일', '월', '화', '수', '목', '금', '토'];

/** `9/30(수) 20:30` — 고른 시간대의 벽시계로. */
export function wallLabel(instant: Date, iana: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: formattingZone(iana, instant),
      month: 'numeric',
      day: 'numeric',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(instant)
      .map((p) => [p.type, p.value]),
  );
  const dow = DOW[['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday)];
  return `${parts.month}/${parts.day}(${dow}) ${parts.hour}:${parts.minute}`;
}

/** `2026-09-30 20:30` — 고른 시간대의 벽시계로. 회차 목록·미리보기의 일정 형식. */
export function scheduleLabel(instant: Date, iana: string): string {
  const { date, time } = wallParts(instant, iana);
  return `${date} ${time}`;
}

/** 운영 콘솔의 출석부 표시 전환. 날짜 없는 버튼에는 PT를 쓴다. */
export const DISPLAY_ZONES = [
  { iana: 'Asia/Seoul', label: '서울(KST)' },
  { iana: 'America/Los_Angeles', label: 'LA(PT)' },
] as const;

/** 날짜가 주어지면 해당 회차의 약칭, 없으면 계절에 무관한 지역 약칭. */
export function zoneLabel(iana: string, at?: Date): string {
  return at ? zoneAbbreviation(iana, at) : zoneSymbol(iana);
}

export function zoneTitle(iana: string, at?: Date): string {
  return scheduleZoneTitle(iana, 'ko', at);
}

/** `9/30(수)` */
export function dayLabel(ymd: string): string {
  const [, m, d] = ymd.split('-').map(Number);
  return `${m}/${d}(${DOW[dowOf(ymd)]})`;
}

/** `2026-09-23 (수)` — 일정 표 일자 칸. 날짜만 보면 무슨 요일인지 셈해야 한다 */
export function dateWithDow(ymd: string): string {
  return ymd ? `${ymd} (${DOW[dowOf(ymd)]})` : '';
}

export function dowOf(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export const DOW_LABEL = DOW;

export function addDaysYmd(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/* ── 초안 → 계획 ─────────────────────────────────────────────────────────── */

/** 캘린더 반복과 같다. 매주는 고른 요일(여럿 가능)마다 돈다. */
export type Repeat = 'none' | 'daily' | 'weekly';

export type MeetingDraft = {
  date: string;
  time: string;
  title: string;
  repeat: Repeat;
  until: string;
  /** 매주 반복의 요일. 0 = 일 … 6 = 토. */
  weekdays: number[];
  /** 중복되는 현지 시각에서 사용자가 선택한 날짜별 UTC 순간. */
  occurrences?: Record<string, string>;
};

export type DraftErrors = Partial<Record<keyof MeetingDraft | 'form', string>>;

export type Skip = { date: string; reason: string };

export type MeetingPlan = {
  scheduledAts: string[];
  /** 실제로 만들어질 날짜들. */
  dates: string[];
  /** 반복 중 건너뛴 날짜와 이유. */
  skipped: Skip[];
};

/** 반복 규칙대로 펼친 날짜들. 종료일은 검사를 통과한 뒤라 1년 안이다. */
function expand(draft: MeetingDraft): string[] {
  if (draft.repeat === 'none' || !draft.until) return [draft.date];
  const out: string[] = [];
  for (let d = draft.date; d <= draft.until; d = addDaysYmd(d, 1)) {
    if (draft.repeat === 'daily' || draft.weekdays.includes(dowOf(d))) out.push(d);
  }
  return out;
}

/**
 * 초안을 검사하고 만들 날짜를 정한다.
 *
 * 한 번만 만들 때는 겹치는 날이 곧 오류다. 반복일 때는 겹치는 날만 건너뛰고 나머지를 만든다 —
 * 캘린더에서 반복 일정을 넣을 때 휴일 하나 때문에 전체가 막히지 않는 것과 같다.
 */
export function planDraft(
  draft: MeetingDraft,
  existing: StudyMeeting[],
  timeZone: string,
  now = new Date(),
  calendarZone = timeZone,
): { errors: DraftErrors; plan?: MeetingPlan; ambiguousTimes?: { date: string; choices: WallTimeChoice[] }[] } {
  const errors: DraftErrors = {};
  if (!draft.date) errors.date = '일자를 정해 주세요.';
  if (!draft.time) errors.time = '시작 시각을 정해 주세요.';
  if (draft.title.trim().length > TITLE_MAX) errors.title = `제목은 ${TITLE_MAX}자까지 쓸 수 있습니다.`;
  if (draft.repeat === 'weekly' && draft.weekdays.length === 0)
    errors.weekdays = '반복할 요일을 하나 이상 골라 주세요.';
  if (draft.repeat !== 'none') {
    if (!draft.until) errors.until = '반복 종료일을 정해 주세요.';
    else if (draft.date && draft.until < draft.date) errors.until = '종료일은 시작 일자보다 뒤여야 합니다.';
    else if (draft.date && draft.until > maxUntil(draft.date))
      errors.until = `반복은 시작 일자부터 ${REPEAT_SPAN_LABEL} 안에서만 만들 수 있습니다 (${dateWithDow(maxUntil(draft.date))}까지).`;
  }
  if (errors.date || errors.time || errors.until || errors.weekdays) return { errors };

  const dates = expand(draft);
  if (dates.length === 0)
    return { errors: { form: '고른 기간에 반복할 요일이 없습니다. 요일이나 종료일을 바꿔 주세요.' } };
  const resolved = dates.map((date) => ({
    date,
    ...resolveWallInput(date, draft.time, timeZone, [draft.occurrences?.[date]]),
  }));
  const ambiguousTimes = resolved.filter((r) => r.choices.length > 1).map(({ date, choices }) => ({ date, choices }));
  const invalid = resolved.find((r) => !r.instant);
  if (invalid) return { errors: { ...errors, time: `${invalid.date}: ${invalid.errors.time}` }, ambiguousTimes };
  const instants = new Map(resolved.map((r) => [r.date, r.instant!]));
  const calendarDate = (date: string) => wallParts(instants.get(date)!, calendarZone).date;
  const past = (date: string) => instants.get(date)!.getTime() <= now.getTime();
  const byDate = new Map(existing.map((m) => [m.date, m]));
  const kickoff = existing.find(isKickoff);
  if (kickoff && calendarDate(dates[0]) <= kickoff.date) {
    errors.date = `킥오프(${dayLabel(kickoff.date)}${calendarZone === timeZone ? '' : ` ${zoneTitle(calendarZone)} 기준`}) 뒤로만 회차를 만들 수 있습니다.`;
    return { errors, ambiguousTimes };
  }
  if (past(dates[0])) {
    errors.time = '첫 회차가 지난 시각입니다. 시작 일자나 시각을 바꿔 주세요.';
    return { errors, ambiguousTimes };
  }

  const skipped: Skip[] = [];
  const keep: string[] = [];
  const plannedDays = new Set<string>();
  for (const date of dates) {
    const day = calendarDate(date);
    const same = byDate.get(day);
    if (same && draft.repeat === 'none') {
      errors.date = `이 날에는 이미 ${same.no}회차가 있습니다.`;
      return { errors, ambiguousTimes };
    }
    if (same) skipped.push({ date, reason: `이미 ${same.no}회차` });
    else if (plannedDays.has(day)) skipped.push({ date, reason: '반 기준으로 이번 반복의 다른 회차와 같은 날' });
    else {
      keep.push(date);
      plannedDays.add(day);
    }
  }
  if (keep.length === 0)
    return { errors: { ...errors, form: '고른 기간의 모든 날에 이미 회차가 있습니다.' }, ambiguousTimes };

  // 서버는 생성할 회차의 반 현지 날짜가 첫 날부터 1년 안인지 검사한다. 입력 지역의 1년과 별개다.
  const calendarDates = keep.map(calendarDate).sort();
  const lastAllowed = maxUntil(calendarDates[0]);
  if (calendarDates[calendarDates.length - 1] > lastAllowed) {
    const inputUntil = keep.filter((date) => calendarDate(date) <= lastAllowed).at(-1)!;
    errors.until = `${zoneTitle(calendarZone)} 기준으로 ${REPEAT_SPAN_LABEL} 범위를 넘어요. 입력 종료일을 ${inputUntil}까지로 줄여 주세요.`;
    return { errors, ambiguousTimes };
  }
  if (Object.keys(errors).length) return { errors, ambiguousTimes };
  return {
    errors,
    ambiguousTimes,
    plan: { dates: keep, skipped, scheduledAts: keep.map((date) => instants.get(date)!.toISOString()) },
  };
}

/** 회차 하나를 고칠 때의 검사. 자기 자신과는 겹침을 따지지 않는다. */
export function validateEdit(
  edit: { date: string; time: string; title: string; scheduledAt?: string },
  selfId: string,
  existing: StudyMeeting[],
  timeZone: string,
  now = new Date(),
): DraftErrors {
  const others = existing.filter((m) => m.id !== selfId);
  const self = existing.find((m) => m.id === selfId) as ProtoMeeting | undefined;
  const scheduledAt = edit.scheduledAt ?? self?.scheduledAt;
  const errors = planDraft(
    { ...edit, repeat: 'none', until: '', weekdays: [], occurrences: scheduledAt ? { [edit.date]: scheduledAt } : {} },
    others,
    timeZone,
    now,
  ).errors;
  const firstRegular = others.filter((m) => !isKickoff(m))[0];
  if (self && isKickoff(self) && !errors.date && firstRegular && edit.date >= firstRegular.date) {
    errors.date = `킥오프는 1회차(${dayLabel(firstRegular.date)})보다 앞이어야 합니다.`;
  }
  return errors;
}

/** 새 회차들이 몇 회차부터 몇 회차가 되는지, 뒤 회차 몇 개가 밀리는지, 기간이 늘어나는지. */
export function previewOf(plan: Pick<MeetingPlan, 'dates'>, all_: StudyMeeting[]) {
  // 킥오프는 번호(0)를 따로 갖는다 — 정규 회차 번호만 센다.
  const existing = all_.filter((m) => !isKickoff(m));
  const all = [...existing.map((m) => m.date), ...plan.dates].sort();
  const nos = plan.dates.map((d) => all.indexOf(d) + 1);
  const first = plan.dates[0];
  const lastNew = plan.dates[plan.dates.length - 1];
  const lastOld = existing[existing.length - 1]?.date;
  return {
    from: Math.min(...nos),
    to: Math.max(...nos),
    shifted: existing.filter((m) => m.date > first).length,
    extendsTo: lastOld && lastNew > lastOld ? lastNew : undefined,
  };
}

/** 기본 날짜 — 마지막 회차 다음 주 같은 요일. 그게 지났으면 오늘 이후 첫 같은 요일. */
export function defaultDate(existing: StudyMeeting[], today: string): string {
  const last = existing[existing.length - 1]?.date;
  if (!last) return addDaysYmd(today, 7);
  let next = addDaysYmd(last, 7);
  while (next <= today) next = addDaysYmd(next, 7);
  return next;
}

/** 반의 다음 운영 일정을 같은 순간의 내 날짜·시각으로 환산해 추가 창을 채운다. */
export function initialMeetingDraft(
  group: NavigatorGroup,
  existing: StudyMeeting[],
  inputZone: string,
  now = new Date(),
): MeetingDraft {
  const today = wallParts(now, group.timeZone).date;
  const weekly = !existing.some((m) => !isKickoff(m)) && Boolean(group.weekdays?.length);
  let date = defaultDate(existing, today);
  if (weekly) {
    date = addDaysYmd(today, 1);
    while (!group.weekdays!.includes(dowOf(date))) date = addDaysYmd(date, 1);
  }
  const wall = wallParts(zonedInstant(date, group.startAt, group.timeZone), inputZone);
  const weekdays = weekly
    ? [
        ...new Set(
          group.weekdays!.map((day) => {
            const groupDate = addDaysYmd(date, (day - dowOf(date) + 7) % 7);
            return dowOf(wallParts(zonedInstant(groupDate, group.startAt, group.timeZone), inputZone).date);
          }),
        ),
      ].sort()
    : [];
  return {
    ...wall,
    title: '',
    repeat: weekly ? 'weekly' : 'none',
    until: weekly ? defaultUntil(wall.date, 'weekly') : '',
    weekdays,
  };
}

/** 반복을 켰을 때의 기본 종료일 — 매주는 5회(4주 뒤), 매일은 2주. */
export function defaultUntil(date: string, repeat: Repeat): string {
  if (!date || repeat === 'none') return '';
  return addDaysYmd(date, repeat === 'weekly' ? 28 : 13);
}
