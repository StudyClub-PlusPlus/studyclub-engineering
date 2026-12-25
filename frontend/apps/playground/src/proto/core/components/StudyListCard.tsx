'use client';

import Link from 'next/link';

import { userStudyPath, type Locale, type Operator, type Study } from '@core/lib/content';
import { t } from '@core/lib/i18n';
import { progressZoneLabel } from '@core/lib/progress-zone';
import { recruitBadge, studyDateLine } from '@core/lib/recruit';
import { recruitmentTimeZones } from '@core/lib/recruitment-timezones';
import { useDisplayTimeZone } from '@core/lib/use-display-timezone';
import { StudyCard } from '@studyclub/ui';
import { CalendarClock, Globe, Rocket } from 'lucide-react';

/**
 * 스터디 목록 카드 — `Study` 를 @studyclub/ui `StudyCard` 에 맞춰 넘긴다. 모양은 ui 에서만 고친다.
 * 둘러보기 전용(신청·찜·HOT 없음)이고 목록·상세가 같은 함수(`@core/lib/recruit`)로 배지를 만든다.
 * 모집 마감일은 배지의 D-N 과 겹치므로 본문에 두지 않는다.
 */
export function StudyListCard({
  study,
  locale,
}: {
  study: Study;
  locale: Locale;
  lead?: Operator;
  index?: number;
}) {
  const zone = useDisplayTimeZone();
  const badge = recruitBadge(study, locale, zone);
  const dates = studyDateLine(study, locale, zone);
  const details = [
    // 좁은 카드에서는 「·」 자리에서만 줄을 바꾼다 — 날짜가 잘리거나 라벨과 떨어지지 않게
    ...(dates ? [{ icon: Rocket, label: dates.replace(/ (?=\d)/g, '\u00a0').replace(' · ', '\u00a0· '), wrap: true }] : []),
    ...(study.schedule ? [{ icon: CalendarClock, label: t(study.schedule, locale) }] : []),
    ...(recruitmentTimeZones(study).mode === 'unset' ? [] : [{ icon: Globe, label: progressZoneLabel(study, locale) }]),
  ];

  return (
    <StudyCard
      data-anno='5-1'
      href={userStudyPath(locale, study)}
      linkAs={Link}
      title={t(study.title, locale)}
      category={study.category}
      badge={{ label: badge.label, dotClassName: badge.dotClass }}
      summary={t(study.summary, locale)}
      details={details}
    />
  );
}
