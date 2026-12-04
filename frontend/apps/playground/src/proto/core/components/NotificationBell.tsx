'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { NotificationEmpty, NotificationList } from '@core/components/NotificationList';
import { useNotifications } from '@core/components/NotificationsProvider';
import type { Locale } from '@core/lib/content';
import { filterNotifications } from '@core/lib/notifications';
import { ButtonLink, IconButton } from '@studyclub/ui';
import { Bell, X, ArrowRight } from 'lucide-react';

export function NotificationBell({ locale }: { locale: Locale }) {
  const { rows, signedIn, refresh } = useNotifications();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const unread = rows.filter((row) => !row.readAt).length;
  const href = `/proto/core/${locale}/my/notifications`;
  const label = locale === 'ko' ? `알림${unread ? `, 안 읽은 알림 ${unread}개` : ''}` : `Notifications${unread ? `, ${unread} unread` : ''}`;
  const icon = <><Bell size={21} aria-hidden />{unread > 0 && <span aria-hidden className='absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-surface-raised bg-brand px-1 type-label-sm text-on-primary'>{unread > 99 ? '99+' : unread}</span>}</>;

  useEffect(() => { setOpen(false); }, [pathname, signedIn]);
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    function pointer(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') { setOpen(false); triggerRef.current?.focus(); }
    }
    const media = window.matchMedia('(min-width: 640px)');
    function resize() { if (!media.matches) setOpen(false); }
    document.addEventListener('pointerdown', pointer);
    document.addEventListener('keydown', key);
    media.addEventListener('change', resize);
    return () => {
      document.removeEventListener('pointerdown', pointer);
      document.removeEventListener('keydown', key);
      media.removeEventListener('change', resize);
    };
  }, [open]);

  if (!signedIn) return null;
  return (
    <div className='relative shrink-0' ref={ref} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false); }} data-anno='inbox:1'>
      <ButtonLink linkAs={Link} href={href} variant='tertiary' aria-label={label} className='sc-icon-button relative sm:hidden'>{icon}</ButtonLink>
      <IconButton ref={triggerRef} data-notification-bell aria-label={label} variant='tertiary' aria-expanded={open} aria-controls={open ? 'notification-panel' : undefined} onClick={() => { if (!open) refresh(); setOpen((v) => !v); }} className='relative hidden sm:inline-flex' icon={icon} />
      {open && <section id='notification-panel' aria-label={locale === 'ko' ? '최근 알림' : 'Recent notifications'} data-anno='inbox:2' className='absolute -right-12 top-full z-40 mt-2 flex max-h-[min(26rem,calc(100dvh-6rem))] w-88 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-card border border-border bg-surface-raised shadow-lg sm:right-0'>
        <div className='flex items-center justify-between border-b border-border px-5 py-3'>
          <div className='flex items-center gap-2'><h2 className='type-title-md'>{locale === 'ko' ? '알림' : 'Notifications'}</h2><span className='type-label-sm text-brand'>{locale === 'ko' ? `안 읽음 ${unread}` : `${unread} unread`}</span></div>
          <IconButton ref={closeRef} size='sm' variant='tertiary' aria-label={locale === 'ko' ? '알림 패널 닫기' : 'Close notifications'} onClick={() => { setOpen(false); triggerRef.current?.focus(); }} icon={<X size={18} />} />
        </div>
        <div className='min-h-0 overflow-y-auto overscroll-contain'>
          {rows.length ? <NotificationList rows={filterNotifications(rows, false, 'all').slice(0, 20)} locale={locale} compact onSelect={() => setOpen(false)} /> : <NotificationEmpty locale={locale} />}
        </div>
        <div className='border-t border-border p-2'>
          <ButtonLink linkAs={Link} href={href} variant='tertiary' className='w-full' onClick={() => setOpen(false)}>{locale === 'ko' ? '내 알림함 보기' : 'View my inbox'}<ArrowRight size={16} /></ButtonLink>
        </div>
      </section>}
    </div>
  );
}
