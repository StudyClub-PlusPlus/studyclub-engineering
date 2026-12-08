'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';

import type { Locale } from '@studyclub/types';
import { Button, Segmented, Select } from '@studyclub/ui';
import { ArrowLeft, CheckCheck } from 'lucide-react';


import { CATEGORY_LABELS } from '../copy';
import {
  useMarkAllNotificationsRead,
  useNotificationsInfinite,
  useRefreshNotifications,
  useUnreadNotificationCount,
} from '../queries';
import { notificationErrorCode } from '../repository';
import type { NotificationCategory, NotificationItem } from '../schemas';
import { NotificationContentModal } from './NotificationContentModal';
import { NotificationEmpty, NotificationList } from './NotificationList';
import { useOnboardedAccount } from '@/features/feedback/useOnboardedAccount';

type ReadFilter = 'all' | 'unread';

/**
 * 내 알림함 (`/my/notifications`). 서버가 정한 순서 · 20건 커서 · 종류 필터 목록(`availableCategories`) · 전체 건수를
 * 그대로 쓴다. 필터를 바꾸면 커서 없이 첫 페이지부터 다시 읽는다.
 */
export function NotificationInbox() {
  const params = useParams();
  const locale = ((params?.locale as string) ?? 'ko') as Locale;
  const accountId = useOnboardedAccount(locale, `/${locale}/my/notifications`) ?? null;
  // 계정이 바뀌면 필터 · 진행 중인 모두 읽음을 모두 버린다
  return <InboxContent key={`${accountId}:${locale}`} accountId={accountId} locale={locale} />;
}

function InboxContent({ accountId, locale }: { accountId: number | null; locale: Locale }) {
  const ko = locale === 'ko';
  const [read, setRead] = useState<ReadFilter>('all');
  const [category, setCategory] = useState<NotificationCategory | null>(null);
  const [selected, setSelected] = useState<NotificationItem | null>(null);
  const [bulkError, setBulkError] = useState('');
  // 모두 읽음 한 번의 시도 = 키 하나. 실패 뒤 다시 누르면 같은 키로 재시도한다
  const bulkKey = useRef<string | null>(null);
  const moreRef = useRef<HTMLDivElement>(null);

  const inbox = useNotificationsInfinite(accountId, read === 'unread', category);
  const count = useUnreadNotificationCount(accountId);
  const markAll = useMarkAllNotificationsRead(accountId);
  const refresh = useRefreshNotifications(accountId);

  const firstPage = inbox.data?.pages[0];
  const available = count.data?.availableCategories ?? firstPage?.availableCategories ?? null;
  const unread = count.data?.unreadCount ?? firstPage?.unreadCount ?? 0;
  const canMarkAll = count.data?.canMarkAllRead ?? firstPage?.canMarkAllRead ?? false;
  const totalCount = firstPage?.totalCount ?? 0;

  // 같은 알림이 두 페이지에 걸쳐 오지 않지만, 혹시 겹치면 앞의 것만 그린다. 안 읽음 필터에서 읽은 줄은 빼되,
  // 지금 팝업으로 보고 있는 줄은 팝업을 닫을 때까지 남긴다
  const items = useMemo(() => {
    const seen = new Set<number>();
    const rows: NotificationItem[] = [];
    for (const page of inbox.data?.pages ?? []) {
      for (const item of page.items) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        if (read === 'unread' && item.readAt && item.id !== selected?.id) continue;
        rows.push(item);
      }
    }
    return rows;
  }, [inbox.data, read, selected]);

  // 알림함에 들어올 때 개수 · 목록을 새로 읽는다
  useEffect(() => {
    refresh();
    // 들어올 때 한 번
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId]);

  // 캡틴 권한이 풀려 운영 필터가 사라지면 「전체 종류」로 돌리고, 진행 중이던 모두 읽음은 버린다
  useEffect(() => {
    if (!available) return;
    if (category && !available.includes(category)) {
      setCategory(null);
      bulkKey.current = null;
      setBulkError('');
    }
  }, [available, category]);

  // 서버가 거절한 경우: 종류 권한이 없으면 필터를 되돌리고, 오래된 커서면 첫 페이지부터
  useEffect(() => {
    if (!inbox.isError) return;
    const code = notificationErrorCode(inbox.error);
    if (code === 'NOTIFICATION_CATEGORY_NOT_ALLOWED') {
      setCategory(null);
      count.refetch();
    } else if (code === 'NOTIFICATION_SNAPSHOT_EXPIRED') {
      void inbox.refetch();
    }
    // 오류가 바뀔 때만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inbox.isError, inbox.error]);

  // 목록 끝에 닿으면 다음 20건
  useEffect(() => {
    const node = moreRef.current;
    if (!node || !inbox.hasNextPage || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !inbox.isFetchingNextPage) void inbox.fetchNextPage();
      },
      { rootMargin: '160px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [inbox, inbox.hasNextPage, inbox.isFetchingNextPage]);

  function changeFilters(nextRead: ReadFilter, nextCategory: NotificationCategory | null) {
    window.scrollTo({ top: 0, behavior: 'instant' });
    setRead(nextRead);
    setCategory(nextCategory);
  }

  function markAllRead() {
    if (markAll.isPending) return;
    bulkKey.current ??= crypto.randomUUID();
    setBulkError('');
    markAll.mutate(bulkKey.current, {
      onSuccess: () => {
        bulkKey.current = null;
      },
      onError: (error) => {
        if (notificationErrorCode(error) === 'NOTIFICATION_READ_ALL_SCOPE_CHANGED') {
          // 권한 범위가 바뀌었다 — 키를 버리고 새 범위의 개수를 읽는다. 버튼은 새 범위로 다시 켜진다
          bulkKey.current = null;
          void count.refetch();
          return;
        }
        setBulkError(
          ko ? '읽음 상태를 저장하지 못했어요. 다시 시도해 주세요.' : 'Could not save read status. Try again.',
        );
      },
    });
  }

  const filtered = read !== 'all' || category !== null;

  return (
    <div className='mx-auto w-full max-w-3xl px-4 pb-16 pt-8 sm:px-6 sm:pt-10'>
      <Link href={`/${locale}/my`} className='inline-flex items-center gap-1.5 type-label-lg text-fg-muted hover:text-brand'>
        <ArrowLeft size={16} />
        {ko ? '마이페이지' : 'My page'}
      </Link>
      <div className='mb-7 mt-5'>
        <h1 className='type-headline-lg' tabIndex={-1}>
          {ko ? '내 알림함' : 'My notifications'}
        </h1>
        <p className='mt-2 type-body-sm text-fg-muted'>
          {ko
            ? '스터디·클럽과 행사, 내 문의와 계정에 도착한 소식을 확인해 보세요.'
            : 'Updates from your studies, clubs, events, support requests, and account.'}
        </p>
      </div>

      {accountId === null ? (
        <p role='status' className='py-16 text-center type-body-sm text-fg-muted'>
          {ko ? '알림을 불러오고 있어요.' : 'Loading notifications…'}
        </p>
      ) : (
        <>
          {markAll.isPending && (
            <p role='status' className='mb-3 type-body-sm text-fg-muted'>
              {ko ? '읽음 처리 중이에요.' : 'Marking notifications as read…'}
            </p>
          )}
          {bulkError && (
            <p role='alert' className='mb-3 type-body-sm text-danger-fg'>
              {bulkError}
            </p>
          )}
          <div className='mb-4 flex flex-wrap items-center justify-between gap-3'>
            <Segmented
              aria-label={ko ? '알림 읽음 상태' : 'Read status'}
              value={read}
              onChange={(value) => changeFilters(value as ReadFilter, category)}
              options={[
                { value: 'all', label: ko ? '전체' : 'All' },
                { value: 'unread', label: ko ? `안 읽음 ${unread}` : `Unread ${unread}` },
              ]}
            />
            <div className='w-44'>
              <Select
                aria-label={ko ? '알림 종류' : 'Notification type'}
                value={category ?? 'all'}
                onChange={(e) =>
                  changeFilters(read, e.target.value === 'all' ? null : (e.target.value as NotificationCategory))
                }
              >
                <option value='all'>{ko ? '전체 종류' : 'All types'}</option>
                {(available ?? []).map((value) => (
                  <option key={value} value={value}>
                    {CATEGORY_LABELS[value][locale]}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className='mb-3 flex items-center justify-between gap-3'>
            <div className='flex min-w-0 flex-col gap-1 type-label-sm text-fg-muted sm:flex-row sm:items-center sm:gap-x-2' aria-live='polite'>
              <span>{ko ? `${totalCount}개의 알림` : `${totalCount} notifications`}</span>
              <span aria-hidden='true' className='hidden sm:inline'>
                ·
              </span>
              <span>{ko ? '최근 90일 · 최신순' : 'Last 90 days · Newest first'}</span>
            </div>
            <Button
              variant='tertiary'
              size='sm'
              className='shrink-0'
              leadingIcon={<CheckCheck size={16} />}
              disabled={!canMarkAll || markAll.isPending}
              loading={markAll.isPending}
              onClick={markAllRead}
            >
              {ko ? '모두 읽음' : 'Mark all as read'}
            </Button>
          </div>
          <div className='overflow-hidden rounded-card border border-border bg-surface-raised'>
            {inbox.isPending ? (
              <p role='status' className='py-16 text-center type-body-sm text-fg-muted'>
                {ko ? '알림을 불러오고 있어요.' : 'Loading notifications…'}
              </p>
            ) : inbox.isError && !inbox.data ? (
              <div role='alert' className='flex flex-col items-center gap-3 py-14 text-center'>
                <p className='type-body-sm text-danger-fg'>
                  {ko ? '알림을 불러오지 못했어요.' : 'Could not load notifications.'}
                </p>
                <Button variant='secondary' size='sm' onClick={() => void inbox.refetch()}>
                  {ko ? '다시 시도' : 'Try again'}
                </Button>
              </div>
            ) : items.length ? (
              <NotificationList items={items} locale={locale} onOpenContent={setSelected} />
            ) : (
              <NotificationEmpty locale={locale} filtered={filtered} />
            )}
          </div>
          {inbox.hasNextPage && (
            <div ref={moreRef} className='mt-4 text-center'>
              <Button
                variant='tertiary'
                loading={inbox.isFetchingNextPage}
                disabled={inbox.isFetchingNextPage}
                onClick={() => void inbox.fetchNextPage()}
              >
                {ko ? '알림 더 보기' : 'Load more'}
              </Button>
            </div>
          )}
          {inbox.isFetchNextPageError && (
            <p role='alert' className='mt-3 text-center type-body-sm text-danger-fg'>
              {ko ? '다음 알림을 불러오지 못했어요. 「알림 더 보기」를 다시 눌러 주세요.' : 'Could not load more. Select Load more to retry.'}
            </p>
          )}
        </>
      )}
      <NotificationContentModal accountId={accountId} item={selected} locale={locale} onClose={() => setSelected(null)} />
    </div>
  );
}
