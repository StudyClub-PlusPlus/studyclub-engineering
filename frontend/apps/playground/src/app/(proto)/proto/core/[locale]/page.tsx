import Link from 'next/link';


import { EventCard } from '@core/components/EventCard';
import { FeaturedStudies } from '@core/components/FeaturedStudies';
import { JoinCta } from '@core/components/JoinCta';
import { Marquee } from '@core/components/Marquee';
import { PAST_STUDIES, VOICES } from '@core/lib/community-voices';
import { getStudies, getEvents, getOperatorMap, getSite, type Locale } from '@core/lib/content';
import { m, t } from '@core/lib/i18n';
import { ButtonLink } from '@studyclub/ui';
import { ArrowRight } from 'lucide-react';

export default async function Landing({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  const [studies, events, leads, site] = await Promise.all([
    getStudies(),
    getEvents(),
    getOperatorMap(),
    getSite(),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const homeEvents = events
    .filter((e) => e.datePrecision !== 'year')
    .sort((a, b) => {
      const aPast = a.date.slice(0, 10) < today;
      const bPast = b.date.slice(0, 10) < today;
      if (aPast !== bPast) return aPast ? 1 : -1;
      return aPast ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date);
    })
    .slice(0, 4);
  const uniqueStudyCount = new Set(studies.map((s) => (s.program?.id ? `program:${s.program.id}` : s.id))).size;

  const stats = [
    { k: `${site.community.member_count.toLocaleString()}+`, v: t({ ko: '커뮤니티 멤버', en: 'Members' }, locale) },
    { k: `${uniqueStudyCount}`, v: t({ ko: '누적 스터디', en: 'Total studies' }, locale) },
    { k: '2024', v: t({ ko: '실리콘밸리에서 시작', en: 'Started in Silicon Valley' }, locale) },
  ];

  return (
    <div className='mx-auto max-w-6xl px-6'>
      {/* Hero */}
      <section className='relative py-16 sm:py-24'>
        <div className='hero-glow' />
        <div className='inline-flex items-center gap-2 rounded-full border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-1 type-label-sm text-[var(--color-fg-muted)] shadow-sm'>
          <span className='h-1.5 w-1.5 rounded-full' style={{ background: 'var(--color-brand)' }} />
          {m('hero.eyebrow', locale)}
        </div>
        <h1 className='mt-5 max-w-3xl whitespace-pre-line type-display-lg'>
          {m('hero.title', locale)}
        </h1>
        <p className='mt-5 max-w-2xl type-body-lg text-[var(--color-fg-muted)] type-prose'>
          {m('hero.subtitle', locale)}
        </p>
        <div className='mt-8 flex flex-wrap items-center gap-3'>
          <ButtonLink
            size='lg'
            href={site.discord_invite}
            target='_blank'
            rel='noreferrer'
          >
            {m('hero.cta', locale)}
            <ArrowRight size={20} aria-hidden='true' />
          </ButtonLink>
          <ButtonLink
            linkAs={Link}
            variant='secondary'
            size='lg'
            href={`/proto/core/${locale}/studies`}
          >
            {m('hero.cta_studies', locale)}
          </ButtonLink>
        </div>

        {/* Stats */}
        <div className='mt-12 flex flex-wrap gap-8'>
          {stats.map((s) => (
            <div key={s.v}>
              <div className='type-headline-md'>{s.k}</div>
              <div className='mt-0.5 type-body-sm text-[var(--color-fg-muted)]'>{s.v}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 지금까지 열린 스터디 — 흐르는 띠 */}
      <section className='-mx-6 pb-14'>
        <p className='mb-4 px-6 type-label-lg text-[var(--color-fg-muted)]'>
          {t({ ko: '지금까지 함께 공부한 주제들', en: "Topics we've studied together" }, locale)}
        </p>
        <Marquee label={t({ ko: '지난 스터디 목록', en: 'Past studies' }, locale)} seconds={60}>
          {PAST_STUDIES.map((name) => (
            <span
              key={name}
              className='whitespace-nowrap rounded-full border border-[var(--color-border)] bg-[var(--color-bg)] px-4 py-2 type-label-lg text-[var(--color-fg)]'
            >
              {name}
            </span>
          ))}
        </Marquee>
      </section>

      {/* Featured studies (MSW 반응형) */}
      <FeaturedStudies locale={locale} leads={leads} />

      {/* 함께한 사람들의 이야기 — 실제 후기(이름 대신 직군·도시) */}
      <section className='-mx-6 pb-14'>
        <div className='px-6'>
          <SectionHead
            title={t({ ko: '함께한 사람들의 이야기', en: 'What members say' }, locale)}
            subtitle={t(
              { ko: '미국·캐나다·한국에서 같이 공부한 크루들이 남긴 후기입니다.', en: 'Reviews from crew across the US, Canada, and Korea.' },
              locale,
            )}
          />
        </div>
        <Marquee label={t({ ko: '회원 후기', en: 'Member reviews' }, locale)} seconds={80}>
          {VOICES.map((v, i) => (
            <figure key={i} className='card flex w-80 shrink-0 flex-col justify-between gap-4 p-5'>
              <blockquote className='type-body-sm text-[var(--color-fg)]'>“{t(v.quote, locale)}”</blockquote>
              <figcaption className='type-label-sm text-[var(--color-fg-muted)]'>
                {v.who ? `${t(v.who, locale)} · ` : ''}
                {t(v.from, locale)}
              </figcaption>
            </figure>
          ))}
        </Marquee>
      </section>

      {/* Upcoming events */}
      {homeEvents.length > 0 && (
        <section className='pb-14'>
          <SectionHead
            title={m('events.title', locale)}
            subtitle={m('events.subtitle', locale)}
            href={`/proto/core/${locale}/events`}
            more={t({ ko: '전체 보기', en: 'View all' }, locale)}
          />
          <div className='card divide-y divide-[var(--color-border)] overflow-hidden p-0'>
            {homeEvents.map((e) => (
              <EventCard key={e.id} event={e} locale={locale} />
            ))}
          </div>
        </section>
      )}

      <section className='pb-4'>
        <JoinCta locale={locale} discordUrl={site.discord_invite} />
      </section>
    </div>
  );
}

function SectionHead({
  title,
  subtitle,
  href,
  more,
}: {
  title: string;
  subtitle?: string;
  href?: string;
  more?: string;
}) {
  return (
    <div className='mb-5 flex items-end justify-between gap-4'>
      <div>
        <h2 className='type-title-lg'>{title}</h2>
        {subtitle && <p className='mt-1 type-body-sm text-[var(--color-fg-muted)]'>{subtitle}</p>}
      </div>
      {href && (
        <ButtonLink linkAs={Link} variant='tertiary' href={href} className='shrink-0'>
          {more} →
        </ButtonLink>
      )}
    </div>
  );
}
