import { meetingWindow, meetingsOf } from '@core/lib/attendance';
import type { Locale } from '@core/lib/content';
import { t } from '@core/lib/i18n';
import { isKickoff, meetingLabel, wallParts, type ProtoMeeting } from '@core/lib/meetings';
import { zoneAbbreviation } from '@core/lib/schedule-timezone';
import { site, studies } from '@studyclub/mock';
import { type Study, type StudyMeeting } from '@studyclub/types';

/** IANA 시간대. */
export type WallTz = string;
export type MeetRegion = 'kr' | 'us' | 'both';

/**
 * 크루가 보는 참여 상태. 스터디 진행이 아니라 **나와의 관계**다.
 * - upcoming : 승인은 됐지만 아직 시작 전
 * - active   : 지금 들어가는 중
 * - ended    : 나와의 관계가 끝남 (완주 · 참여 중단)
 */
export type LifeStatus = 'upcoming' | 'active' | 'ended';

/**
 * 관계가 끝난 이유.
 *
 * 완주와 자진 하차 둘뿐이다. **「내보내짐」은 없다** — 운영자가 크루를 빼는 수단 자체가 없다.
 * 화면에서는 완주만 따로 기리고, 나머지는 「참여 종료」 하나로 보인다.
 */
export type EndKind = 'completed' | 'withdrawn';

export const LIFE_LABEL: Record<LifeStatus, string> = {
  upcoming: '시작전',
  active: '참여중',
  ended: '종료',
};

/** 프로토용 명부. 서버가 생기면 STUDY_PARTICIPANT.STATUS 로 교체한다. */
const END_KIND: Record<string, EndKind> = {
  'system-design-interview-ongoing': 'withdrawn',
};

export function endKindOf(study: Study): EndKind | undefined {
  const fixed = END_KIND[study.id];
  if (fixed) return fixed;
  if (study.status === 'closed') return 'completed';
  return undefined;
}

export function lifeStatus(study: Study): LifeStatus {
  if (endKindOf(study)) return 'ended';
  if (study.id === 'ai-paper-study') return 'active';
  if (study.status === 'closed') return 'ended';
  // 서버의 relation 과 같다: 시작일이 없으면 참여중
  if (study.status === 'recruiting') return study.startAt ? 'upcoming' : 'active';
  return 'active';
}

/** 참여 중단 배지. 완주는 이 배지를 쓰지 않는다. */
export const LEFT_BADGE = { label: '중단', tone: 'ended' as const };

/**
 * 클럽 이어서 참여 — 같은 클럽의 진행 중인 기수에 참여 중(참여 중단 아님)이면 다음 기수로 넘어간다 (POL-0012).
 * 그러면 다음 기수에 따로 신청하지 않는다 — 신청 버튼은 「신청 완료」로 막는다. 넘어가는 기수를 돌려준다.
 * 캡틴이 이어서 참여에서 뺀 사람은 신청할 수 있다 — 프로토는 뺀 명단이 없어 다루지 않는다.
 * TODO(api): GET /api/studies/{studyId}/applications/me — 이어서 참여한 사람은 이미 그 기수 참여자다 (club-cohort 「다음 달 기수 만들기」)
 */
export function carriedFrom(study: Study, appliedIds: string[]): Study | undefined {
  if (study.program?.kind !== 'club' || study.status !== 'recruiting') return undefined;
  return studies.find(
    (s) =>
      s.id !== study.id &&
      s.program?.id === study.program?.id &&
      s.status === 'ongoing' &&
      appliedIds.includes(s.id) &&
      endKindOf(s) !== 'withdrawn',
  );
}

export function isCompleted(study: Study): boolean {
  return endKindOf(study) === 'completed';
}

const FORMAT_LABEL: Record<Study['format'], { ko: string; en: string }> = {
  online: { ko: '온라인', en: 'Online' },
  offline: { ko: '오프라인', en: 'Offline' },
  hybrid: { ko: '온·오프라인', en: 'Hybrid' },
};

const MEET_LABEL: Record<MeetRegion, { ko: string; en: string }> = {
  kr: { ko: '한국', en: 'Korea' },
  us: { ko: '미국', en: 'US' },
  both: { ko: '한국 미국 동시', en: 'Both' },
};

/** 스터디가 모이는 권역. mock 에 필드가 없어 프로토에서 고정한다. */
export function meetRegionOf(study: Study): MeetRegion {
  if (study.id === 'ai-paper-study') return 'kr';
  if (study.id === 'leetcode150-2026') return 'us';
  return 'both';
}

/** 짧은 태그. 주제 문장을 태그에 넣지 않는다 — 한눈에 분류만 한다. */
export function tagsOf(study: Study, locale: Locale, categoryLabel: string): string[] {
  const tags = [categoryLabel, t(FORMAT_LABEL[study.format], locale), t(MEET_LABEL[meetRegionOf(study)], locale)];
  if (study.program?.kind === 'club') tags.push(locale === 'en' ? 'Club' : '클럽');
  return tags;
}

/** 첫 회차 ~ 마지막 회차(킥오프 제외). 예정일(SCHEDULED_AT)을 고른 타임존 날짜로 붙인다. */
export function durationOf(study: Study, locale: Locale, tz: WallTz = 'Asia/Seoul'): string {
  const meetings = meetingsOf(study).filter((m) => !isKickoff(m));
  if (meetings.length === 0) return locale === 'en' ? 'Dates TBD' : '기간 미정';
  const first = meetings[0];
  const last = meetings[meetings.length - 1];
  const start = wallParts(meetingWindow(study, first).start, tz).date;
  const end = wallParts(meetingWindow(study, last).start, tz).date;
  return `${start} ~ ${end}`;
}

function parseYmd(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function toYmd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(ymd: string, n: number): string {
  const d = parseYmd(ymd);
  d.setUTCDate(d.getUTCDate() + n);
  return toYmd(d);
}

/** 그 날이 속한 주의 월요일. 주는 월~일이다. */
export function mondayOf(ymd: string): string {
  const d = parseYmd(ymd);
  const dow = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - (dow === 0 ? 6 : dow - 1));
  return toYmd(d);
}

export function ymdInTz(at: Date, tz: WallTz): string {
  return wallParts(at, tz).date;
}

export type WeekHit = {
  studyId: string;
  meetingId: string;
  title: string;
  no: number;
  time: string;
  abbreviation: string;
};

export type WeekDay = {
  date: string;
  label: string;
  day: number;
  today: boolean;
  hits: WeekHit[];
};

const DOW_KO = ['월', '화', '수', '목', '금', '토', '일'];
const DOW_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * 이번 주(월~일) 회차. 참여 종료·완주는 뺀다 — 이미 끝난 관계다.
 * 날짜는 고른 타임존 벽시계 기준이다.
 */
export function weekDays(studies: Study[], locale: Locale, tz: WallTz, monday: string): WeekDay[] {
  const today = ymdInTz(new Date(), tz);
  const end = addDays(monday, 6);
  const byDate = new Map<string, WeekHit[]>();

  for (const study of studies) {
    if (lifeStatus(study) === 'ended') continue;
    for (const m of meetingsOf(study)) {
      const instant = meetingWindow(study, m).start;
      const { date, time } = wallParts(instant, tz);
      if (date < monday || date > end) continue;
      const hits = byDate.get(date) ?? [];
      hits.push({
        studyId: study.id,
        meetingId: m.id,
        title: t(study.title, locale),
        no: m.no,
        time,
        abbreviation: zoneAbbreviation(tz, instant),
      });
      byDate.set(date, hits);
    }
  }

  const labels = locale === 'en' ? DOW_EN : DOW_KO;
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    const hits = (byDate.get(date) ?? []).sort(
      (a, b) => a.time.localeCompare(b.time) || a.title.localeCompare(b.title),
    );
    return {
      date,
      label: labels[i],
      day: Number(date.slice(8, 10)),
      today: date === today,
      hits,
    };
  });
}

/** 회차 예정일(SCHEDULED_AT)을 고른 타임존 날짜(yyyy-mm-dd)로. */
export function meetingWallDate(study: Study, meeting: StudyMeeting, tz: WallTz): string {
  return wallParts(meetingWindow(study, meeting).start, tz).date;
}

/** 다가오는 회차. 참여 종료·완주는 없다. */
export function upcomingMeeting(study: Study, tz: WallTz = 'Asia/Seoul'): StudyMeeting | undefined {
  const life = lifeStatus(study);
  if (life === 'ended') return undefined;
  const today = ymdInTz(new Date(), tz);
  const meetings = meetingsOf(study);
  return meetings.find((m) => meetingWallDate(study, m, tz) >= today);
}

/** 다가오는 일정. 회차·날짜·시각을 선택한 타임존으로 붙인다. */
export function upcomingOf(study: Study, locale: Locale, tz: WallTz = 'Asia/Seoul'): string {
  const next = upcomingMeeting(study, tz);
  if (next) {
    const instant = meetingWindow(study, next).start;
    const { date, time } = wallParts(instant, tz);
    // 킥오프는 이름이 곧 제목이다 — 「킥오프 · … · 킥오프」 로 두 번 쓰지 않는다.
    const title = isKickoff(next) ? undefined : (next as ProtoMeeting).title;
    return `${meetingLabel(next)} · ${date} ${time} ${zoneAbbreviation(tz, instant)}${title ? ` · ${title}` : ''}`;
  }
  if (lifeStatus(study) === 'ended') return locale === 'en' ? 'No upcoming meeting' : '다음 일정 없음';
  return study.schedule ? t(study.schedule, locale) : locale === 'en' ? 'No upcoming meeting' : '오늘 이후 회차 없음';
}

/** 스터디 채널. 완주면 채널이 닫혀 클럽 로비(초대)로 보낸다. */
export function discordUrl(study: Study): string {
  if (isCompleted(study)) return site.discord_invite;
  return study.discord_url || site.discord_invite;
}

/** 출석 이력은 참여 중단 뒤에도 본다. */
export function canOpenAttendance(): boolean {
  return true;
}

/** 참여 중단은 채널에 못 들어간다. 완주는 로비로 보낸다. */
export function canOpenDiscord(study: Study): boolean {
  const end = endKindOf(study);
  return !end || end === 'completed';
}

/** 자료실은 아직 관계 있거나 완주한 사람만. 참여 중단은 닫는다. */
export function canOpenDrive(study: Study): boolean {
  const end = endKindOf(study);
  return !end || end === 'completed';
}

/** 프로토용 자료실. 서버가 생기면 스터디별 드라이브 주소로 교체한다. */
export function driveUrl(study: Study): string {
  return `https://drive.google.com/drive/folders/studyclub-${study.id}`;
}
