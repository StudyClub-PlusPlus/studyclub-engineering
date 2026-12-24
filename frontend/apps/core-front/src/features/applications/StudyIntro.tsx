'use client';

import { useState } from 'react';

import type { Locale } from '@studyclub/types';
import { Button } from '@studyclub/ui';
import { ChevronDown, ChevronUp } from 'lucide-react';

import { MarkdownLite } from '@/features/applications/ApplicationFormUi';
import { m } from '@/lib/i18n';

/** 신청 폼의 스터디 소개 — 상세에서 이미 읽고 온 글이라 접어 둔다 */
export function StudyIntro({ detail, locale }: { detail: string; locale: Locale }) {
  const [open, setOpen] = useState(false);

  return (
    <div className='mt-4 border-t border-border pt-3'>
      <Button
        variant='tertiary'
        size='sm'
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        trailingIcon={open ? <ChevronUp /> : <ChevronDown />}
      >
        {m('common.about_study', locale)}
      </Button>
      {open && <MarkdownLite text={detail.trim()} className='mt-2 type-body-sm text-fg' />}
    </div>
  );
}
