import Image from 'next/image';
import Link from 'next/link';

import { UnlinkedOnly } from '@core/components/HeroActions';
import { MyStudiesLink } from '@core/components/MyStudiesLink';
import { NavAuth } from '@core/components/NavAuth';
import { MobileNavLinks, NavLinks } from '@core/components/NavLinks';
import { NotificationBell } from '@core/components/NotificationBell';
import type { Locale } from '@core/lib/content';
import { m } from '@core/lib/i18n';
import { ButtonLink } from '@studyclub/ui';

export function SiteHeader({
  locale,
  discordUrl,
  mentoringUrl,
}: {
  locale: Locale;
  discordUrl: string;
  mentoringUrl?: string;
}) {
  const other: Locale = locale === 'ko' ? 'en' : 'ko';
  const links = [
    { href: `/proto/core/${locale}/studies`, label: m('nav.studies', locale) },
    { href: `/proto/core/${locale}/events`, label: m('nav.events', locale) },
    { href: `/proto/core/${locale}/guide`, label: m('nav.guide', locale) },
    { href: `/proto/core/${locale}/notices`, label: m('nav.notices', locale) },
    { href: `/proto/core/${locale}/about`, label: m('nav.about', locale) },
  ];

  return (
    <header className='sticky top-0 z-30 border-b border-(--color-border) bg-[color-mix(in_srgb,var(--color-bg)_82%,transparent)] backdrop-blur-md'>
      <div className='mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:gap-5 sm:px-6'>
        <Link href={`/proto/core/${locale}`} className='flex shrink-0 items-center gap-2 type-title-md'>
          <Image src='/logo-mark.png' alt='' width={28} height={28} className='h-7 w-7' />
          <span>
            Study<span className='text-logo-accent'>Club</span>
          </span>
        </Link>

        <NavLinks
          links={links}
          mentoring={mentoringUrl ? { href: mentoringUrl, label: m('nav.mentoring', locale) } : undefined}
        />

        <div className='ml-auto flex shrink-0 items-center gap-1 sm:gap-2'>
          <Link
            href={`/proto/core/${other}`}
            className='rounded-full px-2 py-1 type-label-sm text-(--color-fg-muted) transition-colors hover:bg-(--color-surface-subtle) hover:text-(--color-fg)'
          >
            {other.toUpperCase()}
          </Link>
          <UnlinkedOnly>
            <ButtonLink
              variant='tertiary'
              href={discordUrl}
              target='_blank'
              rel='noreferrer'
              className='hidden sm:inline-flex'
            >
              {m('nav.join', locale)}
            </ButtonLink>
          </UnlinkedOnly>
          <MyStudiesLink locale={locale} />
          <NotificationBell locale={locale} />
          <NavAuth locale={locale} />
          <MobileNavLinks
            links={links}
            mentoring={mentoringUrl ? { href: mentoringUrl, label: m('nav.mentoring', locale) } : undefined}
            label={locale === 'ko' ? '메뉴' : 'Menu'}
            closeLabel={locale === 'ko' ? '메뉴 닫기' : 'Close menu'}
          />
        </div>
      </div>
    </header>
  );
}
