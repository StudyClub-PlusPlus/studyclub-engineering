import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';

import {
  getNotificationContent,
  getNotifications,
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
  NOTIFICATION_PAGE_SIZE,
} from './repository';
import type { NotificationCategory, NotificationPage, UnreadCount } from './schemas';

/** 계정마다 캐시를 나눈다 — 로그아웃 뒤 다른 계정으로 들어와도 앞 계정의 알림이 보이지 않게. */
export const notificationKeys = {
  all: ['notifications'] as const,
  account: (accountId: number) => [...notificationKeys.all, accountId] as const,
  unreadCount: (accountId: number) => [...notificationKeys.account(accountId), 'unread-count'] as const,
  recent: (accountId: number) => [...notificationKeys.account(accountId), 'recent'] as const,
  inbox: (accountId: number, unreadOnly: boolean, category: NotificationCategory | null) =>
    [...notificationKeys.account(accountId), 'inbox', { unreadOnly, category }] as const,
  content: (accountId: number, notificationId: number) =>
    [...notificationKeys.account(accountId), 'content', notificationId] as const,
};

/**
 * 헤더 배지 · 탭 복귀용 미읽음 수. 소켓 · 폴링 없이 탭이 다시 활성화될 때 다시 읽는다. 실패하면 react-query 가
 * 이전 값을 그대로 두므로 0 으로 덮지 않는다 (plan 「갱신」).
 */
export function useUnreadNotificationCount(accountId: number | null) {
  return useQuery({
    queryKey: notificationKeys.unreadCount(accountId ?? 0),
    queryFn: getUnreadNotificationCount,
    enabled: accountId !== null,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });
}

/** 헤더 패널의 최근 20건. 이어보기 없이 첫 페이지만. */
export function useRecentNotifications(accountId: number | null, enabled: boolean) {
  return useQuery({
    queryKey: notificationKeys.recent(accountId ?? 0),
    queryFn: () => getNotifications({ unreadOnly: false, category: null, limit: NOTIFICATION_PAGE_SIZE }),
    enabled: enabled && accountId !== null,
    staleTime: 0,
  });
}

/**
 * 내 알림함 — 20건씩 커서 이어보기. 필터가 바뀌면 키가 바뀌어 커서 없이 첫 페이지부터 다시 읽는다. 탭을 다시 활성화하면
 * 목록도 다시 읽는다 — 다른 기기에서 읽은 알림이 개수만 바뀌고 목록에 남지 않게 (PR #606 리뷰).
 */
export function useNotificationsInfinite(
  accountId: number | null,
  unreadOnly: boolean,
  category: NotificationCategory | null,
) {
  return useInfiniteQuery({
    queryKey: notificationKeys.inbox(accountId ?? 0, unreadOnly, category),
    queryFn: ({ pageParam }) => getNotifications({ unreadOnly, category, cursor: pageParam }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last.hasNext ? last.nextCursor : undefined),
    enabled: accountId !== null,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
}

export function useNotificationContent(accountId: number | null, notificationId: number | null) {
  return useQuery({
    queryKey: notificationKeys.content(accountId ?? 0, notificationId ?? 0),
    queryFn: () => getNotificationContent(notificationId!),
    enabled: accountId !== null && notificationId !== null,
    retry: false,
    staleTime: 60_000,
  });
}

/** 받은 미읽음 수 · 읽음 시각을 캐시에 바로 반영한다. 목록은 다시 읽지 않는다 — 보던 위치가 흔들리지 않게. */
function applyRead(
  qc: ReturnType<typeof useQueryClient>,
  accountId: number,
  notificationId: number,
  readAt: string,
  unreadCount: number,
) {
  qc.setQueryData<UnreadCount>(notificationKeys.unreadCount(accountId), (prev) =>
    prev ? { ...prev, unreadCount, canMarkAllRead: unreadCount > 0 } : prev,
  );
  const markPage = (page: NotificationPage): NotificationPage => ({
    ...page,
    unreadCount,
    canMarkAllRead: unreadCount > 0,
    items: page.items.map((item) => (item.id === notificationId && !item.readAt ? { ...item, readAt } : item)),
  });
  qc.setQueryData<NotificationPage>(notificationKeys.recent(accountId), (prev) => (prev ? markPage(prev) : prev));
  for (const [key, data] of qc.getQueriesData<InfiniteData<NotificationPage>>({
    queryKey: [...notificationKeys.account(accountId), 'inbox'],
  })) {
    if (!data) continue;
    const wasUnread = data.pages.some((page) => page.items.some((item) => item.id === notificationId && !item.readAt));
    const pages = data.pages.map(markPage);
    // 안 읽음 필터 목록에서 미읽음이 읽음으로 바뀌면 그 줄이 빠지므로 「N개의 알림」도 하나 준다 — 남은 줄 없이 「1개의
    // 알림」이 보이지 않게 (PR #606 리뷰). totalCount 는 첫 페이지 값만 화면이 쓴다
    const unreadOnly = (key[3] as { unreadOnly?: boolean } | undefined)?.unreadOnly === true;
    if (unreadOnly && wasUnread && pages[0]) {
      pages[0] = { ...pages[0], totalCount: Math.max(0, pages[0].totalCount - 1) };
    }
    qc.setQueryData<InfiniteData<NotificationPage>>(key, { ...data, pages });
  }
}

export function useMarkNotificationRead(accountId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (notificationId: number) => markNotificationRead(notificationId),
    onSuccess: (res) => {
      if (accountId !== null) applyRead(qc, accountId, res.notificationId, res.readAt, res.unreadCount);
    },
  });
}

export function useMarkAllNotificationsRead(accountId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (idempotencyKey: string) => markAllNotificationsRead(idempotencyKey),
    onSuccess: () => {
      if (accountId !== null) void qc.invalidateQueries({ queryKey: notificationKeys.account(accountId) });
    },
  });
}

/** 패널 열기 · 알림함 진입 · 탭 재활성화 때 개수와 목록을 다시 읽게 한다. */
export function useRefreshNotifications(accountId: number | null) {
  const qc = useQueryClient();
  return () => {
    if (accountId === null) return;
    void qc.invalidateQueries({ queryKey: notificationKeys.account(accountId) });
  };
}
