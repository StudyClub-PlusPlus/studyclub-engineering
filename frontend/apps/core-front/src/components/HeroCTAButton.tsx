'use client';

import Link from 'next/link';

import { ArrowRight } from 'lucide-react';

import { useDiscordLinked } from '@/features/profile/use-discord-linked';
import { track } from '@/lib/analytics';

export function HeroCTADiscordLink({ children, ...props }: React.ComponentProps<'a'>) {
  return (
    <a
      {...props}
      onClick={(e) => {
        track({ name: 'Hero CTA Clicked', props: { cta_type: 'discord' } });
        props.onClick?.(e);
      }}
    >
      {children}
    </a>
  );
}

export function HeroCTAStudiesLink({ children, href, onClick, ...props }: React.ComponentProps<typeof Link>) {
  return (
    <Link
      href={href}
      {...props}
      onClick={(e) => {
        track({ name: 'Hero CTA Clicked', props: { cta_type: 'studies' } });
        onClick?.(e);
      }}
    >
      {children}
    </Link>
  );
}

/**
 * 홈 히어로 버튼 둘. 디스코드에 연결된 회원에게는 「지금 합류하기」를 빼고 「스터디 둘러보기」를 주요 버튼 모양으로 올린다 —
 * 이미 합류한 사람의 다음 할 일은 스터디 찾기다 (ST-006 PRD 비고).
 */
export function HeroActions({
  discordHref,
  studiesHref,
  discordLabel,
  studiesLabel,
}: {
  discordHref: string;
  studiesHref: string;
  discordLabel: string;
  studiesLabel: string;
}) {
  const linked = useDiscordLinked();
  const primary =
    'group inline-flex items-center gap-2 rounded-full px-6 py-3 type-label-lg text-white shadow-sm transition-transform hover:scale-[1.02]';
  return (
    <div className='mt-8 flex flex-wrap items-center gap-3'>
      {!linked && (
        <HeroCTADiscordLink href={discordHref} target='_blank' rel='noreferrer' className={primary} style={{ background: 'var(--color-brand)' }}>
          {discordLabel}
          <ArrowRight size={17} className='transition-transform group-hover:translate-x-0.5' />
        </HeroCTADiscordLink>
      )}
      <HeroCTAStudiesLink
        href={studiesHref}
        className={
          linked
            ? primary
            : 'rounded-full border border-[var(--color-border)] bg-[var(--color-bg)] px-6 py-3 type-label-lg shadow-sm transition-colors hover:border-[var(--color-border-interactive)] hover:bg-[var(--color-surface-2)]'
        }
        style={linked ? { background: 'var(--color-brand)' } : undefined}
      >
        {studiesLabel}
        {linked && <ArrowRight size={17} className='transition-transform group-hover:translate-x-0.5' />}
      </HeroCTAStudiesLink>
    </div>
  );
}

/** 디스코드에 연결되지 않은 사람에게만 보인다 — 머리 「디스코드 합류」 · 하단 합류 배너. */
export function UnlinkedOnly({ children }: { children: React.ReactNode }) {
  return useDiscordLinked() ? null : <>{children}</>;
}
