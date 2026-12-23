import { type RecruitState } from '@studyclub/types';
import type { Locale, Study } from '@studyclub/types';
import { formattingZone, recruitmentZoneLabel, toISODate } from '@studyclub/utils';
import { seoulDate, seoulToday } from '@studyclub/utils';

import { t } from '@/lib/i18n';

export { toISODate };
export type { RecruitState };

/**
 * 모집 상태 — 서버의 `canApply` 를 따른다. 진행 중이어도 추가 모집이면 신청할 수 있다.
 * 페이지를 열어 둔 사이 마감 시각이 지나면 마감으로 바꾼다. `canApply` 가 없는 mock 만 마감일(서울 날짜)로 판정한다.
 */
export function recruitState(study: Study, now: Date = new Date()): RecruitState {
  if (study.canApply === false || (study.recruitDeadlineAt && now.getTime() >= Date.parse(study.recruitDeadlineAt)))
    return 'closed';
  if (study.canApply === true) return 'apply';
  if (study.status === 'closed' || study.status === 'upcoming' || study.recruitment?.status === 'closed') return 'closed';
  const deadline = toISODate(study.recruitment?.deadline);
  if (!deadline) return 'apply';
  return deadline >= seoulToday(now) ? 'apply' : 'closed';
}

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
export function recruitDeadline(study: Study, locale: Locale): string | undefined {
  const d = toISODate(study.recruitment?.deadline);
  if (!d) return undefined;
  return locale === 'ko' ? `마감 ${d}` : `Due ${d}`;
}

/** 시작일 표시값 — 서울 날짜. `STUDY.START_AT` 이 없으면 `미정`. */
export function studyStartValue(study: Study, locale: Locale): string {
  return study.startLocalDate ?? seoulDate(study.startAt) ?? t({ ko: '미정', en: 'TBD' }, locale);
}

/**
 * 카드의 날짜 줄 — 신청을 받는 시작 전 스터디는 「킥오프 · 시작」, 그 밖에는 「시작」.
 * 정해지지 않은 날짜는 적지 않는다. 둘 다 없으면 줄 자체가 없다.
 */
export function studyDateLine(study: Study, locale: Locale, now: Date = new Date()): string | undefined {
  const recruiting = study.status === 'recruiting' && recruitState(study, now) === 'apply';
  const start = study.startLocalDate ?? seoulDate(study.startAt);
  const currentYear = seoulToday(now).slice(0, 4);
  const formatDate = (date: string) =>
    date.startsWith(`${currentYear}-`)
      ? date.replace(/^\d{4}-(\d{2})-(\d{2})$/, '$1/$2')
      : date.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$1/$2/$3');
  const parts = [
    ...(recruiting && study.kickoffLocalDate ? [[t({ ko: '킥오프', en: 'Kickoff' }, locale), study.kickoffLocalDate]] : []),
    ...(start ? [[t({ ko: '시작', en: 'Starts' }, locale), start]] : []),
  ].map(([label, date]) => `${label} ${formatDate(date!)}`);
  return parts.length ? parts.join(' · ') : undefined;
}

export function studyTimezoneLabel(study: Study, locale: Locale): string {
  return (locale === 'ko' && study.recruitmentTimeZoneLabel) || recruitmentZoneLabel(study, locale);
}

/**
 * 카드 상단 상태 배지(예: "모집중 (D-3)") — dot 색은 design-system 상태 tone 을 그대로 쓴다.
 * 마감 임박(D-3 이내) 판정은 백엔드 `isClosingSoon()` 과 같은 기준(3일) —
 * [study-recruit-status/spec.md](../../../../specs/study-recruit-status/spec.md#판정-규칙) 참고.
 */
export function recruitBadge(
  study: Study,
  locale: Locale,
  now: Date = new Date(),
): { label: string; dotClass: string } {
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
  const deadline = toISODate(study.recruitment?.deadline);
  if (!deadline) {
    return { label: t({ ko: '모집 중', en: 'Open' }, locale), dotClass: 'bg-recruiting-dot' };
  }
  const localDate = (at: Date) => study.displayTimeZone ? new Intl.DateTimeFormat('en-CA', {
    timeZone: formattingZone(study.displayTimeZone, at), year:'numeric', month:'2-digit', day:'2-digit',
  }).format(at) : seoulToday(at);
  const today = Date.parse(localDate(now));
  // Keep the server's D-day and advance it by local calendar days while the page stays open.
  const days = study.deadlineDays != null && study.deadlineReadAt != null
    ? study.deadlineDays - Math.round((today - Date.parse(localDate(new Date(study.deadlineReadAt)))) / 86_400_000)
    : Math.round((Date.parse(deadline) - today) / 86_400_000);
  const dLabel = days <= 0 ? 'D-DAY' : `D-${days}`;
  const closingSoon = days <= 3;
  return {
    label: t({ ko: `모집 중 (${dLabel})`, en: `Open (${dLabel})` }, locale),
    dotClass: closingSoon ? 'bg-closingsoon-dot' : 'bg-recruiting-dot',
  };
}
