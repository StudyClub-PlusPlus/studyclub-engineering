import { seoulDay } from '@studyclub/ui';

import { isoDay, monthOf, nextMonth, type Month } from './clubs';

/**
 * 클럽 기수의 기간 (주 단위). 그 달 첫 월요일 ~ 다음 달 첫 월요일 전날 — 빈 주가 없다.
 * 월 단위 규칙은 아직 정하지 않았다(Daily LeetCode 를 옮길 때 정한다).
 */
function firstMonday(month: Month): number {
  const weekday = new Date(Date.UTC(month.year, month.month - 1, 1)).getUTCDay();
  return 1 + ((8 - weekday) % 7);
}

function addDays(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** 시작일이 속한 달의 다음 달 첫 월요일 전날. */
function cohortEnd(startAt: string): string {
  const after = nextMonth(monthOf(startAt));
  return addDays(isoDay(after, firstMonday(after)), -1);
}

/** 첫 기수 — 작성일(KST) 다음 달 첫 월요일부터. 캡틴이 날짜를 고칠 수 있는 기본값이다. */
export function firstCohortPeriod(now = new Date()): { startAt: string; endAt: string } {
  const month = nextMonth(monthOf(seoulDay(now)));
  const startAt = isoDay(month, firstMonday(month));
  return { startAt, endAt: cohortEnd(startAt) };
}

/** 다음 기수 — 이전 종료일 다음 날 시작, 모집 마감은 새 시작일 전날. */
export function nextCohortPeriod(prevEndAt: string): { startAt: string; endAt: string; deadline: string } {
  const startAt = addDays(prevEndAt, 1);
  return { startAt, endAt: cohortEnd(startAt), deadline: addDays(startAt, -1) };
}
