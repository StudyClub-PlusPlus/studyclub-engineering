import { NotificationInbox } from '@core/components/NotificationInbox';
import type { Locale } from '@core/lib/content';

export default async function NotificationsPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  return <NotificationInbox locale={locale} />;
}
