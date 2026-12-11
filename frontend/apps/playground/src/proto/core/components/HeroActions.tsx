'use client';

import Link from 'next/link';

import type { Locale } from '@core/lib/content';
import { m } from '@core/lib/i18n';
import { useDiscordLinked } from '@core/lib/use-discord-linked';
import { ButtonLink } from '@studyclub/ui';
import { ArrowRight } from 'lucide-react';

/**
 * 홈 히어로 버튼. 디스코드에 연결된 회원에게는 「지금 합류하기」를 빼고 「스터디 둘러보기」를 주요 버튼으로 올린다 —
 * 이미 합류한 사람의 다음 할 일은 스터디 찾기다.
 */
export function HeroActions({ locale, discordUrl }: { locale: Locale; discordUrl: string }) {
  const linked = useDiscordLinked();
  return (
    <div className='mt-8 flex flex-wrap items-center gap-3'>
      {!linked && (
        <ButtonLink size='lg' href={discordUrl} target='_blank' rel='noreferrer'>
          {m('hero.cta', locale)}
          <ArrowRight size={20} aria-hidden='true' />
        </ButtonLink>
      )}
      <ButtonLink linkAs={Link} variant={linked ? 'primary' : 'secondary'} size='lg' href={`/proto/core/${locale}/studies`}>
        {m('hero.cta_studies', locale)}
        {linked && <ArrowRight size={20} aria-hidden='true' />}
      </ButtonLink>
    </div>
  );
}

/** 디스코드에 연결되지 않은 사람에게만 보인다 — 헤더 「디스코드 합류」 · 하단 합류 배너. */
export function UnlinkedOnly({ children }: { children: React.ReactNode }) {
  return useDiscordLinked() ? null : <>{children}</>;
}
