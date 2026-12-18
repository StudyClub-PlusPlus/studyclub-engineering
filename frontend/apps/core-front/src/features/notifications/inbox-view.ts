import type { NotificationCategory } from './schemas';
import { NOTIFICATION_CATEGORIES } from './schemas';

/**
 * 내 알림함 복귀 복원 (PRD §2-4 「상세에서 같은 탭의 알림함으로 돌아오면 필터 · 불러온 개수 · 보던 위치를 복원」, tasks T074).
 * 같은 탭 · 계정 · 언어의 탐색 위치만 sessionStorage 에 둔다. 알림 내용 · 읽음 상태 · 커서는 두지 않는다 — 돌아오면 커서 없이
 * 새 스냅샷으로 불러온 페이지 수만큼 다시 읽는다 (커서는 1시간이 지나면 만료된다).
 */
export type InboxView = {
  read: 'all' | 'unread';
  category: NotificationCategory | null;
  /** 불러와 둔 페이지 수 (1 이상) */
  pages: number;
  scrollY: number;
  /** 화면 위쪽에 걸쳐 있던 알림 줄과 그 줄의 화면상 위치 */
  anchor?: { id: number; top: number };
};

export const DEFAULT_INBOX_VIEW: InboxView = { read: 'all', category: null, pages: 1, scrollY: 0 };

/** 한 번에 다시 불러올 최대 페이지 수 — 오래 내려 본 목록도 끝없이 다시 읽지 않게. */
export const MAX_RESTORE_PAGES = 10;

export const inboxViewKey = (accountId: number, locale: string) => `sc_notification_inbox_v1_${accountId}_${locale}`;

export function loadInboxView(key: string | null): InboxView {
  if (!key || typeof window === 'undefined') return DEFAULT_INBOX_VIEW;
  try {
    const value: unknown = JSON.parse(window.sessionStorage.getItem(key) ?? 'null');
    if (!value || typeof value !== 'object') return DEFAULT_INBOX_VIEW;
    const v = value as Record<string, unknown>;
    const read = v.read === 'unread' ? 'unread' : v.read === 'all' ? 'all' : null;
    const category =
      v.category === null || (NOTIFICATION_CATEGORIES as readonly unknown[]).includes(v.category)
        ? (v.category as NotificationCategory | null)
        : undefined;
    const pages = Number(v.pages);
    const scrollY = Number(v.scrollY);
    if (!read || category === undefined || !Number.isInteger(pages) || pages < 1 || !Number.isFinite(scrollY) || scrollY < 0) {
      return DEFAULT_INBOX_VIEW;
    }
    const anchor = v.anchor as { id?: unknown; top?: unknown } | undefined;
    return {
      read,
      category,
      pages: Math.min(pages, MAX_RESTORE_PAGES),
      scrollY,
      ...(anchor && Number.isInteger(anchor.id) && Number.isFinite(anchor.top)
        ? { anchor: { id: anchor.id as number, top: anchor.top as number } }
        : {}),
    };
  } catch {
    return DEFAULT_INBOX_VIEW;
  }
}

export function saveInboxView(key: string | null, view: InboxView) {
  if (!key || typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(key, JSON.stringify(view));
  } catch {
    // 저장이 막혀도 목록은 그대로 쓸 수 있다
  }
}

export function clearInboxViews(accountId: number) {
  try {
    for (const locale of ['ko', 'en']) window.sessionStorage.removeItem(inboxViewKey(accountId, locale));
  } catch {
    // 저장소 접근이 차단된 환경은 복원할 뷰도 없다.
  }
}
