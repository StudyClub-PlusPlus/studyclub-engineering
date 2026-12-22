import type { Metadata } from 'next';

import { NotificationInbox } from '@/features/notifications/components/NotificationInbox';

export const metadata: Metadata = { title: '내 알림함' };

export default function MyNotificationsPage() {
  return <NotificationInbox />;
}
