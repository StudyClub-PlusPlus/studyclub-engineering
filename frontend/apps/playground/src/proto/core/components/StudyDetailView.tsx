'use client';



import Link from 'next/link';
import { useEffect, useState } from 'react';

import { ApplyButton } from '@core/components/ApplyButton';
import { StudyFeedbackButton } from '@core/components/StudyFeedbackButton';
import type { Locale, Study } from '@core/lib/content';
import { m, t } from '@core/lib/i18n';
import { DETAIL_ASIDE, DETAIL_GRID, PAGE } from '@core/lib/layout';
import { wallParts } from '@core/lib/meetings';
import { progressZoneLabel } from '@core/lib/progress-zone';
import { recruitBadge, studyStartValue } from '@core/lib/recruit';
import { zoneAbbreviation } from '@core/lib/schedule-timezone';
import { useStudyListHref } from '@core/lib/study-list-return';
import { useDisplayTimeZone } from '@core/lib/use-display-timezone';
import { mockViewCount } from '@core/lib/view-count';
import { getStudyCrew, recruitCapacity, studies as mockStudies } from '@studyclub/mock';
import { ButtonLink, categoryArtUrl, categoryMeta, categoryTint, MarkdownLite } from '@studyclub/ui';
import { ArrowLeft, CalendarClock, Eye, Flag, Globe, Rocket, UserRound } from 'lucide-react';

import { SPECS } from '@/app/(proto)/proto/core/[locale]/studies/[id]/spec';
import { ScreenSpecRegistrar } from '@/proto/annotate';
import { recruitmentDeadlineLabel } from '@/proto/lib/recruitment-deadline';
import { useRecruitmentStudies } from '@/proto/lib/recruitment-zone-store';
import { useRecruitmentClock } from '@/proto/lib/use-recruitment-clock';

function kickoffLabel(at: string, zone: string): string {
  const date = new Date(at);
  const wall = wallParts(date, zone);
  return `${wall.date} ${wall.time} ${zoneAbbreviation(zone, date)}`;
}

/** TODO(api): GET /api/studies/{id} — 스터디 상세 조회 연동 */
export function StudyDetailView({
  study: initialStudy,
  id,
  locale,
}: {
  study: Study | null;
  id: string;
  locale: Locale;
}) {
  const zone = useDisplayTimeZone();
  const listHref = useStudyListHref(locale);
  const [sourceStudy, setStudy] = useState<Study | null>(initialStudy);
  const study = useRecruitmentStudies(sourceStudy ? [sourceStudy] : [])[0] ?? null;
  useRecruitmentClock(study ? [study] : []);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);

  useEffect(() => {
    let isCancelled = false;

    const syncFromMsw = () => {
      fetch(`/api/studies/${id}`)
        .then((res) => {
          if (!res.ok) {
            if (!isCancelled) {
              setErrorStatus(res.status);
              setStudy(null);
            }
            return null;
          }
          if (!isCancelled) {
            setErrorStatus(null);
            const found =
              initialStudy ?? (mockStudies.find((s) => String(s.study_id) === id) as unknown as Study) ?? null;
            setStudy(found);
          }
          return res.json();
        })
        .catch(() => {
          if (!isCancelled) {
            setErrorStatus(500);
            setStudy(null);
          }
        });
    };

    syncFromMsw();
    window.addEventListener('msw:config-change', syncFromMsw);
    return () => {
      isCancelled = true;
      window.removeEventListener('msw:config-change', syncFromMsw);
    };
  }, [id, initialStudy]);

  if (errorStatus !== null) {
    const message = errorStatus === 404
      ? { ko: '스터디를 찾을 수 없어요.', en: 'Study not found.' }
      : {
          ko: '스터디 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.',
          en: 'Could not load study details. Please try again.',
        };
    return (
      <div className={`${PAGE} py-20 text-center`}>
        <p className='type-title-md text-fg-secondary'>{t(message, locale)}</p>
        <div className='mt-4 flex items-center justify-center gap-3'>
          <ButtonLink linkAs={Link} href={listHref} variant='secondary' size='sm' leadingIcon={<ArrowLeft />}>
            {m('common.back_studies', locale)}
          </ButtonLink>
          <StudyFeedbackButton locale={locale} />
        </div>
      </div>
    );
  }

  if (!study) return null;

  const { icon: CategoryIcon, label: categoryLabel } = categoryMeta(study.category);
  const badge = recruitBadge(study, locale, zone);
  const { background, ink } = categoryTint(study.category);
  const artUrl = categoryArtUrl(study.category);
  const deadline = recruitmentDeadlineLabel(study, zone);
  const joined = getStudyCrew(study).crew.length;
  const cap = recruitCapacity(study);

  // 목록 카드와 같은 정보를 칸으로 — 같은 개념은 같은 모양
  const facts = [
    ...(study.host
      ? [
          {
            icon: UserRound,
            label: t({ ko: '캡틴', en: 'Captain' }, locale),
            value: t(study.host.name, locale),
            anno: 'view:4',
          },
        ]
      : []),
    ...(study.schedule
      ? [{ icon: CalendarClock, label: t({ ko: '일정', en: 'Schedule' }, locale), value: t(study.schedule, locale) }]
      : []),
    {
      icon: Globe,
      label: t({ ko: '진행 시간대', en: 'Time zone' }, locale),
      value: progressZoneLabel(study, locale),
      anno: 'view:7',
    },
    { icon: Rocket, label: t({ ko: '시작 예정일', en: 'Starts' }, locale), value: studyStartValue(study, locale) },
    ...(study.program?.kind !== 'club' && study.kickoffAt
      ? [{ icon: Flag, label: m('detail.kickoff', locale), value: kickoffLabel(study.kickoffAt, zone) }]
      : []),
    {
      icon: Eye,
      label: t({ ko: '조회', en: 'Views' }, locale),
      value: `${mockViewCount(study.study_id)}${t({ ko: '명', en: '' }, locale)}`,
      anno: 'view:5',
    },
  ];

  return (
    <div className={`${PAGE} pb-16 pt-8`}>
      {SPECS.map((spec) => (
        <ScreenSpecRegistrar key={spec.chip ?? spec.screen} spec={spec} />
      ))}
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
          <header
            className='relative flex flex-col gap-3 overflow-hidden px-6 pb-7 pt-6 sm:px-8'
            style={{ background }}
          >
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
            <h1 className='pr-24 type-headline-lg text-fg sm:pr-40'>{t(study.title, locale)}</h1>
            <p className='type-body-md text-fg-secondary sm:pr-40'>{t(study.summary, locale)}</p>
          </header>

          {study.description && (
            <div className='px-6 py-7 sm:px-8'>
              <h2 className='type-title-lg text-fg'>{m('common.about_study', locale)}</h2>
              <div data-anno='view:6'>
                <MarkdownLite
                  text={t(study.description, locale)}
                  className='mt-3 whitespace-pre-line type-body-md text-fg type-prose'
                />
              </div>
            </div>
          )}
        </article>

        <aside className={`card flex flex-col overflow-hidden ${DETAIL_ASIDE}`}>
          <dl className='flex flex-col divide-y divide-border'>
            {facts.map((f) => (
              <div key={f.label} data-anno={f.anno} className='flex items-center gap-3 px-6 py-4'>
                <f.icon size={18} className='shrink-0' style={{ color: ink }} />
                <div className='min-w-0'>
                  <dt className='type-label-sm text-fg-muted'>{f.label}</dt>
                  <dd className='tnum type-label-lg text-fg'>{f.value}</dd>
                </div>
              </div>
            ))}
          </dl>
          <dl data-anno='view:3' className='flex flex-col gap-2 border-t border-border px-6 py-4'>
            {cap !== undefined && (
              <div className='flex items-center justify-between gap-3'>
                <dt className='type-label-sm text-fg-muted'>{t({ ko: '정원', en: 'Capacity' }, locale)}</dt>
                <dd className='tnum type-label-lg text-fg'>
                  {t({ ko: `${joined}명 / ${cap}명`, en: `${joined} / ${cap}` }, locale)}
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

          <div className='flex flex-col gap-3 border-t border-border bg-surface-1 px-6 py-5'>
            <ApplyButton study={study} locale={locale} />
          </div>
        </aside>
      </div>
    </div>
  );
}
