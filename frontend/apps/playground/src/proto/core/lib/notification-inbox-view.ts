import type { NotificationFilter } from './notifications';

export const NOTIFICATION_PAGE_SIZE = 20;
export type NotificationInboxView = {
  read: 'all' | 'unread';
  kind: NotificationFilter | 'all';
  limit: number;
  scrollY: number;
  anchor?: { id: string; top: number };
};
export const defaultInboxView = (): NotificationInboxView => ({ read: 'all', kind: 'all', limit: NOTIFICATION_PAGE_SIZE, scrollY: 0 });
export const notificationInboxViewKey = (accountId: number, locale: string) => `sc_notification_inbox_v1_${accountId}_${locale}`;

/** 같은 탭·계정·언어의 탐색 위치만 보관한다. 알림 데이터나 읽음 상태는 저장하지 않는다. */
export function loadInboxView(key: string | null, filters: readonly NotificationFilter[]): NotificationInboxView {
  if (!key || typeof window === 'undefined') return defaultInboxView();
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (!value || !['all', 'unread'].includes(value.read) || (value.kind !== 'all' && !filters.includes(value.kind))) return defaultInboxView();
    if (!Number.isSafeInteger(value.limit) || value.limit < NOTIFICATION_PAGE_SIZE || value.limit % NOTIFICATION_PAGE_SIZE !== 0 || !Number.isFinite(value.scrollY) || value.scrollY < 0) return defaultInboxView();
    return {
      read: value.read, kind: value.kind, limit: value.limit, scrollY: value.scrollY,
      ...(typeof value.anchor?.id === 'string' && Number.isFinite(value.anchor?.top) ? { anchor: { id: value.anchor.id, top: value.anchor.top } } : {}),
    };
  } catch { return defaultInboxView(); }
}

export function saveInboxView(key: string | null, view: NotificationInboxView) {
  if (!key) return;
  try { sessionStorage.setItem(key, JSON.stringify(view)); } catch { /* 저장이 차단돼도 목록 탐색은 계속할 수 있다. */ }
}
