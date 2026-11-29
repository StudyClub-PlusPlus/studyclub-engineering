import type { ApiEventDetail } from '@/features/events/repository';

export function eventChannels(format: ApiEventDetail['format']): Array<'ONLINE' | 'OFFLINE'> {
  if (format === 'HYBRID') return ['ONLINE', 'OFFLINE'];
  return [format];
}
