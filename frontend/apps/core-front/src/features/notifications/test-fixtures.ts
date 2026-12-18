import { vi } from 'vitest';

import type { NotificationItem, NotificationSubject } from './schemas';

export const STUDY_SUBJECT: NotificationSubject = {
  kind: 'STUDY',
  studyId: 42,
  studyKind: 'STUDY',
  studyTitle: '파이썬 판다스 머신러닝 코딩',
  studyGroupId: 7,
  groupName: '목요일반',
  eventId: null,
  eventTitle: null,
  feedbackId: null,
  feedbackTitle: null,
};

export const EVENT_SUBJECT: NotificationSubject = {
  ...STUDY_SUBJECT,
  kind: 'EVENT',
  studyId: null,
  studyKind: null,
  studyTitle: null,
  studyGroupId: null,
  groupName: null,
  eventId: 7,
  eventTitle: '연말 네트워킹 밋업',
};

const TARGET = { studyId: 42, studyGroupId: 7, meetingId: null, eventId: null, feedbackId: null };

/** API 응답 그대로의 알림 한 줄 (파싱 전). */
export function rawItem(over: Record<string, unknown> = {}) {
  return {
    id: 9001,
    type: 'MEETINGS_RESCHEDULED',
    category: 'STUDY',
    createdAt: '2026-12-05T09:30:00Z',
    readAt: null,
    subject: STUDY_SUBJECT,
    payload: { count: 1, meetings: [{ meetingId: 311, meetingKind: 'REGULAR', meetingNumber: 3 }] },
    action: { type: 'NAVIGATE', destination: 'STUDY_SCHEDULE', target: TARGET },
    ...over,
  };
}

export function item(over: Record<string, unknown> = {}): NotificationItem {
  return rawItem(over) as unknown as NotificationItem;
}

export function page(items: unknown[], over: Record<string, unknown> = {}) {
  return {
    items,
    totalCount: items.length,
    unreadCount: items.filter((row) => (row as { readAt: string | null }).readAt === null).length,
    hasNext: false,
    nextCursor: null,
    availableCategories: ['STUDY', 'EVENT', 'FEEDBACK', 'ACCOUNT'],
    canMarkAllRead: true,
    ...over,
  };
}

type Reply = { status: number; body: unknown };
type Route = (url: URL, init: RequestInit | undefined) => Reply | undefined;

/** fetch 를 경로별 응답으로 바꾼다. 맞는 경로가 없으면 테스트가 실패하게 500 을 준다. */
export function stubApi(route: Route) {
  const fetch = vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(input, 'http://localhost');
    const reply = route(url, init) ?? { status: 500, body: { errorCode: 'UNEXPECTED', errorMessage: url.pathname } };
    return {
      ok: reply.status >= 200 && reply.status < 300,
      status: reply.status,
      text: async () => (reply.body === null ? '' : JSON.stringify(reply.body)),
    };
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
