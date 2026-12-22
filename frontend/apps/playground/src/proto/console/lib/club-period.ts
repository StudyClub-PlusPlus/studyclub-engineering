import { seoulDay } from '@studyclub/ui';

import { daysIn, isoDay, monthOf, nextMonth, type Month } from './clubs';

/**
 * 클럽 프로그램의 기수 기간 규칙.
 * 주 단위: 다음 달 첫 월요일 ~ 그다음 달 첫 월요일 전날(빈 주가 없다). 월 단위: 1일 ~ 말일.
 */
export type PeriodRule = 'weekly' | 'monthly';

function firstMonday(month: Month): number {
  const weekday = new Date(Date.UTC(month.year, month.month - 1, 1)).getUTCDay();
  return 1 + ((8 - weekday) % 7);
}

/** 작성일(KST) 다음 달의 기수 기간. 캡틴이 날짜를 고칠 수 있는 기본값이다. */
export function nextCohortPeriod(rule: PeriodRule, now = new Date()): { startAt: string; endAt: string } {
  const month = nextMonth(monthOf(seoulDay(now)));
  if (rule === 'monthly') return { startAt: isoDay(month, 1), endAt: isoDay(month, daysIn(month)) };
  const after = nextMonth(month);
  const end = new Date(Date.UTC(after.year, after.month - 1, firstMonday(after) - 1));
  return { startAt: isoDay(month, firstMonday(month)), endAt: end.toISOString().slice(0, 10) };
}
