import { useEffect, useRef } from 'react';

import { type QueryClient, useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';

import { clearInboxViews } from './inbox-view';
import {
  getNotificationContent,
  getNotifications,
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationQuery,
} from './repository';
import type { NotificationCategory, NotificationPage, UnreadCount } from './schemas';

/** 계정마다 캐시를 나눈다 — 로그아웃 뒤 다른 계정으로 들어와도 앞 계정의 알림이 보이지 않게. */
export const notificationKeys = {
  all: ['notifications'] as const,
  account: (accountId: number) => [...notificationKeys.all, accountId] as const,
  unreadCount: (accountId: number) => [...notificationKeys.account(accountId), 'unread-count'] as const,
  recent: (accountId: number) => [...notificationKeys.account(accountId), 'recent'] as const,
  inboxes: (accountId: number) => [...notificationKeys.account(accountId), 'inbox'] as const,
  inbox: (accountId: number, unreadOnly: boolean, category: NotificationCategory | null) =>
    [...notificationKeys.inboxes(accountId), { unreadOnly, category }] as const,
  content: (accountId: number, notificationId: number) =>
    [...notificationKeys.account(accountId), 'content', notificationId] as const,
};

export function sameCategories(a: NotificationCategory[], b: NotificationCategory[]) {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

// 권한이 달라진 목록은 갱신 실패 시에도 다시 표시하면 안 된다. 비활성 필터의 이전 페이지와 커서도 함께 버린다.
function resetStaleLists(qc: QueryClient, accountId: number, available: NotificationCategory[]) {
  const changed = (page?: NotificationPage) => !!page && !sameCategories(page.availableCategories, available);
  const recentKey = notificationKeys.recent(accountId);
  if (changed(qc.getQueryData<NotificationPage>(recentKey))) void qc.resetQueries({ queryKey: recentKey });
  const inboxes = qc.getQueriesData<InfiniteData<NotificationPage>>({ queryKey: notificationKeys.inboxes(accountId) });
  for (const [key, data] of inboxes) {
    if (!data?.pages.some(changed)) continue;
    const { category } = key[3] as NotificationQuery;
    if (category && !available.includes(category)) qc.removeQueries({ queryKey: key, exact: true });
    else void qc.resetQueries({ queryKey: key, exact: true });
  }
}

// 개수 조회가 실패하거나 목록만 갱신돼도 새 권한이 반영되어야 한다.
async function fetchPage(qc: QueryClient, accountId: number, options: NotificationQuery, signal: AbortSignal) {
  const key = notificationKeys.unreadCount(accountId);
  const before = qc.getQueryData<UnreadCount>(key);
  const page = await getNotifications(options, signal);
  const count = qc.getQueryData<UnreadCount>(key);
  // 요청 중에 이미 새 권한이 도착했다면 늦게 온 이전 목록이 되돌리지 않게 한다.
  const scopeChanged = count && before && !sameCategories(before.availableCategories, count.availableCategories);
  if (!signal.aborted && !scopeChanged) {
    const { availableCategories, unreadCount, canMarkAllRead } = page;
    qc.setQueryData<UnreadCount>(key, { availableCategories, unreadCount, canMarkAllRead });
  }
  return page;
}

/**
 * 헤더 배지 · 탭 복귀용 미읽음 수. 소켓 · 폴링 없이 탭이 다시 활성화될 때 다시 읽는다. 실패하면 react-query 가
 * 이전 값을 그대로 두므로 0 으로 덮지 않는다 (plan 「갱신」).
 */
export function useUnreadNotificationCount(accountId: number | null) {
  const qc = useQueryClient();
  const count = useQuery({
    queryKey: notificationKeys.unreadCount(accountId ?? 0),
    queryFn: async ({ signal }) => {
      const key = notificationKeys.unreadCount(accountId!);
      const before = qc.getQueryData<UnreadCount>(key);
      const count = await getUnreadNotificationCount(signal);
      const current = qc.getQueryData<UnreadCount>(key);
      // 늦게 끝난 별도 개수 조회가 그 사이 목록·읽음 응답으로 갱신한 개수를 덮지 않게 한다.
      if (!current || current === before) return count;
      // 기존 범위를 유지한 목록 뒤에 권한 변경 응답이 올 수도 있다.
      if (before && sameCategories(before.availableCategories, current.availableCategories) &&
          !sameCategories(current.availableCategories, count.availableCategories)) return count;
      return current;
    },
    enabled: accountId !== null,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });
  const available = count.data?.availableCategories;
  const lastScope = useRef<NotificationCategory[] | null>(null);
  useEffect(() => {
    if (accountId === null || !available) return;
    if (lastScope.current && !sameCategories(lastScope.current, available)) {
      qc.removeQueries({ queryKey: [...notificationKeys.account(accountId), 'content'] });
      clearInboxViews(accountId);
    }
    lastScope.current = available;
    resetStaleLists(qc, accountId, available);
  }, [qc, accountId, available]);
  return count;
}

/** 헤더 패널의 최근 20건. 이어보기 없이 첫 페이지만. */
export function useRecentNotifications(accountId: number | null, enabled: boolean) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: notificationKeys.recent(accountId ?? 0),
    queryFn: ({ signal }) => fetchPage(qc, accountId!, { unreadOnly: false, category: null }, signal),
    refetchOnWindowFocus: true,
    enabled: enabled && accountId !== null,
    staleTime: 0,
  });
}

/**
 * 내 알림함은 필터별로 20건씩 이어 본다. 같은 권한으로 필터에 복귀하면 캐시된 페이지를 유지하며 최신 목록을 갱신한다. 탭을 다시 활성화하면
 * 목록도 다시 읽는다 — 다른 기기에서 읽은 알림이 개수만 바뀌고 목록에 남지 않게 (PR #606 리뷰).
 */
export function useNotificationsInfinite(
  accountId: number | null,
  unreadOnly: boolean,
  category: NotificationCategory | null,
) {
  const qc = useQueryClient();
  return useInfiniteQuery({
    queryKey: notificationKeys.inbox(accountId ?? 0, unreadOnly, category),
    queryFn: ({ pageParam, signal }) => fetchPage(qc, accountId!, { unreadOnly, category, cursor: pageParam }, signal),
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
    queryFn: ({ signal }) => getNotificationContent(notificationId!, signal),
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
    queryKey: notificationKeys.inboxes(accountId),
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
  const scope = () => accountId === null ? undefined :
    qc.getQueryData<UnreadCount>(notificationKeys.unreadCount(accountId))?.availableCategories;
  return useMutation({
    networkMode: 'always',
    mutationFn: (notificationId: number) => markNotificationRead(notificationId),
    onMutate: scope,
    onSuccess: (res, _id, previous) => {
      if (accountId === null || (previous && previous !== scope())) return;
      applyRead(qc, accountId, res.notificationId, res.readAt, res.unreadCount);
    },
  });
}

export function useMarkAllNotificationsRead(accountId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    // 기본 online 모드는 오프라인 요청을 일시 정지했다가 연결 복구 시 자동 실행한다.
    networkMode: 'always',
    retry: false,
    mutationFn: ({ key, signal }: { key: string; signal: AbortSignal }) => markAllNotificationsRead(key, signal),
    onSuccess: (_result, { signal }) => {
      if (accountId !== null && !signal.aborted) void qc.invalidateQueries({ queryKey: notificationKeys.account(accountId) });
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
