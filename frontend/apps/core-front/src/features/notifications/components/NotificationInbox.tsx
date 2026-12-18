'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { Locale } from '@studyclub/types';
import { Button, Segmented, Select } from '@studyclub/ui';
import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCheck } from 'lucide-react';

import { CATEGORY_LABELS } from '../copy';
import { inboxViewKey, loadInboxView, saveInboxView, type InboxView } from '../inbox-view';
import {
  notificationKeys,
  sameCategories,
  useMarkAllNotificationsRead,
  useNotificationsInfinite,
  useUnreadNotificationCount,
} from '../queries';
import { notificationErrorCode } from '../repository';
import type { NotificationCategory, NotificationItem } from '../schemas';
import { useNotificationInboxAccount } from '../use-notification-account';
import { NotificationContentModal } from './NotificationContentModal';
import { NotificationEmpty, NotificationList } from './NotificationList';

type ReadFilter = InboxView['read'];

const BULK_RETRY_MS = 24 * 60 * 60 * 1000;

/**
 * 내 알림함 (`/my/notifications`). 서버가 정한 순서 · 20건 커서 · 종류 필터 목록(`availableCategories`) · 전체 건수를
 * 그대로 쓴다. 같은 계정과 권한에서만 이전 필터의 조회 범위를 재사용한다.
 */
export function NotificationInbox() {
  const params = useParams();
  const locale = ((params?.locale as string) ?? 'ko') as Locale;
  const account = useNotificationInboxAccount(locale, `/${locale}/my/notifications`);
  // 계정이 바뀌면(로그아웃 · 다른 계정 · 401) 필터 · 복원 위치 · 진행 중인 모두 읽음을 모두 버린다
  return <InboxContent key={`${account?.id}:${account?.role}:${locale}`} account={account} locale={locale} />;
}

function InboxContent({ account, locale }: { account: ReturnType<typeof useNotificationInboxAccount>; locale: Locale }) {
  const accountId = account?.id ?? null;
  const ko = locale === 'ko';
  const qc = useQueryClient();
  const storageKey = accountId === null ? null : inboxViewKey(accountId, locale);
  const [saved] = useState(() => loadInboxView(storageKey));
  const [read, setRead] = useState<ReadFilter>(saved.read);
  const [category, setCategory] = useState<NotificationCategory | null>(saved.category);
  // 저장된 위치로 돌아가는 중인가 — 페이지를 다 불러오고 위치를 옮기면 끝난다
  const [restoring, setRestoring] = useState(saved.pages > 1 || saved.scrollY > 0);
  const [selected, setSelected] = useState<NotificationItem | null>(null);
  const [bulkError, setBulkError] = useState('');
  // 모두 읽음 한 번의 시도 = 키 하나. 실패 뒤 다시 누르면 같은 키로 재시도한다
  const bulk = useRef<{ key: string; expiresAt: number; controller: AbortController } | null>(null);
  useEffect(() => () => bulk.current?.controller.abort(), []);
  const listRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const lastCategories = useRef<NotificationCategory[] | null>(null);

  const inbox = useNotificationsInfinite(accountId, read === 'unread', category);
  const count = useUnreadNotificationCount(accountId);
  const markAll = useMarkAllNotificationsRead(accountId);
  const { hasNextPage, isFetching, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = inbox;

  const firstPage = inbox.data?.pages[0];
  const loadedPages = inbox.data?.pages.length ?? 0;
  const available = count.data?.availableCategories ?? firstPage?.availableCategories ?? null;
  const unread = count.data?.unreadCount ?? firstPage?.unreadCount ?? 0;
  const canMarkAll = count.data?.canMarkAllRead ?? firstPage?.canMarkAllRead ?? false;
  const totalCount = firstPage?.totalCount ?? 0;

  // 안 읽음 필터에서 읽은 줄은 빼되, 지금 팝업으로 보고 있는 줄은 팝업을 닫을 때까지 남긴다
  const items = useMemo(() => {
    const seen = new Set<number>();
    const rows: NotificationItem[] = [];
    for (const page of inbox.data?.pages ?? []) {
      for (const item of page.items) {
        if (seen.has(item.id) || (available && !available.includes(item.category))) continue;
        seen.add(item.id);
        if (read === 'unread' && item.readAt && item.id !== selected?.id) continue;
        rows.push(item);
      }
    }
    return rows;
  }, [inbox.data, read, selected, available]);

  const changeFilters = useCallback((nextRead: ReadFilter, nextCategory: NotificationCategory | null) => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    setRestoring(false);
    setRead(nextRead);
    setCategory(nextCategory);
    saveInboxView(storageKey, { read: nextRead, category: nextCategory, pages: 1, scrollY: 0 });
  }, [storageKey]);

  const { reset: resetMarkAll } = markAll;
  const forgetBulk = useCallback(() => {
    // 이전 권한으로 시작한 요청이 늦게 실패해도 재시도 안내가 되살아나지 않게 구독을 끊는다.
    resetMarkAll();
    bulk.current?.controller.abort();
    bulk.current = null;
    setBulkError('');
  }, [resetMarkAll]);

  const resetScope = useCallback(() => {
    if (accountId === null) return;
    forgetBulk();
    setSelected(null);
    changeFilters(read, null);
    lastCategories.current = null;
    qc.removeQueries({ queryKey: [...notificationKeys.account(accountId), 'content'] });
    // 거절된 필터를 즉시 다시 조회하면 같은 403을 받는다.
    if (category) qc.removeQueries({ queryKey: notificationKeys.inbox(accountId, read === 'unread', category), exact: true });
    void qc.resetQueries({ queryKey: notificationKeys.account(accountId) });
  }, [accountId, forgetBulk, changeFilters, read, category, qc]);

  useEffect(() => {
    if (!available) return;
    const previous = lastCategories.current;
    lastCategories.current = available;
    const denied = category !== null && !available.includes(category);
    if (!denied && (!previous || sameCategories(previous, available))) return;
    forgetBulk();
    setSelected(null);
    changeFilters(read, null);
  }, [available, category, read, changeFilters, forgetBulk]);

  useEffect(() => {
    if (!inbox.isError || accountId === null) return;
    const code = notificationErrorCode(inbox.error);
    if (code === 'NOTIFICATION_CATEGORY_NOT_ALLOWED' && category !== null) {
      resetScope();
    } else if (code === 'NOTIFICATION_SNAPSHOT_EXPIRED') {
      setRestoring(false);
      void qc.resetQueries({ queryKey: notificationKeys.inbox(accountId, read === 'unread', category), exact: true });
    }
  }, [inbox.isError, inbox.error, accountId, category, read, changeFilters, resetScope, qc]);

  // 복귀 복원 — 저장된 페이지 수만큼 이어 읽고, 보던 줄로 스크롤한다
  useEffect(() => {
    if (!restoring || inbox.isPending || isFetching) return;
    if (inbox.isError) {
      setRestoring(false);
      return;
    }
    if (loadedPages < saved.pages && hasNextPage) {
      void fetchNextPage();
      return;
    }
    // Next 의 경로 전환 스크롤 처리가 끝난 뒤 옮긴다. 보던 줄이 사라졌으면 저장된 스크롤 위치로
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const anchor = saved.anchor
          ? listRef.current?.querySelector<HTMLElement>(`[data-notification-id="${saved.anchor.id}"]`)
          : null;
        const top =
          anchor && saved.anchor ? window.scrollY + anchor.getBoundingClientRect().top - saved.anchor.top : saved.scrollY;
        window.scrollTo({ top: Math.max(0, top), behavior: 'instant' });
        setRestoring(false);
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [restoring, inbox.isPending, inbox.isError, loadedPages, hasNextPage, isFetching, fetchNextPage, saved]);

  // 목록 끝에 닿으면 다음 20건. 다음 페이지가 실패했으면 자동으로 다시 부르지 않는다 — 「알림 더 보기」로 같은 커서를 다시 부른다
  useEffect(() => {
    const node = moreRef.current;
    if (!node || restoring || !hasNextPage || isFetching || isFetchNextPageError) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          observer.disconnect();
          void fetchNextPage();
        }
      },
      { rootMargin: '160px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [restoring, hasNextPage, isFetching, isFetchNextPageError, fetchNextPage]);

  /** 같은 탭에서 상세로 갈 때 — 돌아오면 이 자리로 */
  function rememberPosition() {
    const rows = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-notification-id]') ?? []);
    const anchor = rows.find((row) => row.getBoundingClientRect().bottom > 0);
    saveInboxView(storageKey, {
      read,
      category,
      pages: Math.max(1, loadedPages),
      scrollY: window.scrollY,
      ...(anchor ? { anchor: { id: Number(anchor.dataset.notificationId), top: anchor.getBoundingClientRect().top } } : {}),
    });
  }

  function markAllRead() {
    if (markAll.isPending || !account?.isCurrent()) return;
    if (!navigator.onLine || !onlineManager.isOnline()) {
      setBulkError(ko ? '인터넷 연결을 확인한 후 다시 시도해 주세요.' : 'Check your internet connection and try again.');
      return;
    }
    if (bulk.current && Date.now() >= bulk.current.expiresAt) {
      forgetBulk();
      setBulkError(ko
        ? '다시 시도할 수 있는 시간이 지났어요. 모두 읽음을 다시 누르면 현재 알림을 기준으로 처리해요.'
        : 'The retry period has expired. Select Mark all as read again to include current notifications.');
      return;
    }
    bulk.current ??= { key: crypto.randomUUID(), expiresAt: Date.now() + BULK_RETRY_MS, controller: new AbortController() };
    setBulkError('');
    const { key, controller } = bulk.current;
    markAll.mutate({ key, signal: controller.signal }, {
      onSuccess: () => {
        bulk.current = null;
      },
      onError: (error) => {
        if (notificationErrorCode(error) === 'NOTIFICATION_READ_ALL_SCOPE_CHANGED') {
          // 권한 범위가 바뀌었다 — 키를 버리고 새 범위로 개수 · 목록을 다시 읽는다. 버튼은 새 범위로 다시 켜진다
          resetScope();
          return;
        }
        setBulkError(ko ? '읽음 상태를 저장하지 못했어요. 다시 시도해 주세요.' : 'Could not save read status. Try again.');
      },
    });
  }

  const filtered = read !== 'all' || category !== null;
  // 이미 그린 목록이 있는데 새로 읽기가 실패한 경우 — 목록은 두고 알린다 (다음 페이지 실패는 아래 버튼 옆에서 따로)
  const refreshFailed = inbox.isError && Boolean(inbox.data) && !isFetchNextPageError;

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
            <div
              className='flex min-w-0 flex-col gap-1 type-label-sm text-fg-muted sm:flex-row sm:items-center sm:gap-x-2'
              aria-live='polite'
            >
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
          {refreshFailed && (
            <div role='alert' className='mb-3 flex items-center justify-between gap-3 rounded-card border border-border px-4 py-3'>
              <p className='type-body-sm text-danger-fg'>
                {ko ? '알림을 새로 불러오지 못했어요.' : 'Could not refresh notifications.'}
              </p>
              <Button variant='secondary' size='sm' loading={inbox.isRefetching} onClick={() => void inbox.refetch()}>
                {ko ? '다시 시도' : 'Try again'}
              </Button>
            </div>
          )}
          <div ref={listRef} className='overflow-hidden rounded-card border border-border bg-surface-raised'>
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
              <NotificationList items={items} locale={locale} onOpenContent={setSelected} onNavigate={rememberPosition} />
            ) : (
              <NotificationEmpty locale={locale} filtered={filtered} />
            )}
          </div>
          {hasNextPage && (
            <div ref={moreRef} className='mt-4 text-center'>
              <Button
                variant='tertiary'
                loading={isFetchingNextPage}
                disabled={isFetching}
                onClick={() => void fetchNextPage()}
              >
                {ko ? '알림 더 보기' : 'Load more'}
              </Button>
            </div>
          )}
          {isFetchNextPageError && (
            <p role='alert' className='mt-3 text-center type-body-sm text-danger-fg'>
              {ko
                ? '다음 알림을 불러오지 못했어요. 「알림 더 보기」를 다시 눌러 주세요.'
                : 'Could not load more. Select Load more to retry.'}
            </p>
          )}
        </>
      )}
      <NotificationContentModal accountId={accountId} item={selected} locale={locale} onClose={() => setSelected(null)} />
    </div>
  );
}
