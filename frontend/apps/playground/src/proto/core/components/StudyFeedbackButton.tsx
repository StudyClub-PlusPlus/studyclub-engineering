'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { FeedbackDialog } from '@core/components/Feedback';
import { currentMemberEntry } from '@core/lib/auth';
import type { Locale } from '@core/lib/content';
import { Button } from '@studyclub/ui';
import { MessageSquare } from 'lucide-react';

import { ScreenSpecRegistrar } from '@/proto/annotate/AnnotateProvider';
import { STUDY_FEEDBACK_SPEC } from '@/proto/specs/study-feedback';

export function StudyFeedbackButton({ locale }: { locale: Locale }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('feedback') !== 'idea') return;
    const entry = currentMemberEntry(locale);
    if (entry) {
      router.replace(entry);
      return;
    }
    setOpen(true);
    url.searchParams.delete('feedback');
    window.history.replaceState(window.history.state, '', url);
  }, [locale, router]);

  function showFeedback() {
    const entry = currentMemberEntry(locale, ['feedback', 'idea']);
    if (entry) {
      router.push(entry);
      return;
    }
    setOpen(true);
  }

  const label = locale === 'en' ? 'Give feedback' : '개선 의견 남기기';
  return (
    <>
      <ScreenSpecRegistrar spec={STUDY_FEEDBACK_SPEC} />
      <Button
        data-anno='study-feedback:1'
        aria-label={label}
        className='shrink-0'
        size='sm'
        variant='secondary'
        leadingIcon={<MessageSquare size={15} />}
        onClick={showFeedback}
      >
        {locale === 'en' ? label : (
          <span>개선 의견<span className='hidden sm:inline'> 남기기</span></span>
        )}
      </Button>
      {open && <FeedbackDialog open initialType='idea' dialogTitle={label} onClose={() => setOpen(false)} />}
    </>
  );
}
