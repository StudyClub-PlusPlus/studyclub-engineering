'use client';

import Link from 'next/link';

import { useNotifications } from '@core/components/NotificationsProvider';
import type { Locale } from '@core/lib/content';
import { notificationHref, type PreviewNotification } from '@core/lib/notifications';
import { Bell, BookOpen, CalendarDays, ChevronRight, ClipboardList, Megaphone, MessageCircle, Ticket, UserRound } from 'lucide-react';

const icons = { notice: Megaphone, participation: BookOpen, schedule: CalendarDays, event: Ticket, feedback: MessageCircle, account: UserRound, management: ClipboardList };

function age(iso: string, locale: Locale) {
  const minutes = Math.max(1, Math.floor((Date.now() - Date.parse(iso)) / 60000));
  const r = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  return minutes < 60 ? r.format(-minutes, 'minute') : minutes < 1440 ? r.format(-Math.floor(minutes / 60), 'hour') : r.format(-Math.floor(minutes / 1440), 'day');
}

export function NotificationEmpty({ locale, filtered = false }: { locale: Locale; filtered?: boolean }) {
  return (
    <div className='flex flex-col items-center gap-3 px-6 py-14 text-center' role='status'>
      <span className='grid h-12 w-12 place-items-center rounded-full bg-surface-2 text-fg-muted'><Bell size={22} aria-hidden /></span>
      <p className='type-label-lg'>{locale === 'ko' ? filtered ? '조건에 맞는 알림이 없어요.' : '아직 도착한 알림이 없어요.' : filtered ? 'No matching notifications.' : 'No notifications yet.'}</p>
      <p className='type-body-sm text-fg-muted'>{locale === 'ko' ? filtered ? '다른 필터를 선택해 보세요.' : '새 소식이 생기면 이곳에서 알려드릴게요.' : filtered ? 'Try another filter.' : 'New updates will appear here.'}</p>
    </div>
  );
}

export function NotificationList({ rows, locale, compact = false, onSelect }: { rows: PreviewNotification[]; locale: Locale; compact?: boolean; onSelect?: () => void }) {
  const { openNotice } = useNotifications();
  return (
    <ul className='divide-y divide-border'>
      {rows.map((row) => {
        const Icon = icons[row.kind];
        const unread = !row.readAt;
        const className = `group flex w-full items-start gap-3 ${compact ? 'px-4 py-3' : 'px-5 py-4'} text-left transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:shadow-(--ring) ${unread ? 'bg-brand-subtle/40' : 'bg-surface-raised'}`;
        const content = <>
          <span className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full ${unread ? 'bg-brand-subtle text-brand' : 'bg-surface-2 text-fg-muted'}`}><Icon size={17} aria-hidden /></span>
          <span className='min-w-0 flex-1'>
            <span className='mb-1 block truncate type-label-sm text-fg-muted'>{row.context[locale]}</span>
            <span className={`block type-body-sm leading-relaxed ${unread ? 'font-semibold text-ink' : 'text-fg-secondary'}`}>{row.message[locale]}</span>
            <time dateTime={row.createdAt} title={new Date(row.createdAt).toLocaleString(locale)} className='mt-1.5 block type-label-sm text-fg-muted'>{age(row.createdAt, locale)}</time>
          </span>
          <span className='mt-1.5 flex shrink-0 items-center gap-2'>
            <span className='sr-only'>{locale === 'ko' ? unread ? '안 읽음' : '읽음' : unread ? 'Unread' : 'Read'}</span>
            {unread && <span className='h-2 w-2 rounded-full bg-brand' aria-hidden />}
            <ChevronRight size={15} className='text-fg-muted' aria-hidden />
          </span>
        </>;
        const openInNewTab = row.kind === 'management';
        return <li key={row.id} data-notification-id={row.id}>
          {row.notice || row.eventMailId ? <button
            // ui-native: 알림 행 전체가 공지 또는 안내 메일 전문을 여는 버튼이다.
            type='button' className={className} onClick={() => { openNotice(row); onSelect?.(); }}
          >{content}</button> : <Link
            href={notificationHref(row, locale)}
            target={openInNewTab ? '_blank' : undefined}
            rel={openInNewTab ? 'noopener noreferrer' : undefined}
            className={className}
            onClick={(e) => {
              if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) onSelect?.();
            }}
          >{content}</Link>}
        </li>;
      })}
    </ul>
  );
}
