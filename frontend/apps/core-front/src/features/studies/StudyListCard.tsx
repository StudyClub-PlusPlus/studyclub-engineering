'use client';

import Link from 'next/link';

import type { Locale, Study } from '@studyclub/types';
import { StudyCard } from '@studyclub/ui';
import { recruitmentTimeZones } from '@studyclub/utils';
import { CalendarClock, Globe, Rocket } from 'lucide-react';

import { recruitBadge, studyDateLine, studyTimezoneLabel } from '@/features/studies/recruit';
import { useDeadlineClock } from '@/features/studies/use-deadline-clock';
import { track } from '@/lib/analytics';
import { t } from '@/lib/i18n';

/**
 * 스터디 목록 카드 — `Study` 를 @studyclub/ui `StudyCard` 에 맞춰 넘긴다. 모양은 ui 에서만 고친다.
 * 모집 마감일은 배지의 D-N 과 겹치므로 본문에 두지 않는다.
 */
export function StudyListCard({
  study,
  locale,
  index,
  source = 'studies_list',
}: {
  study: Study;
  locale: Locale;
  index?: number;
  source?: 'landing' | 'studies_list';
}) {
  const now = useDeadlineClock(study.recruitDeadlineAt);
  const badge = recruitBadge(study, locale, now);
  const dates = studyDateLine(study, locale, now);
  const details = [
    // 좁은 카드에서는 「·」 자리에서만 줄을 바꾼다 — 날짜가 잘리거나 라벨과 떨어지지 않게
    ...(dates ? [{ icon: Rocket, label: dates.replace(/ (?=\d)/g, '\u00a0').replace(' · ', '\u00a0· '), wrap: true }] : []),
    ...(study.schedule ? [{ icon: CalendarClock, label: t(study.schedule, locale) }] : []),
    ...(recruitmentTimeZones(study).mode === 'unset' ? [] : [{ icon: Globe, label: studyTimezoneLabel(study, locale) }]),
  ];

  return (
    <StudyCard
      href={`/${locale}/studies/${study.study_id}`}
      linkAs={Link}
      title={t(study.title, locale)}
      category={study.category}
      badge={{ label: badge.label, dotClassName: badge.dotClass }}
      summary={t(study.summary, locale)}
      details={details}
      image={study.image}
      // 카드 전체를 덮는 링크의 클릭이 바깥 div 로 올라온다 — ui 부품을 고치지 않고 여기서 잡는다
      onClick={() =>
        track({
          name: 'Study Card Clicked',
          props: {
            study_id: String(study.study_id),
            study_title_ko: study.title.ko,
            study_category: study.category,
            study_status: study.status,
            source,
            card_position: index ?? -1,
          },
        })
      }
    />
  );
}
