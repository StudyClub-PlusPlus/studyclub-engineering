'use client';

import type { ReactNode } from 'react';

import type { UseQueryResult } from '@tanstack/react-query';

import { NotificationReadReceipt } from '@/features/notifications/components/NotificationReadReceipt';
import { NotificationUnavailable } from '@/features/notifications/components/NotificationUnavailable';
import { useNotificationRefresh } from '@/features/notifications/use-notification-refresh';
import { useManage } from '@/features/schedule/StudyManageShell';

type DestinationQuery = Pick<UseQueryResult, 'isError' | 'isSuccess' | 'isFetching' | 'isPaused' | 'refetch'>;

// 공통 정보가 떠도 탭의 본문은 별도 요청이다. 알림으로 열 때는 본문에 필요한 조회만 기다린다.
export function StudyNotificationDestination({
  queries,
  children,
}: {
  queries: [DestinationQuery] | [DestinationQuery, DestinationQuery];
  children: ReactNode;
}) {
  const { locale, notificationId, checkingAccess } = useManage();
  const checking = useNotificationRefresh(notificationId, queries[0].refetch, queries[1]?.refetch);
  const fromNotification = Boolean(notificationId);
  if (fromNotification) {
    if (queries.some((query) => query.isError)) return <NotificationUnavailable kind='study' locale={locale} />;
    if (checkingAccess || checking || queries.some((query) => !query.isSuccess || query.isFetching || query.isPaused)) {
      return <p className='py-16 text-center type-body-sm text-fg-muted'>불러오는 중…</p>;
    }
  }
  return (
    <>
      {fromNotification && <NotificationReadReceipt />}
      {children}
    </>
  );
}
