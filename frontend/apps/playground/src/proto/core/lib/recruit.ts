/** 모집 문구와 D-day. 실제 순간 판정은 recruitment-deadline.ts를 코어·콘솔이 공유한다. */

import type { Locale, Study } from '@core/lib/content';
import { t } from '@core/lib/i18n';
import { type RecruitState } from '@studyclub/types';
import { toISODate } from '@studyclub/utils';

import { recruitState, recruitmentDeadlineLabel, recruitmentDaysLeft } from '@/proto/lib/recruitment-deadline';

export { recruitState, toISODate };
export type { RecruitState };

/** 카드 CTA 문구 — 행동을 지시한다. */
const CTA_LABEL: Record<RecruitState, { ko: string; en: string }> = {
  apply: { ko: '신청하기', en: 'Apply' },
  closed: { ko: '모집 마감', en: 'Closed' },
};

/** 목록 탭 문구 — 상태를 분류한다. CTA와 달리 명사형. */
const TAB_LABEL: Record<RecruitState, { ko: string; en: string }> = {
  apply: { ko: '모집 중', en: 'Open' },
  closed: { ko: '모집 마감', en: 'Closed' },
};

export function recruitLabel(state: RecruitState, locale: Locale): string {
  return t(CTA_LABEL[state], locale);
}

export function recruitTabLabel(state: RecruitState, locale: Locale): string {
  return t(TAB_LABEL[state], locale);
}

/**
 * 모집 마감일 표기. 마감일이 없으면 **아무것도 표기하지 않는다** —
 * 마감 없이 계속 모집하는 것도 결국 "모집중"이며, 그 사실은 탭과 CTA 가 이미 말해준다.
 */
export function recruitDeadline(study: Study, locale: Locale, zone = 'Asia/Seoul'): string | undefined {
  const d = recruitmentDeadlineLabel(study, zone);
  if (!d) return undefined;
  return locale === 'ko' ? `마감 ${d}` : `Due ${d}`;
}

/** 시작일 표시값 — `STUDY.START_AT` 이 없으면 「미정」. */
export function studyStartValue(study: Study, locale: Locale): string {
  return toISODate(study.startAt) ?? t({ ko: '미정', en: 'TBD' }, locale);
}

/** 킥오프 날짜(`YYYY-MM-DD`). 시간대 없는 벽시계 값은 적힌 날짜 그대로, `Z`·오프셋이 붙은 값은 표시 시간대의 날짜로. */
function kickoffDate(value: string, zone: string): string | undefined {
  if (!/(Z|[+-]\d{2}:?\d{2})$/.test(value)) return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : undefined;
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return undefined;
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

/**
 * 카드의 날짜 줄 — 신청을 받는 시작 전 스터디는 「킥오프 · 시작」, 그 밖에는 「시작」.
 * 정해지지 않은 날짜는 적지 않는다. 둘 다 없으면 줄 자체가 없다.
 */
export function studyDateLine(study: Study, locale: Locale, zone = 'Asia/Seoul', now = Date.now()): string | undefined {
  const recruiting = study.status === 'recruiting' && recruitState(study, now) === 'apply';
  const kickoff = recruiting && study.kickoffAt ? kickoffDate(study.kickoffAt, zone) : undefined;
  const start = toISODate(study.startAt);
  const currentYear = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric' }).format(new Date(now));
  const formatDate = (date: string) =>
    date.startsWith(`${currentYear}-`)
      ? date.replace(/^\d{4}-(\d{2})-(\d{2})$/, '$1/$2')
      : date.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$1/$2/$3');
  const parts = [
    ...(kickoff ? [[t({ ko: '킥오프', en: 'Kickoff' }, locale), kickoff]] : []),
    ...(start ? [[t({ ko: '시작', en: 'Starts' }, locale), start]] : []),
  ].map(([label, date]) => `${label} ${formatDate(date!)}`);
  return parts.length ? parts.join(' · ') : undefined;
}

/**
 * 카드 상단 상태 배지(예: "모집중 (D-3)") — dot 색은 design-system 상태 tone 을 그대로 쓴다.
 * D-day와 임박 색상은 조회자의 달력 기준이며, UTC 마감 판정과 분리한다.
 */
export function recruitBadge(study: Study, locale: Locale, zone = 'Asia/Seoul', now = Date.now()): { label: string; dotClass: string } {
  if (study.status === 'closed') {
    return { label: t({ ko: '종료', en: 'Ended' }, locale), dotClass: 'bg-closed-dot' };
  }
  if (study.status === 'ongoing') {
    return recruitState(study, now) === 'apply'
      ? { label: t({ ko: '진행 중 · 추가 모집', en: 'Ongoing · Open' }, locale), dotClass: 'bg-recruiting-dot' }
      : { label: t({ ko: '진행 중', en: 'Ongoing' }, locale), dotClass: 'bg-inprogress-dot' };
  }
  // 시작 전인데 모집이 닫힌 스터디는 「시작 예정」 탭에 선다 — 배지도 탭과 같은 말을 쓴다
  if (study.status === 'upcoming' || recruitState(study, now) === 'closed') {
    return { label: t({ ko: '시작 예정', en: 'Upcoming' }, locale), dotClass: 'bg-closed-dot' };
  }
  const days = recruitmentDaysLeft(study, zone, now);
  if (days === undefined) {
    return { label: t({ ko: '모집 중', en: 'Open' }, locale), dotClass: 'bg-recruiting-dot' };
  }
  const dLabel = days <= 0 ? 'D-DAY' : `D-${days}`;
  const closingSoon = days <= 3;
  return {
    label: t({ ko: `모집 중 (${dLabel})`, en: `Open (${dLabel})` }, locale),
    dotClass: closingSoon ? 'bg-closingsoon-dot' : 'bg-recruiting-dot',
  };
}
