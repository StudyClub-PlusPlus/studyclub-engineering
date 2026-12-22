'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { createContext, Suspense, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import { canUseMemberFeatures, getUser, SESSION_CHANGE } from '@core/lib/auth';
import type { Locale } from '@core/lib/content';
import { renderNotificationStudyMail } from '@core/lib/notification-study-mail';
import { captureUnreadNotifications, loadNotifications, markCapturedNotificationsRead, markNotificationRead, mergeNotificationReadState, notificationFiltersFor, notificationKey, notificationsForRole, saveNotifications, visibleNotifications, type NotificationFilter, type PreviewNotification } from '@core/lib/notifications';
import { ButtonLink, Modal, toast } from '@studyclub/ui';

import { SPEC } from '@/app/(proto)/proto/core/[locale]/my/notifications/spec';
import { ScreenSpecRegistrar } from '@/proto/annotate';
import { useEventWorkspace } from '@/proto/events/EventWorkspace';
import { toPreviewDocument } from '@/proto/mail/render';

type NotificationsContext = {
  rows: PreviewNotification[];
  ready: boolean;
  signedIn: boolean;
  accountId: number | null;
  filters: readonly NotificationFilter[];
  selectedId?: string;
  refresh: () => void;
  markAllRead: () => Promise<void>;
  markingAll: boolean;
  bulkError: string;
  openNotice: (row: PreviewNotification) => void;
  acknowledge: (id: string, target: string) => void;
};
const Context = createContext<NotificationsContext | null>(null);

function MessageText({ body }: { body: string }) {
  return <div className='whitespace-pre-wrap break-words type-body-md leading-relaxed [overflow-wrap:anywhere]'>
    {body.split(/(https?:\/\/[^\s]+)/g).map((part, i) => /^https?:\/\//.test(part)
      ? <a key={i} href={part} target='_blank' rel='noreferrer' className='text-brand underline underline-offset-4'>{part}</a>
      : part)}
  </div>;
}

export function useNotifications() {
  const value = useContext(Context);
  if (!value) throw new Error('NotificationsProvider is required');
  return value;
}

function NoticeBody({ row, locale, template, onRead }: { row: PreviewNotification; locale: Locale; template: string; onRead: (id: string) => void }) {
  const notice = row.notice!;
  return (
    <div data-anno='inbox:5' className='space-y-5'>
      <p className='type-body-sm text-fg-muted'>
        {notice.author} · {new Date(row.createdAt).toLocaleString(locale === 'ko' ? 'ko-KR' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' })}
      </p>
      <iframe
        title={locale === 'ko' ? '스터디 공지 메일 본문' : 'Study notice email'}
        sandbox='allow-popups allow-popups-to-escape-sandbox'
        srcDoc={renderNotificationStudyMail(template, row, locale)}
        onLoad={() => onRead(row.id)}
        className='h-80 w-full rounded-card border border-border bg-surface-1 sm:h-96'
      />
    </div>
  );
}

function EventMailBody({ row, locale, onRead }: { row: PreviewNotification; locale: Locale; onRead: (id: string) => void }) {
  const mail = row.eventMail;
  useEffect(() => { if (mail?.format === 'TEXT') onRead(row.id); }, [mail, onRead, row.id]);
  return <div data-anno='inbox:6' className='space-y-5'>
    {mail ? <>
      <p className='type-body-sm text-fg-muted'>
        {locale === 'ko' ? '스터디클럽 운영진' : 'StudyClub team'} · {new Date(mail.sentAt).toLocaleString(locale === 'ko' ? 'ko-KR' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' })}
      </p>
      {mail.format === 'HTML' ? <iframe
        title={locale === 'ko' ? '안내 메일 본문' : 'Event announcement email'}
        sandbox='allow-popups allow-popups-to-escape-sandbox'
        srcDoc={`<base target="_blank">${toPreviewDocument(mail.body, mail.format)}`}
        onLoad={() => onRead(row.id)}
        className='h-80 w-full rounded-card border border-border bg-surface-1 sm:h-96'
      /> : <MessageText body={mail.body} />}
    </> : <p role='status' className='type-body-md text-fg-muted'>{locale === 'ko' ? '안내 메일을 불러올 수 없어요. 행사 상세에서 현재 안내를 확인해 주세요.' : 'This announcement email is unavailable. View the event for current information.'}</p>}
  </div>;
}

export function NotificationsProvider({ children, locale, studyNoticeTemplate }: { children: ReactNode; locale: Locale; studyNoticeTemplate: string }) {
  const pathname = usePathname();
  const { state: eventWorkspace } = useEventWorkspace();
  const workspaceMails = eventWorkspace?.mails;
  const [rows, setRows] = useState<PreviewNotification[]>([]);
  const rowsRef = useRef(rows);
  const accountRef = useRef<number | null>(null);
  const roleRef = useRef<string | undefined>(undefined);
  const [role, setRole] = useState<string>();
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [markingAll, setMarkingAll] = useState(false);
  const [bulkError, setBulkError] = useState('');
  const pendingBulk = useRef<{ accountId: number; batch: ReturnType<typeof captureUnreadNotifications> } | null>(null);
  const bulkRunning = useRef(false);
  const refreshRef = useRef<() => void>(() => {});
  const [signedIn, setSignedIn] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    function refresh() {
      const user = getUser();
      const id = canUseMemberFeatures(user) ? user.id : null;
      const nextRole = id === null ? undefined : user?.role;
      if (accountRef.current !== id || roleRef.current !== nextRole) {
        setSelectedId(undefined);
        pendingBulk.current = null;
        setBulkError('');
      }
      accountRef.current = id;
      roleRef.current = nextRole;
      setRole(nextRole);
      rowsRef.current = id === null ? [] : loadNotifications(id, workspaceMails);
      setRows(rowsRef.current);
      setSignedIn(id !== null);
      setReady(true);
      setNow(Date.now());
    }
    function storage(e: StorageEvent) {
      if (e.key === null || e.key === 'sc_user' || e.key === notificationKey(accountRef.current ?? -1)) refresh();
    }
    refreshRef.current = refresh;
    function focus() { if (document.visibilityState === 'visible') refresh(); }
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', focus);
    window.addEventListener(SESSION_CHANGE, refresh);
    window.addEventListener('storage', storage);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', focus);
      window.removeEventListener(SESSION_CHANGE, refresh);
      window.removeEventListener('storage', storage);
    };
  }, [pathname, workspaceMails]);

  const markRead = useCallback((id: string) => {
    const accountId = accountRef.current;
    const user = getUser();
    if (accountId === null || user?.id !== accountId || !notificationsForRole(rowsRef.current, user.role).some((row) => row.id === id && !row.readAt)) return;
    // Merge the latest saved read state, so reading in another tab is not overwritten.
    const saved = loadNotifications(accountId);
    const merged = mergeNotificationReadState(rowsRef.current, saved);
    const next = markNotificationRead(merged, id);
    if (!saveNotifications(accountId, next)) {
      toast.error(locale === 'ko' ? '읽음 상태를 저장하지 못했어요. 다시 시도해 주세요.' : 'Read status could not be saved. Try again.');
      return;
    }
    rowsRef.current = next;
    setRows(next);
  }, [locale]);

  const markAllRead = useCallback(async () => {
    const accountId = accountRef.current;
    const operationRole = roleRef.current;
    if (accountId === null || bulkRunning.current) return;
    // 전송 전에 연결이 끊기면 대상을 잡지 않는다. 이미 접수된 실패 건은 원래 범위를 보존한다.
    if (!navigator.onLine || new URLSearchParams(window.location.search).get('scenario') === 'offline') {
      setBulkError(locale === 'ko' ? '인터넷 연결을 확인한 후 다시 시도해 주세요.' : 'Check your internet connection and try again.');
      return;
    }
    if (!pendingBulk.current || pendingBulk.current.accountId !== accountId) {
      pendingBulk.current = { accountId, batch: captureUnreadNotifications(notificationsForRole(rowsRef.current, operationRole)) };
    }
    const operation = pendingBulk.current;
    if (!operation.batch.ids.length) return;
    bulkRunning.current = true;
    setMarkingAll(true);
    setBulkError('');
    try {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      if (pendingBulk.current !== operation) return;
      const user = getUser();
      if (!canUseMemberFeatures(user) || user.id !== accountId || user.role !== operationRole) {
        // 다른 탭의 변경 이벤트가 아직 도착하지 않아도 이전 요청과 원문을 정리한다.
        refreshRef.current();
        return;
      }
      const merged = mergeNotificationReadState(rowsRef.current, loadNotifications(accountId));
      const next = markCapturedNotificationsRead(merged, operation.batch);
      if (!saveNotifications(accountId, next)) {
        setBulkError(locale === 'ko' ? '읽음 상태를 저장하지 못했어요. 모두 읽음을 눌러 다시 시도해 주세요.' : 'Could not save read status. Select Mark all as read to retry.');
        return;
      }
      rowsRef.current = next;
      setRows(next);
      setNow(Date.now());
      pendingBulk.current = null;
      toast.success(locale === 'ko' ? '알림을 모두 읽음 처리했어요.' : 'Notifications marked as read.');
    } finally {
      bulkRunning.current = false;
      setMarkingAll(false);
    }
  }, [locale]);

  const acknowledge = useCallback((id: string, target: string) => {
    if (!rows.some((row) => row.id === id && !row.notice && !row.eventMailId && row.target === target)) return;
    markRead(id);
  }, [rows, markRead]);

  const permittedRows = notificationsForRole(rows, role);
  const visibleRows = visibleNotifications(permittedRows, now);
  const selected = visibleRows.find((row) => row.id === selectedId && (row.notice || row.eventMailId));
  function closeNotice() {
    setSelectedId(undefined);
    requestAnimationFrame(() => {
      const fallback = document.querySelector<HTMLElement>('[data-notification-heading]')
        ?? Array.from(document.querySelectorAll<HTMLElement>('[data-notification-bell]')).find((element) => element.getClientRects().length > 0);
      (returnFocus.current?.isConnected ? returnFocus.current : fallback)?.focus({ preventScroll: true });
    });
  }

  return (
    <Context.Provider value={{ rows: visibleRows, ready, signedIn, accountId: accountRef.current, filters: notificationFiltersFor(role), selectedId, acknowledge, markAllRead, markingAll, bulkError, refresh: () => refreshRef.current(), openNotice: (row) => {
      if (!row.notice && !row.eventMailId) return;
      returnFocus.current = document.activeElement as HTMLElement;
      setSelectedId(row.id);
    } }}>
      {children}
      <ScreenSpecRegistrar spec={SPEC} />
      <Modal open={Boolean(selected)} onClose={closeNotice}
        title={selected?.eventMailId ? selected.eventMail?.subject ?? (locale === 'ko' ? '행사 안내' : 'Event announcement') : selected?.notice?.title[locale] ?? ''}
        description={selected?.context[locale]} size='lg'
        footer={selected?.eventMailId && <ButtonLink linkAs={Link} href={`/proto/core/${locale}${selected.target}`} onClick={closeNotice}>{locale === 'ko' ? '행사 상세 보기' : 'View event'}</ButtonLink>}
      >
        {selected && (selected.eventMailId ? <EventMailBody key={selected.id} row={selected} locale={locale} onRead={markRead} /> : <NoticeBody key={selected.id} row={selected} locale={locale} template={studyNoticeTemplate} onRead={markRead} />)}
      </Modal>
    </Context.Provider>
  );
}

/** Mount only inside successfully loaded, authorized destination content. */
export function NotificationReadReceipt({ target }: { target: string }) {
  return <Suspense fallback={null}><ReadReceipt target={target} /></Suspense>;
}

function ReadReceipt({ target }: { target: string }) {
  const context = useContext(Context);
  const id = useSearchParams()?.get('notification');
  useEffect(() => {
    if (!id) return;
    if (context) {
      context.acknowledge(id, target);
      return;
    }
    // 운영 콘솔은 사용자 사이트 Provider 밖에 있다. 실제 목적지가 표시된 뒤 같은 계정의 읽음만 기록한다.
    const user = getUser();
    if (!canUseMemberFeatures(user)) return;
    const rows = loadNotifications(user.id);
    if (!notificationsForRole(rows, user.role).some((row) => row.id === id && row.kind === 'management' && row.target === target)) return;
    saveNotifications(user.id, markNotificationRead(rows, id));
  }, [context, target, id]);
  return null;
}
