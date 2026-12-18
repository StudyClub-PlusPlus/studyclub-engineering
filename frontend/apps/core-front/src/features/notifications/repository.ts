import { z } from 'zod';

import {
  markAllReadSchema,
  markReadSchema,
  notificationContentSchema,
  notificationPageSchema,
  NOTIFICATION_ERROR_CODES,
  unreadCountSchema,
  type NotificationCategory,
  type NotificationErrorCode,
} from './schemas';
import { ApiError, http } from '@/lib/http';


/** 한 번에 읽는 알림 수. 서버 상한도 20 이다 (spec 「내 알림 목록」). */
export const NOTIFICATION_PAGE_SIZE = 20;

export type NotificationQuery = {
  unreadOnly: boolean;
  category: NotificationCategory | null;
  cursor?: string | null;
  limit?: number;
};

export function getNotifications({ unreadOnly, category, cursor, limit = NOTIFICATION_PAGE_SIZE }: NotificationQuery, signal?: AbortSignal) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (unreadOnly) params.set('unreadOnly', 'true');
  if (category) params.set('category', category);
  // 이어보기는 커서 하나만 넘긴다. 커서 안에 첫 조회의 스냅샷 경계가 들어 있다
  if (cursor) params.set('cursor', cursor);
  return http(`/api/me/notifications?${params}`, notificationPageSchema, { signal });
}

export function getUnreadNotificationCount(signal?: AbortSignal) {
  return http('/api/me/notifications/unread-count', unreadCountSchema, { signal });
}

export function getNotificationContent(notificationId: number, signal?: AbortSignal) {
  return http(`/api/me/notifications/${notificationId}/content`, notificationContentSchema, { signal });
}

export function markNotificationRead(notificationId: number) {
  return http(`/api/me/notifications/${notificationId}/read`, markReadSchema, { method: 'PUT' });
}

export function markAllNotificationsRead(idempotencyKey: string, signal: AbortSignal) {
  return http('/api/me/notifications/read-all', markAllReadSchema, {
    method: 'POST',
    signal,
    headers: { 'Idempotency-Key': idempotencyKey },
  });
}

const errorBodySchema = z.object({ errorCode: z.string() });

/** 이 스펙의 오류 코드면 그 코드, 아니면 null. 화면은 이 값으로만 분기한다. */
export function notificationErrorCode(error: unknown): NotificationErrorCode | null {
  if (!(error instanceof ApiError)) return null;
  const parsed = errorBodySchema.safeParse(error.body);
  if (!parsed.success) return null;
  const code = parsed.data.errorCode;
  return (NOTIFICATION_ERROR_CODES as readonly string[]).includes(code) ? (code as NotificationErrorCode) : null;
}
