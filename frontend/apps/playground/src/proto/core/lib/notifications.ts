import { createNotificationExamples, createNotificationFeedbackExample, NOTIFICATION_KINDS, type NotificationKind, type PreviewNotification } from '@studyclub/mock';
import type { EventMailPreview } from '@studyclub/types';

import { resolveCancellationMail, resolveNotificationEventMail } from './notification-event-mail';

export type { NotificationKind, PreviewNotification };
export { NOTIFICATION_KINDS, NOTIFICATION_KIND_LABELS } from '@studyclub/mock';
export const NOTIFICATION_FILTERS = ['study', 'event', 'feedback', 'account', 'management'] as const;
export type NotificationFilter = typeof NOTIFICATION_FILTERS[number];
const MEMBER_NOTIFICATION_FILTERS = NOTIFICATION_FILTERS.filter((kind) => kind !== 'management');

/** 캡틴은 계정 권한 ADMIN이다. 분반 네비게이터 권한만으로는 운영 알림을 노출하지 않는다. */
export function notificationFiltersFor(role?: string): readonly NotificationFilter[] {
  return role === 'ADMIN' ? NOTIFICATION_FILTERS : MEMBER_NOTIFICATION_FILTERS;
}

export function notificationsForRole(rows: PreviewNotification[], role?: string) {
  return role === 'ADMIN' ? rows : rows.filter((row) => row.kind !== 'management');
}
export const NOTIFICATION_FILTER_LABELS = {
  study: { ko: '스터디', en: 'Studies' },
  event: { ko: '행사', en: 'Events' },
  feedback: { ko: '문의', en: 'Support' },
  account: { ko: '계정', en: 'Account' },
  management: { ko: '스터디 운영', en: 'Study management' },
};
const DISPLAY_PERIOD = 90 * 86400000;
export function visibleNotifications(rows: PreviewNotification[], now = Date.now()) {
  return rows.filter((row) => Date.parse(row.createdAt) > now - DISPLAY_PERIOD && Date.parse(row.createdAt) <= now);
}
export const notificationKey = (accountId: number) => `sc_notifications_v8_${accountId}`;
// Legacy preview and the login/Discord preview persona. Real member IDs are positive.
export const isNotificationPreviewAccount = (id: number | undefined) => id === 0 || id === -1001;

export function filterNotifications(rows: PreviewNotification[], unread: boolean, kind: NotificationKind | NotificationFilter | 'all', keepId?: string) {
  return rows.filter((row) => (!unread || !row.readAt || row.id === keepId) && (kind === 'all' || (kind === 'study' ? ['notice', 'participation', 'schedule'].includes(row.kind) : row.kind === kind)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

export function markNotificationRead(rows: PreviewNotification[], id: string, now = new Date().toISOString()) {
  return rows.map((row) => row.id === id && !row.readAt ? { ...row, readAt: now } : row);
}

export function captureUnreadNotifications(rows: PreviewNotification[], now = Date.now()) {
  return { ids: visibleNotifications(rows, now).filter((row) => !row.readAt).map((row) => row.id), readAt: new Date(now).toISOString() };
}

export function markCapturedNotificationsRead(rows: PreviewNotification[], batch: ReturnType<typeof captureUnreadNotifications>) {
  const ids = new Set(batch.ids);
  return rows.map((row) => ids.has(row.id) && !row.readAt ? { ...row, readAt: batch.readAt } : row);
}

export function mergeNotificationReadState(current: PreviewNotification[], saved: PreviewNotification[]) {
  const merged = new Map(saved.map((row) => [row.id, row]));
  for (const row of current) {
    const previous = merged.get(row.id);
    merged.set(row.id, { ...row, readAt: previous?.readAt ?? row.readAt });
  }
  return [...merged.values()];
}

const RETIRED_NOTIFICATION_EXAMPLE_IDS = new Set([
  'notification-scenario-event-live',
  'notification-scenario-event-finished',
  'notification-scenario-event-full',
  'notification-scenario-study-withdrawn',
  'notification-scenario-club-continued',
  'notification-scenario-event-link-pending',
  // 같은 기능의 여러 스터디·행사·문의 예시는 대표 1건만 유지한다.
  ...Array.from({ length: 30 }, (_, i) => i + 1)
    .filter((id) => ![1, 2, 3, 5, 18].includes(id))
    .map((id) => `notification-example-${id}`),
]);

/** 제외한 예시와 변경된 문구만 갱신하고 나머지 알림의 생성·읽음 시각은 유지한다. */
function withRecipientExamples(rows: PreviewNotification[], accountId: number) {
  if (!isNotificationPreviewAccount(accountId)) return rows;
  const examples = new Map(createNotificationExamples().map((row) => [row.id, row]));
  const activeRows = rows.filter((row) => !RETIRED_NOTIFICATION_EXAMPLE_IDS.has(row.id));
  let changed = activeRows.length !== rows.length;
  const additionalExamples: PreviewNotification[] = [];
  const next = activeRows.map((row) => {
    if (row.id === 'notification-scenario-club-completed') {
      const example = examples.get(row.id)!;
      if (row.context.ko === example.context.ko && row.context.en === example.context.en &&
          row.message.ko === example.message.ko && row.message.en === example.message.en) return row;
      changed = true;
      return { ...example, createdAt: row.createdAt, readAt: row.readAt };
    }
    if (row.id === 'notification-example-2' && row.target === '/events/preview-event-community') {
      const example = examples.get(row.id)!;
      changed = true;
      return { ...example, createdAt: row.createdAt, readAt: row.readAt };
    }
    const id = row.id === 'notification-scenario-presenter-updated' ? 'notification-scenario-presenter-assigned' : row.id;
    if (!['notification-scenario-presenter-assigned', 'notification-scenario-presenter-removed', 'notification-scenario-event-link-updated', 'notification-scenario-attendance-updated', 'notification-scenario-attendance-late', 'notification-scenario-attendance-absent', 'notification-scenario-attendance-excused', 'notification-scenario-attendance-corrected', 'notification-scenario-retro-open', 'notification-scenario-initial-schedule', 'notification-scenario-session-added', 'notification-scenario-session-cancelled', 'notification-example-5', 'notification-example-18'].includes(id)) return row;
    const example = examples.get(id)!;
    const legacyRetroTarget = id === 'notification-scenario-retro-open' && row.target === example.target.split('?')[0];
    if (row.kind !== example.kind || (row.target !== example.target && !legacyRetroTarget)) return row;
    if (id !== row.id && !rows.some((item) => item.id === 'notification-scenario-presenter-removed')) {
      const createdAt = new Date(Date.parse(row.createdAt) - 1).toISOString();
      additionalExamples.push({ ...examples.get('notification-scenario-presenter-removed')!, createdAt, readAt: createdAt });
    }
    if (id === 'notification-scenario-attendance-updated' && row.message.ko !== example.message.ko) {
      for (const [index, status] of ['late', 'absent', 'excused'].entries()) {
        const statusId = `notification-scenario-attendance-${status}`;
        if (rows.some((item) => item.id === statusId)) continue;
        const createdAt = new Date(Date.parse(row.createdAt) - index - 1).toISOString();
        additionalExamples.push({ ...examples.get(statusId)!, createdAt, readAt: createdAt });
      }
    }
    if (id === row.id && row.target === example.target && row.message.ko === example.message.ko && row.message.en === example.message.en && row.eventCancellation === example.eventCancellation) return row;
    changed = true;
    return { ...row, id, message: example.message, target: example.target, ...(example.eventCancellation ? { eventCancellation: true } : {}) };
  });
  next.push(...additionalExamples);
  for (const key of ['club-completed', 'kickoff-attendance', 'kickoff-rescheduled', 'kickoff-added']) {
    const id = `notification-scenario-${key}`;
    if (next.some((row) => row.id === id)) continue;
    next.push(examples.get(id)!);
    changed = true;
  }
  for (const id of ['notification-scenario-initial-schedule', 'notification-scenario-attendance-corrected', 'notification-scenario-event-details-changed', 'notification-scenario-event-cancelled-no-mail']) {
    if (next.some((row) => row.id === id)) continue;
    const example = examples.get(id)!;
    next.push({ ...example, readAt: example.createdAt });
    changed = true;
  }
  if (changed) saveNotifications(accountId, next);
  return changed ? next : rows;
}

/** 기존 예시의 읽음 시각과 순서를 유지하면서 안내 메일 참조와 확정 문구를 맞춘다. */
function withEventAnnouncements(rows: PreviewNotification[], accountId: number, workspaceMails?: EventMailPreview[]) {
  if (!isNotificationPreviewAccount(accountId)) return rows;
  const examples = new Map(createNotificationExamples().filter((row) => row.eventMailId || row.id === 'notification-scenario-event-link-pending').map((row) => [row.id, row]));
  let changed = false;
  const next = rows.map((row) => {
    if (row.eventCancellation) {
      if (row.eventMailId) {
        if (row.eventMail) return row;
        const eventMail = resolveNotificationEventMail(row, workspaceMails);
        if (!eventMail) return row;
        changed = true;
        return { ...row, eventMail };
      }
      const eventMail = resolveCancellationMail(row, workspaceMails);
      if (!eventMail) return row;
      changed = true;
      return { ...row, eventMailId: eventMail.id, eventMail };
    }
    const example = examples.get(row.id);
    if (!example || row.kind !== 'event' || row.target !== example.target) return row;
    const eventMail = row.eventMail?.id === example.eventMailId ? row.eventMail : resolveNotificationEventMail({ ...row, eventMailId: example.eventMailId }, workspaceMails);
    if (row.eventMailId === example.eventMailId && row.eventMail === eventMail && row.message.ko === example.message.ko && row.message.en === example.message.en) return row;
    changed = true;
    return { ...row, message: example.message, eventMailId: example.eventMailId, eventMail };
  });
  if (changed) saveNotifications(accountId, next);
  return changed ? next : rows;
}

/** Preview-only storage; reads are isolated by account and survive navigation/reload. */
export function loadNotifications(accountId: number, workspaceMails?: EventMailPreview[]): PreviewNotification[] {
  try {
    const raw = localStorage.getItem(notificationKey(accountId));
    if (raw) {
      const rows: unknown = JSON.parse(raw);
      if (Array.isArray(rows) && rows.every((r) => r && typeof r.id === 'string' && NOTIFICATION_KINDS.includes(r.kind) && typeof r.createdAt === 'string' && typeof r.target === 'string' && r.context?.ko && r.context?.en && r.message?.ko && r.message?.en && (r.readAt === null || typeof r.readAt === 'string') && (r.kind !== 'notice' || (r.notice?.title?.ko && r.notice?.title?.en && r.notice?.body?.ko && r.notice?.body?.en)))) return withEventAnnouncements(withRecipientExamples(rows, accountId), accountId, workspaceMails);
    }
  } catch { /* A blocked or stale browser store still permits an in-memory preview. */ }
  // The shared preview persona owns the examples. Other accounts start with an empty inbox.
  const rows = withEventAnnouncements(isNotificationPreviewAccount(accountId) ? createNotificationExamples() : [], accountId, workspaceMails);
  saveNotifications(accountId, rows);
  return rows;
}

export function notificationHref(row: PreviewNotification, locale: string) {
  const prefix = row.target.startsWith('/console/') ? '/proto' : `/proto/core/${locale}`;
  const separator = row.target.includes('?') ? '&' : '?';
  return `${prefix}${row.target}${separator}notification=${encodeURIComponent(row.id)}`;
}

export function notificationFeedbackExamples(accountId: number | undefined, author: string) {
  if (!isNotificationPreviewAccount(accountId)) return [];
  return loadNotifications(accountId!).filter((item) => item.kind === 'feedback').flatMap((row) => {
    const id = row.target.replace('/my/feedbacks/', '');
    const example = createNotificationFeedbackExample(id, author, row.createdAt);
    return example ? [example] : [];
  });
}

export function saveNotifications(accountId: number, rows: PreviewNotification[]): boolean {
  try {
    localStorage.setItem(notificationKey(accountId), JSON.stringify(rows));
    return true;
  } catch { return false; }
}
