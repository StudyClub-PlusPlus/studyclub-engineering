'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import type { Locale } from '@studyclub/types';
import { Button } from '@studyclub/ui';
import { MessageSquare } from 'lucide-react';

import { FeedbackDialog } from './FeedbackDialog';
import { getUser } from '@/features/auth/auth';
import { canUseMemberFeatures, memberEntryPath } from '@/features/profile-fields/access';

export function StudyFeedbackButton({ locale }: { locale: Locale }) {
  const router = useRouter();
  const [accountId, setAccountId] = useState<number | null>(null);
  const label = locale === 'en' ? 'Give feedback' : '개선 의견 남기기';

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('feedback') !== 'idea') return;
    const user = getUser();
    if (!canUseMemberFeatures(user)) return;

    // 로그인에서 돌아온 뒤 한 번만 연다. 검색 조건과 선택한 회차는 그대로 둔다.
    url.searchParams.delete('feedback');
    window.history.replaceState(null, '', url);
    setAccountId(user.id);
  }, []);

  function openFeedback() {
    const user = getUser();
    const url = new URL(window.location.href);
    url.searchParams.set('feedback', 'idea');
    const entry = memberEntryPath(user, locale, url.pathname + url.search + url.hash);
    if (user && !entry) {
      setAccountId(user.id);
      return;
    }
    router.push(entry ?? `/${locale}/login`);
  }

  return (
    <>
      <Button
        type='button'
        aria-label={label}
        className='shrink-0'
        size='sm'
        variant='secondary'
        leadingIcon={<MessageSquare size={15} />}
        onClick={openFeedback}
      >
        {locale === 'en' ? label : <span>개선 의견<span className='hidden sm:inline'> 남기기</span></span>}
      </Button>
      {accountId !== null && (
        <FeedbackDialog open accountId={accountId} initialType='IDEA' dialogTitle={label} onClose={() => setAccountId(null)} />
      )}
    </>
  );
}
