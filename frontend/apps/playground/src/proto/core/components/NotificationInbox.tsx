'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { NotificationEmpty, NotificationList } from '@core/components/NotificationList';
import { useNotifications } from '@core/components/NotificationsProvider';
import type { Locale } from '@core/lib/content';
import { loadInboxView, notificationInboxViewKey, NOTIFICATION_PAGE_SIZE, saveInboxView, type NotificationInboxView } from '@core/lib/notification-inbox-view';
import { filterNotifications, NOTIFICATION_FILTER_LABELS, type NotificationFilter } from '@core/lib/notifications';
import { Button, ButtonLink, Segmented, Select } from '@studyclub/ui';
import { ArrowLeft, CheckCheck } from 'lucide-react';

export function NotificationInbox({ locale }: { locale: Locale }) {
  const { accountId } = useNotifications();
  return <InboxContent key={`${accountId}:${locale}`} accountId={accountId} locale={locale} />;
}

function InboxContent({ accountId, locale }: { accountId: number | null; locale: Locale }) {
  const { rows, ready, signedIn, filters, selectedId, markAllRead, markingAll, bulkError } = useNotifications();
  const storageKey = accountId === null ? null : notificationInboxViewKey(accountId, locale);
  const [saved] = useState(() => loadInboxView(storageKey, filters));
  const [read, setRead] = useState<NotificationInboxView['read']>(saved.read);
  const [kind, setKind] = useState<NotificationFilter | 'all'>(saved.kind);
  const [limit, setLimit] = useState(saved.limit);
  // 계정과 언어별로 마운트한 동안 각 필터에서 펼친 범위만 기억한다. 알림 내용은 매번 최신 목록에서 가져온다.
  const limits = useRef(new Map<string, number>());
  const previousFilters = useRef(filters);
  const [restored, setRestored] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const activeKind = kind === 'all' || filters.includes(kind) ? kind : 'all';
  const filtered = filterNotifications(rows, read === 'unread', activeKind, selectedId);
  const unread = rows.filter((row) => !row.readAt).length;
  // 복귀 중 앞쪽에 새 알림이 들어왔어도 보던 행까지 먼저 표시한 뒤 위치를 복원한다.
  const anchorIndex = !restored && saved.anchor ? filtered.findIndex((row) => row.id === saved.anchor?.id) : -1;
  const renderLimit = Math.max(limit, Math.ceil((anchorIndex + 1) / NOTIFICATION_PAGE_SIZE) * NOTIFICATION_PAGE_SIZE);
  const hasMore = renderLimit < filtered.length;

  function rememberPosition() {
    const anchor = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-notification-id]') ?? []).find((row) => row.getBoundingClientRect().bottom > 0);
    saveInboxView(storageKey, {
      read, kind: activeKind, limit: renderLimit, scrollY: window.scrollY,
      ...(anchor ? { anchor: { id: anchor.dataset.notificationId!, top: anchor.getBoundingClientRect().top } } : {}),
    });
  }

  function changeFilters(nextRead: typeof read, nextKind: typeof kind) {
    window.scrollTo({ top: 0, behavior: 'instant' });
    limits.current.set(`${read}/${activeKind}`, renderLimit);
    const nextLimit = limits.current.get(`${nextRead}/${nextKind}`) ?? NOTIFICATION_PAGE_SIZE;
    setRead(nextRead);
    setKind(nextKind);
    setLimit(nextLimit);
    saveInboxView(storageKey, { read: nextRead, kind: nextKind, limit: nextLimit, scrollY: 0 });
  }

  useEffect(() => {
    if (!ready || !signedIn || restored) return;
    // Next의 경로 전환 스크롤 처리가 끝난 뒤 복원한다. 저장된 행이 사라졌으면 가까운 위치로 간다.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const anchor = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-notification-id]') ?? []).find((row) => row.dataset.notificationId === saved.anchor?.id);
        const top = anchor && saved.anchor ? window.scrollY + anchor.getBoundingClientRect().top - saved.anchor.top : saved.scrollY;
        window.scrollTo({ top: Math.max(0, top), behavior: 'instant' });
        setLimit(renderLimit);
        setRestored(true);
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, signedIn, restored, saved, renderLimit]);
  useEffect(() => {
    if (previousFilters.current !== filters) {
      previousFilters.current = filters;
      limits.current.clear();
      setRestored(true);
      window.scrollTo({ top: 0, behavior: 'instant' });
      setKind('all');
      setLimit(NOTIFICATION_PAGE_SIZE);
      saveInboxView(storageKey, { read, kind: 'all', limit: NOTIFICATION_PAGE_SIZE, scrollY: 0 });
    }
  }, [filters, read, storageKey]);
  useEffect(() => {
    if (!restored || !hasMore || !moreRef.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        observer.disconnect();
        setLimit((n) => n + NOTIFICATION_PAGE_SIZE);
      }
    }, { rootMargin: '160px' });
    observer.observe(moreRef.current);
    return () => observer.disconnect();
  }, [restored, hasMore, limit, kind, read]);

  return (
    <div className='mx-auto w-full max-w-3xl px-4 pb-16 pt-8 sm:px-6 sm:pt-10'>
      <Link href={`/proto/core/${locale}/my`} className='inline-flex items-center gap-1.5 type-label-lg text-fg-muted hover:text-brand'><ArrowLeft size={16} />{locale === 'ko' ? '마이페이지' : 'My page'}</Link>
      <div className='mb-7 mt-5' data-anno='inbox:3'>
        <div><h1 className='type-headline-lg' tabIndex={-1} data-notification-heading>{locale === 'ko' ? '내 알림함' : 'My notifications'}</h1><p className='mt-2 type-body-sm text-fg-muted'>{locale === 'ko' ? '스터디·클럽과 행사, 내 문의와 계정에 도착한 소식을 확인해 보세요.' : 'Updates from your studies, clubs, events, support requests, and account.'}</p></div>
      </div>
      {!ready ? <p role='status' className='py-16 text-center type-body-sm text-fg-muted'>{locale === 'ko' ? '알림을 불러오고 있어요.' : 'Loading notifications…'}</p> : !signedIn ? <div className='card p-8 text-center'><p className='mb-4'>{locale === 'ko' ? '로그인하면 내 알림을 볼 수 있어요.' : 'Log in to view your notifications.'}</p><ButtonLink linkAs={Link} href={`/proto/core/${locale}/login`}>{locale === 'ko' ? '로그인' : 'Log in'}</ButtonLink></div> : <>
        {markingAll && <p role='status' className='mb-3 type-body-sm text-fg-muted'>{locale === 'ko' ? '읽음 처리 중이에요.' : 'Marking notifications as read…'}</p>}
        {bulkError && <p role='alert' className='mb-3 type-body-sm text-danger-fg'>{bulkError}</p>}
        <div data-anno='inbox:3-1' className='mb-4 flex flex-wrap items-center justify-between gap-3'>
          <Segmented aria-label={locale === 'ko' ? '알림 읽음 상태' : 'Read status'} value={read} onChange={(v) => changeFilters(v, activeKind)} options={[
            { value: 'all', label: locale === 'ko' ? '전체' : 'All' },
            { value: 'unread', label: locale === 'ko' ? `안 읽음 ${unread}` : `Unread ${unread}` },
          ]} />
          <div className='w-40'><Select aria-label={locale === 'ko' ? '알림 종류' : 'Notification type'} value={activeKind} onChange={(e) => changeFilters(read, e.target.value as typeof kind)}>
            <option value='all'>{locale === 'ko' ? '전체 종류' : 'All types'}</option>
            {filters.map((value) => <option key={value} value={value}>{NOTIFICATION_FILTER_LABELS[value][locale]}</option>)}
          </Select></div>
        </div>
        <div className='mb-3 flex items-center justify-between gap-3'>
          <div className='flex min-w-0 flex-col gap-1 type-label-sm text-fg-muted sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-2' aria-live='polite'>
            <span>{locale === 'ko' ? `${filtered.length}개의 알림` : `${filtered.length} notifications`}</span>
            <span aria-hidden='true' className='hidden sm:inline'>·</span>
            <span>{locale === 'ko' ? '최근 90일 · 최신순' : 'Last 90 days · Newest first'}</span>
          </div>
          <Button data-anno='inbox:3-2' variant='tertiary' size='sm' className='shrink-0' leadingIcon={<CheckCheck size={16} />} disabled={unread === 0} loading={markingAll} onClick={() => void markAllRead()}>{locale === 'ko' ? '모두 읽음' : 'Mark all as read'}</Button>
        </div>
        <div ref={listRef} data-anno='inbox:4' className='overflow-hidden rounded-card border border-border bg-surface-raised'>
          {filtered.length ? <NotificationList rows={filtered.slice(0, renderLimit)} locale={locale} onSelect={rememberPosition} /> : <NotificationEmpty locale={locale} filtered={read !== 'all' || activeKind !== 'all'} />}
        </div>
        {hasMore && <div ref={moreRef} className='mt-4 text-center'><Button variant='tertiary' onClick={() => setLimit((n) => n + NOTIFICATION_PAGE_SIZE)}>{locale === 'ko' ? '알림 더 보기' : 'Load more'}</Button></div>}
      </>}
    </div>
  );
}
