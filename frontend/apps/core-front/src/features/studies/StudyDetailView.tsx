'use client';

import Link from 'next/link';

import type { Locale, Study } from '@studyclub/types';
import { categoryArtUrl, categoryMeta, categoryTint, ButtonLink } from '@studyclub/ui';
import { ArrowLeft, CalendarClock, Eye, Flag, Globe, Rocket, UserRound } from 'lucide-react';

import { MarkdownLite } from '@/features/applications/ApplicationFormUi';
import { ApplyButton } from '@/features/applications/ApplyButton';
import { StudyFeedbackButton } from '@/features/feedback/StudyFeedbackButton';
import { useStudyListHref } from '@/features/studies/list-return';
import { useStudyDetail, useStudyViewCount } from '@/features/studies/queries';
import { recruitBadge, studyStartValue, studyTimezoneLabel, toISODate } from '@/features/studies/recruit';
import { useDeadlineClock } from '@/features/studies/use-deadline-clock';
import { ApiError } from '@/lib/http';
import { m, t } from '@/lib/i18n';
import { JsonLd, breadcrumbJsonLd, courseJsonLd } from '@/lib/jsonld';
import { PAGE, DETAIL_GRID, DETAIL_ASIDE } from '@/lib/layout';
import { SITE_URL } from '@/lib/seo';

/** 스터디 상세 — GET /api/studies/{id}. `initial` 은 서버가 첫 HTML 용으로 받은 값 */
export function StudyDetailView({ id, locale, initial }: { id: number; locale: Locale; initial?: Study | null }) {
  const { data: study, error, isPending } = useStudyDetail(id, initial);

  const now = useDeadlineClock(study?.recruitDeadlineAt);
  const recorded = useStudyViewCount(id, Boolean(study));
  const listHref = useStudyListHref(locale);
  if (isPending) {
    return (
      <div className={`${PAGE} py-20 text-center type-body-sm text-fg-muted`}>
        {t({ ko: '스터디 정보를 불러오는 중…', en: 'Loading study details…' }, locale)}
      </div>
    );
  }

  if (error || !study) {
    const isNotFound = error instanceof ApiError && error.status === 404;
    return (
      <div className={`${PAGE} py-20 text-center`}>
        <p className='type-title-md text-fg-secondary'>
          {isNotFound
            ? t({ ko: '스터디를 찾을 수 없어요.', en: 'Study not found.' }, locale)
            : t(
                {
                  ko: '스터디 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.',
                  en: 'Could not load study details. Please try again.',
                },
                locale,
              )}
        </p>
        <div className='mt-4 flex items-center justify-center gap-3'>
          <ButtonLink linkAs={Link} href={listHref} variant='secondary' size='sm' leadingIcon={<ArrowLeft />}>
            {m('common.back_studies', locale)}
          </ButtonLink>
          <StudyFeedbackButton locale={locale} />
        </div>
      </div>
    );
  }

  const rec = study.recruitment;
  const { icon: CategoryIcon, label: categoryLabel } = categoryMeta(study.category);
  const deadline = study.deadlineLabel ?? toISODate(rec?.deadline);
  const { background, ink } = categoryTint(study.category);
  const artUrl = study.image ?? categoryArtUrl(study.category);
  const badge = recruitBadge(study, locale, now);
  // 방금 기록한 값이 상세 응답의 값보다 새것이다
  const viewCount = recorded.data?.viewCount ?? study.viewCount;
  // 목록 카드와 같은 정보를 칸으로 — 같은 개념은 같은 모양(ui 스킬 §3 일관성)
  const facts = [
    ...(study.captainNickname
      ? [{ icon: UserRound, label: t({ ko: '캡틴', en: 'Captain' }, locale), value: study.captainNickname }]
      : []),
    ...(study.schedule
      ? [{ icon: CalendarClock, label: t({ ko: '일정', en: 'Schedule' }, locale), value: t(study.schedule, locale) }]
      : []),
    {
      icon: Globe,
      label: t({ ko: '진행 시간대', en: 'Time zone' }, locale),
      value: studyTimezoneLabel(study, locale),
    },
    { icon: Rocket, label: t({ ko: '시작 예정일', en: 'Starts' }, locale), value: studyStartValue(study, locale) },
    ...(study.kickoffLabel
      ? [{ icon: Flag, label: m('detail.kickoff', locale), value: study.kickoffLabel }]
      : []),
    ...(viewCount !== undefined
      ? [
          {
            icon: Eye,
            label: t({ ko: '조회', en: 'Views' }, locale),
            value: `${viewCount}${t({ ko: '명', en: '' }, locale)}`,
          },
        ]
      : []),
  ];
  const url = `${SITE_URL}/${locale}/studies/${id}`;

  return (
    <div className={`${PAGE} pb-16 pt-8`}>
      <JsonLd
        data={[
          courseJsonLd(study, locale, url),
          breadcrumbJsonLd([
            { name: m('nav.home', locale), path: `/${locale}` },
            { name: m('studies.title', locale), path: `/${locale}/studies` },
            { name: t(study.title, locale), path: `/${locale}/studies/${id}` },
          ]),
        ]}
      />
      <div className='flex items-center justify-between gap-3'>
        <Link
          href={listHref}
          className='inline-flex items-center gap-1.5 type-label-lg text-fg-secondary transition-colors hover:text-fg'
        >
          <ArrowLeft size={15} /> {m('common.back_studies', locale)}
        </Link>
        <StudyFeedbackButton locale={locale} />
      </div>

      {/* 넓은 화면: 왼쪽 본문 + 오른쪽 고정 신청 카드. 좁은 화면은 위아래로 */}
      <div className={`mt-4 ${DETAIL_GRID}`}>
        <article className='card overflow-hidden'>
        <header className='relative flex flex-col gap-3 overflow-hidden px-6 pb-7 pt-6 sm:px-8' style={{ background }}>
          {artUrl && (
            <span
              aria-hidden='true'
              className='pointer-events-none absolute right-4 top-4 h-20 w-20 bg-contain bg-center bg-no-repeat sm:right-8 sm:top-1/2 sm:h-32 sm:w-32 sm:-translate-y-1/2'
              style={{ backgroundImage: `url(${artUrl})` }}
            />
          )}
          <span className='inline-flex w-fit items-center gap-1.5 rounded-pill bg-white/85 px-2.5 py-1 type-label-sm text-fg shadow-sm'>
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${badge.dotClass}`} aria-hidden='true' />
            {badge.label}
          </span>
          <div className='flex items-center gap-1.5 pr-24 sm:pr-40' style={{ color: ink }}>
            <CategoryIcon size={14} strokeWidth={1.75} className='shrink-0' />
            <span className='type-label-sm'>{categoryLabel}</span>
          </div>
          <h1 className='pr-24 type-headline-lg text-fg sm:pr-40'>
            {t(study.title, locale)}
          </h1>
          <p className='type-body-md text-fg-secondary sm:pr-40'>{t(study.summary, locale)}</p>
        </header>

        {study.description && (
          <div className='px-6 py-7 sm:px-8'>
            <h2 className='type-title-lg text-fg'>{m('common.about_study', locale)}</h2>
            {/* 운영 콘솔 등록·수정 폼이 마크다운을 받는다 — 프로토와 같은 렌더러로 그린다. 빈 줄로 나눈 문단은 그대로 띄운다 */}
            <MarkdownLite
              text={t(study.description, locale)}
              className='mt-3 whitespace-pre-line type-body-md text-fg type-prose'
            />
          </div>
        )}
        </article>

        <aside className={`card flex flex-col overflow-hidden ${DETAIL_ASIDE}`}>
          <dl className='flex flex-col divide-y divide-border'>
            {facts.map((f) => (
              <div key={f.label} className='flex items-center gap-3 px-6 py-4'>
                <f.icon size={18} className='shrink-0' style={{ color: ink }} />
                <div className='min-w-0'>
                  <dt className='type-label-sm text-fg-muted'>{f.label}</dt>
                  <dd className='tnum type-label-lg text-fg'>{f.value}</dd>
                </div>
              </div>
            ))}
          </dl>
          <dl className='flex flex-col gap-2 border-t border-border px-6 py-4'>
            {study.seats && (
              <div className='flex items-center justify-between gap-3'>
                <dt className='type-label-sm text-fg-muted'>{t({ ko: '정원', en: 'Capacity' }, locale)}</dt>
                <dd className='tnum type-label-lg text-fg'>
                  {t(
                    {
                      ko: `${study.seats.taken}명 / ${study.seats.total}명`,
                      en: `${study.seats.taken} / ${study.seats.total}`,
                    },
                    locale,
                  )}
                </dd>
              </div>
            )}
            <div className='flex items-center justify-between gap-3'>
              <dt className='type-label-sm text-fg-muted'>{t({ ko: '모집 마감', en: 'Apply by' }, locale)}</dt>
              <dd className='tnum type-label-lg text-fg'>
                {deadline ? t({ ko: `${deadline}까지`, en: deadline }, locale) : t({ ko: '미정', en: 'TBD' }, locale)}
              </dd>
            </div>
          </dl>
          <div className='border-t border-border bg-surface-1 px-6 py-5'>
            <ApplyButton study={study} locale={locale} />
          </div>
        </aside>
      </div>
    </div>
  );
}
