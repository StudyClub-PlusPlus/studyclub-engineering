import { clubAverageRate, clubDays, clubRate, daysIn, isoDay, monthOf } from '@console/lib/clubs';
import type { Study } from '@studyclub/types';

import { CURRENT_MONTH, type ClubSheet } from './sheet';

/**
 * 내 스터디룸 클럽 카드 — 클럽에는 회차가 없어 회차 대신 **날짜**로 센다 (POL-0012).
 * 카드가 쓰는 계산만 모아 둔다. 기록은 출석 판과 같은 시트다.
 */

/** 이 카드의 기수 달 — 진행 중이면 이번 기수, 아니면 기수 시작일의 달. TODO(api): STUDY.COHORT_MONTH */
export function cohortMonthOf(study: Pick<Study, 'date'>, active: boolean): string {
  return active || !study.date ? CURRENT_MONTH : study.date.slice(0, 7);
}

/** 기간 — 「2026-12-01 ~ 2026-12-31」 (스터디 카드의 첫 · 마지막 회차 자리) */
export function cohortSpan(month: string): string {
  const m = monthOf(`${month}-01`);
  return `${isoDay(m, 1)} ~ ${isoDay(m, daysIn(m))}`;
}

/**
 * 진행 줄 — 다음 회차 자리.
 * - 크루: 「16일째 · 출석 11일 · 출석률 79%」
 * - 캡틴(명단에 없다): 「16일째 · 멤버 11 · 출석률 72%」 — 참여 중인 멤버 수와 기수 평균
 */
export function cohortProgress(sheet: ClubSheet, captain: boolean, meId: string | undefined): string {
  const day = Number(sheet.today.slice(8, 10));
  if (captain) {
    const active = sheet.members.filter((m) => !m.leftOn);
    const rate = clubAverageRate(sheet.book);
    return `${day}일째 · 멤버 ${active.length}${rate === undefined ? '' : ` · 출석률 ${rate}%`}`;
  }
  const row = meId ? sheet.book[meId] : undefined;
  const rate = clubRate(row);
  return `${day}일째 · 출석 ${clubDays(row)}일${rate === undefined ? '' : ` · 출석률 ${rate}%`}`;
}

/** 완주 점수판 — 출석 · 지각한 날 / 그 달 날짜 수. 막대는 날마다 하나 (회차 자리) */
export function cohortScore(
  sheet: ClubSheet,
  meId: string | undefined,
): { attended: number; total: number; bars: boolean[] } {
  const m = monthOf(sheet.today);
  const row = (meId && sheet.book[meId]) || {};
  const bars = Array.from({ length: daysIn(m) }, (_, i) => ['present', 'late'].includes(row[isoDay(m, i + 1)] ?? ''));
  return { attended: bars.filter(Boolean).length, total: bars.length, bars };
}
