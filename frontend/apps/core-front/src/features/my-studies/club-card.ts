import { attendedDays, monthDays, seoulDay } from '@studyclub/ui';

import type { JoinedStudy } from '@/features/my-studies/types';

/**
 * 내 스터디룸 클럽 카드 — 클럽에는 회차 번호가 없어 회차 대신 **날짜**로 센다 (ST-044 완료 기준 9).
 * 기수의 달은 시작일(그 달 1일 0시 KST)의 달이다.
 */

/** 기수의 달 「YYYY-MM」. 시작일이 없으면 undefined. */
export function cohortMonthOf(study: Pick<JoinedStudy, 'startAt'>): string | undefined {
  return study.startAt ? seoulDay(study.startAt).slice(0, 7) : undefined;
}

/** 기간 「2026-12-01 ~ 2026-12-31」 — 스터디 카드의 첫 · 마지막 회차 자리. */
export function cohortSpan(study: Pick<JoinedStudy, 'startAt'>): string | undefined {
  const month = cohortMonthOf(study);
  if (!month) return undefined;
  const days = monthDays(month);
  return `${days[0]} ~ ${days[days.length - 1]}`;
}

/** 「16일째」 — 오늘(KST)이 기수의 몇째 날인가. 그 달이 아니면 undefined. */
export function cohortDayOf(study: Pick<JoinedStudy, 'startAt'>, now = new Date()): number | undefined {
  const today = seoulDay(now);
  return cohortMonthOf(study) === today.slice(0, 7) ? Number(today.slice(8, 10)) : undefined;
}

const pct = (rate: number | null | undefined) => (rate == null ? undefined : `출석률 ${Math.round(rate * 100)}%`);

/** 크루의 진행 줄 「16일째 · 출석 11일 · 출석률 79%」. 출석률은 서버 값이다. */
export function crewProgress(study: JoinedStudy, now = new Date()): string {
  const day = cohortDayOf(study, now);
  const row = Object.fromEntries(Object.entries(study.myAttendance).filter(([, v]) => v !== undefined)) as Record<
    string,
    NonNullable<JoinedStudy['myAttendance'][string]>
  >;
  return [day && `${day}일째`, `출석 ${attendedDays(row)}일`, pct(study.attendanceRate)].filter(Boolean).join(' · ');
}

/** 캡틴의 진행 줄 「16일째 · 멤버 11 · 출석률 72%」 — 참여 중인 멤버 수와 기수 평균(서버 값). */
export function captainProgress(
  study: JoinedStudy,
  roster: { members: number; rate: number | null } | undefined,
  now = new Date(),
): string {
  const day = cohortDayOf(study, now);
  return [day && `${day}일째`, roster && `멤버 ${roster.members}`, roster && pct(roster.rate)]
    .filter(Boolean)
    .join(' · ');
}

/** 완주 점수판 「출석한 날 / 그 달 날짜 수」. 막대는 날마다 하나 — 출석 · 지각한 날이 칠해진다. */
export function cohortScore(study: JoinedStudy): { attended: number; total: number; bars: boolean[] } {
  const month = cohortMonthOf(study);
  const days = month ? monthDays(month) : [];
  const attendedOn = new Set(
    study.meetings
      .filter((m) => ['present', 'late'].includes(study.myAttendance[m.id] ?? ''))
      .map((m) => seoulDay(m.scheduledAt)),
  );
  const bars = days.map((d) => attendedOn.has(d));
  return { attended: bars.filter(Boolean).length, total: days.length, bars };
}
