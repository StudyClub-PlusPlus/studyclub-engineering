'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import type { Locale } from '@studyclub/types';
import { Button, ButtonLink, IconButton } from '@studyclub/ui';
import { ArrowRight, Bell, X } from 'lucide-react';

import { useRecentNotifications, useRefreshNotifications, useUnreadNotificationCount } from '../queries';
import type { NotificationItem } from '../schemas';
import { useNotificationSession } from '../use-notification-account';
import { NotificationContentModal } from './NotificationContentModal';
import { NotificationEmpty, NotificationList } from './NotificationList';
import { announceMenuOpen, closeOnOtherMenu } from '@/lib/header-menus';

const MENU_ID = 'notifications';
/** 패널이 보이는 너비 — 이보다 좁으면 버튼이 알림함 링크로 바뀌므로 열린 패널을 닫는다 */
const PANEL_MEDIA = '(min-width: 640px)';

/** 배지 표시 형식 — 0 이면 숨기고, 100 이상은 `99+`. 숫자 자체는 서버 값 그대로 쓴다. */
export function badgeText(count: number) {
  if (count <= 0) return null;
  return count > 99 ? '99+' : String(count);
}

/**
 * 헤더 알림 버튼. 온보딩을 마친 회원에게만 보인다. 데스크톱은 최근 20건 패널, 좁은 화면은 내 알림함으로 간다.
 * 패널을 열 때마다 개수와 목록을 다시 읽는다 (plan 「갱신」 — 소켓 · 폴링 없음).
 */
export function NotificationBell({ locale }: { locale: Locale }) {
  const account = useNotificationSession();
  if (!account) return null;
  return <AccountBell key={`${account.id}:${account.role}`} accountId={account.id} locale={locale} />;
}

function AccountBell({ accountId, locale }: { accountId: number; locale: Locale }) {
  const ko = locale === 'ko';
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<NotificationItem | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const count = useUnreadNotificationCount(accountId);
  const recent = useRecentNotifications(accountId, open);
  const refresh = useRefreshNotifications(accountId);

  const unread = count.data?.unreadCount ?? 0;
  const badge = badgeText(unread);
  const href = `/${locale}/my/notifications`;
  const label = ko
    ? `알림${unread ? `, 안 읽은 알림 ${unread}개` : ''}`
    : `Notifications${unread ? `, ${unread} unread` : ''}`;

  useEffect(() => closeOnOtherMenu(MENU_ID, () => setOpen(false)), []);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    function pointer(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    function key(e: KeyboardEvent) {
      // 원문 팝업이 먼저 Escape 를 받는다 — 팝업은 패널을 닫은 뒤 열리지만, 다른 곳이 처리한 키는 건드리지 않는다
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      setOpen(false);
      triggerRef.current?.focus();
    }
    const media = typeof window.matchMedia === 'function' ? window.matchMedia(PANEL_MEDIA) : null;
    function resize() {
      if (media && !media.matches) setOpen(false);
    }
    document.addEventListener('pointerdown', pointer);
    document.addEventListener('keydown', key);
    media?.addEventListener('change', resize);
    return () => {
      document.removeEventListener('pointerdown', pointer);
      document.removeEventListener('keydown', key);
      media?.removeEventListener('change', resize);
    };
  }, [open]);

  const icon = (
    <>
      <Bell size={21} aria-hidden />
      {badge && (
        <span
          aria-hidden
          data-testid='notification-badge'
          className='absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-surface-raised bg-brand px-1 type-label-sm text-on-primary'
        >
          {badge}
        </span>
      )}
    </>
  );

  function toggle() {
    if (!open) {
      refresh();
      announceMenuOpen(MENU_ID);
    }
    setOpen((v) => !v);
  }

  /** 원문 팝업을 열 때는 패널을 먼저 닫는다 — Escape 한 번에 둘이 같이 닫히지 않게 (PR #606 리뷰). */
  function openContent(item: NotificationItem) {
    setOpen(false);
    setSelected(item);
  }

  const available = count.data?.availableCategories;
  useEffect(() => {
    setSelected(null);
  }, [available]);
  const items = recent.data?.items.filter((item) => !available || available.includes(item.category)) ?? [];
  const failed = recent.isError;

  return (
    <div className='relative shrink-0' ref={ref}>
      <ButtonLink linkAs={Link} href={href} variant='tertiary' aria-label={label} className='sc-icon-button relative sm:hidden'>
        {icon}
      </ButtonLink>
      <IconButton
        ref={triggerRef}
        data-notification-bell
        aria-label={label}
        variant='tertiary'
        aria-expanded={open}
        aria-controls={open ? 'notification-panel' : undefined}
        onClick={toggle}
        className='relative hidden sm:inline-flex'
        icon={icon}
      />
      {open && (
        <section
          id='notification-panel'
          aria-label={ko ? '최근 알림' : 'Recent notifications'}
          className='absolute right-0 top-full z-40 mt-2 flex max-h-[min(26rem,calc(100dvh-6rem))] w-88 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-card border border-border bg-surface-raised shadow-lg'
        >
          <div className='flex items-center justify-between border-b border-border px-5 py-3'>
            <div className='flex items-center gap-2'>
              <h2 className='type-title-md'>{ko ? '알림' : 'Notifications'}</h2>
              <span className='type-label-sm text-brand'>{ko ? `안 읽음 ${unread}` : `${unread} unread`}</span>
            </div>
            <IconButton
              ref={closeRef}
              size='sm'
              variant='tertiary'
              aria-label={ko ? '알림 패널 닫기' : 'Close notifications'}
              onClick={() => {
                setOpen(false);
                triggerRef.current?.focus();
              }}
              icon={<X size={18} />}
            />
          </div>
          <div className='min-h-0 overflow-y-auto overscroll-contain'>
            {failed && (
              // 이미 불러온 목록이 있어도 새로 읽기가 실패하면 알린다 — 목록은 그대로 둔다 (POL-0013 §6)
              <div role='alert' className='flex items-center justify-between gap-3 border-b border-border px-5 py-3'>
                <p className='type-body-sm text-danger-fg'>
                  {ko ? '알림을 불러오지 못했어요.' : 'Could not load notifications.'}
                </p>
                <Button variant='secondary' size='sm' loading={recent.isFetching} onClick={() => void recent.refetch()}>
                  {ko ? '다시 시도' : 'Try again'}
                </Button>
              </div>
            )}
            {recent.isPending && !failed ? (
              <p role='status' className='px-5 py-10 text-center type-body-sm text-fg-muted'>
                {ko ? '알림을 불러오고 있어요.' : 'Loading notifications…'}
              </p>
            ) : items.length ? (
              <NotificationList
                items={items}
                locale={locale}
                compact
                onOpenContent={openContent}
                onNavigate={() => setOpen(false)}
              />
            ) : (
              !failed && <NotificationEmpty locale={locale} />
            )}
          </div>
          <div className='border-t border-border p-2'>
            <ButtonLink linkAs={Link} href={href} variant='tertiary' className='w-full' onClick={() => setOpen(false)}>
              {ko ? '내 알림함 보기' : 'View my inbox'}
              <ArrowRight size={16} />
            </ButtonLink>
          </div>
        </section>
      )}
      <NotificationContentModal accountId={accountId} item={selected} locale={locale} onClose={() => setSelected(null)} />
    </div>
  );
}
