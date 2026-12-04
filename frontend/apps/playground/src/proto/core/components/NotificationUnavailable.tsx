import Link from 'next/link';

import { ButtonLink, Card } from '@studyclub/ui';
import { ArrowLeft, BookOpen, CalendarDays } from 'lucide-react';

/** 알림의 행사·스터디를 더 이상 조회할 수 없을 때 보여 주는 복귀 안내. */
export function NotificationUnavailable({ kind, locale }: { kind: 'event' | 'study'; locale: string }) {
  const en = locale === 'en';
  const event = kind === 'event';
  const Icon = event ? CalendarDays : BookOpen;
  const title = event
    ? en ? 'This event is unavailable' : '행사 정보를 열 수 없어요'
    : en ? 'This study is unavailable' : '스터디 일정을 열 수 없어요';
  const description = event
    ? en ? 'The event may have been removed or is no longer public.' : '행사가 삭제되었거나 공개 상태가 변경되었을 수 있어요.'
    : en ? 'The study may have been removed or your access may have changed.' : '스터디가 삭제되었거나 참여 권한이 변경되었을 수 있어요.';

  return (
    <section data-anno='inbox:7' aria-labelledby='notification-unavailable-title' className='mx-auto w-full max-w-2xl px-4 py-12 sm:px-6 sm:py-20'>
      <Card padding='none' className='px-6 py-10 text-center sm:px-12 sm:py-12'>
        <div aria-hidden='true' className='mx-auto mb-6 flex size-16 items-center justify-center rounded-card bg-primary-light text-brand'>
          <Icon size={28} strokeWidth={1.5} />
        </div>
        <h1 id='notification-unavailable-title' className='type-headline-sm text-fg sm:type-headline-md'>{title}</h1>
        <p className='mx-auto mt-3 max-w-md break-keep type-body-sm text-fg-secondary'>{description}</p>
        <div className='mt-8 flex flex-col justify-center gap-3 sm:flex-row'>
          <ButtonLink linkAs={Link} href={`/proto/core/${locale}/my/notifications`} leadingIcon={<ArrowLeft size={16} />}>
            {en ? 'Back to notifications' : '알림함으로 돌아가기'}
          </ButtonLink>
          <ButtonLink linkAs={Link} variant='secondary' href={`/proto/core/${locale}/${event ? 'events' : 'my/joined'}`}>
            {event ? en ? 'Browse events' : '다른 행사 둘러보기' : en ? 'My study room' : '내 스터디룸 보기'}
          </ButtonLink>
        </div>
      </Card>
      <p className='mt-6 text-center type-body-sm text-fg-muted'>
        {en ? 'Need help? ' : '확인이 필요하신가요? '}
        <Link href={`/proto/core/${locale}/my/feedbacks?write=1`} className='text-brand underline underline-offset-4'>
          {en ? 'Contact us' : '문의하기'}
        </Link>
      </p>
    </section>
  );
}
