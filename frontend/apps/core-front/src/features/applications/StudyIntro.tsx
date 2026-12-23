'use client';

import { useLayoutEffect, useRef, useState } from 'react';

import type { Locale } from '@studyclub/types';
import { Button } from '@studyclub/ui';

import { MarkdownLite } from '@/features/applications/ApplicationFormUi';
import { m, t } from '@/lib/i18n';

/** 접었을 때 보일 첫 문단. 첫 덩이가 제목뿐이면 그 아래 문단까지 */
function preview(text: string) {
  const blocks = text.split(/\n\s*\n/);
  const headingOnly = blocks[0]!.split('\n').every((line) => /^#{1,6}\s/.test(line));
  return blocks.slice(0, headingOnly ? 2 : 1).join('\n\n');
}

/** 신청 폼의 스터디 소개 — 상세에서 이미 읽고 온 글이라 접어 둔다 */
export function StudyIntro({ detail, locale }: { detail: string; locale: Locale }) {
  const [open, setOpen] = useState(false);
  const [clipped, setClipped] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const full = detail.trim();
  const short = preview(full);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (body && !open) setClipped(body.scrollHeight > body.clientHeight + 1);
  }, [open, short]);

  return (
    <div className='mt-4 border-t border-border pt-4'>
      <p className='type-label-lg text-fg'>{m('common.about_study', locale)}</p>
      <div ref={bodyRef} className={open ? 'mt-2' : 'mt-2 line-clamp-3'}>
        <MarkdownLite text={open ? full : short} className='type-body-sm text-fg' />
      </div>
      {(short !== full || clipped) && (
        <Button variant='tertiary' size='sm' className='mt-1' aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? t({ ko: '접기', en: 'Show less' }, locale) : t({ ko: '모두 보기', en: 'Show all' }, locale)}
        </Button>
      )}
    </div>
  );
}
