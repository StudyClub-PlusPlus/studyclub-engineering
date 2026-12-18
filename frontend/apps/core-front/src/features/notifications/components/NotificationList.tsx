'use client';

import Link from 'next/link';

import type { Locale } from '@studyclub/types';
import { Bell, BookOpen, ChevronRight, ClipboardList, ExternalLink, MessageCircle, Ticket, UserRound } from 'lucide-react';

import { notificationMessage, relativeAge, subjectLine } from '../copy';
import { notificationHref, opensContent } from '../routes';
import type { NotificationCategory, NotificationItem } from '../schemas';

const ICONS: Record<NotificationCategory, typeof Bell> = {
  STUDY: BookOpen,
  EVENT: Ticket,
  FEEDBACK: MessageCircle,
  ACCOUNT: UserRound,
  MANAGEMENT: ClipboardList,
};

export function NotificationEmpty({ locale, filtered = false }: { locale: Locale; filtered?: boolean }) {
  const ko = locale === 'ko';
  return (
    <div className='flex flex-col items-center gap-3 px-6 py-14 text-center' role='status'>
      <span className='grid h-12 w-12 place-items-center rounded-full bg-surface-2 text-fg-muted'>
        <Bell size={22} aria-hidden />
      </span>
      <p className='type-label-lg'>
        {ko
          ? filtered ? '조건에 맞는 알림이 없어요.' : '아직 도착한 알림이 없어요.'
          : filtered ? 'No matching notifications.' : 'No notifications yet.'}
      </p>
    </div>
  );
}

/**
 * 알림 줄 목록. 누르면 서버가 정한 `action` 대로 원문 팝업 · 같은 탭 이동 · 운영 콘솔 새 탭 중 하나를 한다.
 * 읽음은 여기서 부르지 않는다 — 원문이 표시되거나 목적지가 정상 로드된 뒤에만 읽음이 된다.
 */
export function NotificationList({
  items,
  locale,
  compact = false,
  onOpenContent,
  onNavigate,
}: {
  items: NotificationItem[];
  locale: Locale;
  compact?: boolean;
  onOpenContent: (item: NotificationItem) => void;
  onNavigate?: () => void;
}) {
  const ko = locale === 'ko';
  return (
    <ul className='divide-y divide-border' data-clarity-mask='true'>
      {items.map((item) => {
        const Icon = ICONS[item.category];
        const unread = !item.readAt;
        const newTab = item.action.type === 'ADMIN_TAB';
        const className = `group flex w-full items-start gap-3 ${compact ? 'px-4 py-3' : 'px-5 py-4'} text-left transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:shadow-(--ring) ${unread ? 'bg-brand-subtle/40' : 'bg-surface-raised'}`;
        const content = (
          <>
            <span
              className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full ${unread ? 'bg-brand-subtle text-brand' : 'bg-surface-2 text-fg-muted'}`}
            >
              <Icon size={17} aria-hidden />
            </span>
            <span className='min-w-0 flex-1'>
              <span className='mb-1 block truncate type-label-sm text-fg-muted'>{subjectLine(item.subject, locale)}</span>
              <span className={`block type-body-sm leading-relaxed ${unread ? 'font-semibold text-ink' : 'text-fg-secondary'}`}>
                {notificationMessage(item, locale)}
              </span>
              <time
                dateTime={item.createdAt}
                title={new Date(item.createdAt).toLocaleString(locale)}
                className='mt-1.5 block type-label-sm text-fg-muted'
              >
                {relativeAge(item.createdAt, locale)}
              </time>
            </span>
            <span className='mt-1.5 flex shrink-0 items-center gap-2'>
              <span className='sr-only'>{ko ? (unread ? '안 읽음' : '읽음') : unread ? 'Unread' : 'Read'}</span>
              {unread && <span className='h-2 w-2 rounded-full bg-brand' aria-hidden />}
              {newTab ? (
                <ExternalLink size={15} className='text-fg-muted' aria-hidden />
              ) : (
                <ChevronRight size={15} className='text-fg-muted' aria-hidden />
              )}
            </span>
          </>
        );

        if (opensContent(item.action)) {
          return (
            <li key={item.id} data-notification-id={item.id}>
              <button
                // ui-native: 알림 줄 전체가 원문 팝업을 여는 곳 (프로토 NotificationList 와 같다)
                type='button'
                className={className}
                onClick={() => onOpenContent(item)}
              >
                {content}
              </button>
            </li>
          );
        }
        const href = notificationHref(item.action, item.id, locale, { type: item.type });
        if (!href) {
          return (
            <li key={item.id} data-notification-id={item.id}>
              <div className={className}>{content}</div>
            </li>
          );
        }
        return (
          <li key={item.id} data-notification-id={item.id}>
            {newTab ? (
              <a href={href} target='_blank' rel='noopener noreferrer' className={className}>
                <span className='sr-only'>{ko ? '운영 콘솔 새 탭에서 열기: ' : 'Opens the console in a new tab: '}</span>
                {content}
              </a>
            ) : (
              <Link
                href={href}
                className={className}
                onClick={(e) => {
                  if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) onNavigate?.();
                }}
              >
                {content}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
