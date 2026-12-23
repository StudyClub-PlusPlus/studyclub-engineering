'use client';



import Link from 'next/link';
import { useEffect, useState } from 'react';

import { ApplyButton } from '@core/components/ApplyButton';
import { StudyFeedbackButton } from '@core/components/StudyFeedbackButton';
import type { Locale, Study } from '@core/lib/content';
import { m, t } from '@core/lib/i18n';
import { carriedFrom } from '@core/lib/joined';
import { DETAIL_ASIDE, DETAIL_GRID, PAGE } from '@core/lib/layout';
import { getApplication, getApplications } from '@core/lib/me';
import { progressZoneLabel } from '@core/lib/progress-zone';
import { recruitBadge, studyStartValue } from '@core/lib/recruit';
import { useDisplayTimeZone } from '@core/lib/use-display-timezone';
import { mockViewCount } from '@core/lib/view-count';
import { getStudyCrew, recruitCapacity, studies as mockStudies } from '@studyclub/mock';
import { ButtonLink, categoryArtUrl, categoryMeta, categoryTint, MarkdownLite } from '@studyclub/ui';
import { ArrowLeft, CalendarClock, Eye, Globe, Rocket } from 'lucide-react';

import { SPECS } from '@/app/(proto)/proto/core/[locale]/studies/[id]/spec';
import { ScreenSpecRegistrar } from '@/proto/annotate';
import { recruitmentDeadlineLabel } from '@/proto/lib/recruitment-deadline';
import { useRecruitmentStudies } from '@/proto/lib/recruitment-zone-store';
import { useRecruitmentClock } from '@/proto/lib/use-recruitment-clock';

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
          <ButtonLink linkAs={Link} href={`/proto/core/${locale}/studies`} variant='secondary' size='sm' leadingIcon={<ArrowLeft />}>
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
  const alreadyApplied =
    typeof window !== 'undefined' &&
    (Boolean(getApplication(study.id)) || Boolean(carriedFrom(study, getApplications().map((a) => a.studyId))));

  // 목록 카드와 같은 정보를 칸으로 — 같은 개념은 같은 모양
  const facts = [
    ...(study.schedule
      ? [{ icon: CalendarClock, label: t({ ko: '일정', en: 'Schedule' }, locale), value: t(study.schedule, locale) }]
      : []),
    {
      icon: Globe,
      label: t({ ko: '진행 시간대', en: 'Time zone' }, locale),
      value: progressZoneLabel(study, locale),
    },
    { icon: Rocket, label: t({ ko: '시작 예정일', en: 'Starts' }, locale), value: studyStartValue(study, locale) },
  ];

  return (
    <div className={`${PAGE} pb-16 pt-8`}>
      {SPECS.map((spec) => (
        <ScreenSpecRegistrar key={spec.chip ?? spec.screen} spec={spec} />
      ))}
      <div className='flex items-center justify-between gap-3'>
        <Link
          href={`/proto/core/${locale}/studies`}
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
              <div data-anno='view:7'>
                <MarkdownLite
                  text={t(study.description, locale)}
                  className='mt-3 whitespace-pre-line type-body-md text-fg type-prose'
                />
              </div>
            </div>
          )}
        </article>

        <aside className={`card flex flex-col overflow-hidden ${DETAIL_ASIDE}`}>
          <div className='flex items-center justify-between gap-3 border-b border-border px-6 py-4'>
            {study.host ? (
              <div data-anno='view:5' className='min-w-0'>
                <p className='type-label-sm text-fg-muted'>{t({ ko: '담당 캡틴', en: 'Captain' }, locale)}</p>
                <p className='truncate type-label-lg text-fg'>{t(study.host.name, locale)}</p>
              </div>
            ) : (
              <span />
            )}
            <span data-anno='view:6' className='tnum flex shrink-0 items-center gap-1 type-label-sm text-fg-muted'>
              <Eye size={14} aria-hidden='true' />
              {t(
                { ko: `조회 ${mockViewCount(study.study_id)}명`, en: `${mockViewCount(study.study_id)} viewers` },
                locale,
              )}
            </span>
          </div>
          <dl className='flex flex-col divide-y divide-border'>
            {facts.map((f) => (
              <div
                key={f.label}
                data-anno={f.icon === Globe ? 'view:8' : undefined}
                className='flex items-center gap-3 px-6 py-4'
              >
                <f.icon size={18} className='shrink-0' style={{ color: ink }} />
                <div className='min-w-0'>
                  <dt className='type-label-sm text-fg-muted'>{f.label}</dt>
                  <dd className='tnum type-label-lg text-fg'>{f.value}</dd>
                </div>
              </div>
            ))}
          </dl>
          <div className='flex flex-col gap-1 border-t border-border px-6 py-5'>
            <span className='tnum type-label-lg text-fg-secondary'>
              <span data-anno='view:3'>
                {cap
                  ? t({ ko: `참여 ${joined}/${cap}명`, en: `${joined}/${cap} joined` }, locale)
                  : t({ ko: `참여 ${joined}명 · 정원 제한 없음`, en: `${joined} joined · no limit` }, locale)}
              </span>
              {deadline ? ` · ${t({ ko: `${deadline}까지 모집`, en: `Apply by ${deadline}` }, locale)}` : ''}
            </span>
            {!alreadyApplied && (
              <span data-anno='view:4' className='type-label-sm text-fg-muted'>
                {study.program?.kind === 'club'
                  ? t(
                      {
                        ko: '이전 기수 참여자는 새 기수에 신청 없이 자동으로 이어집니다.',
                        en: 'Members carry over to new cohorts without re-applying.',
                      },
                      locale,
                    )
                  : t({ ko: '참여하려면 신청이 필요합니다.', en: 'You need to apply to join.' }, locale)}
              </span>
            )}
          </div>

          <div className='flex flex-col gap-3 border-t border-border bg-surface-1 px-6 py-5'>
            <ApplyButton study={study} locale={locale} />
          </div>
        </aside>
      </div>
    </div>
  );
}
