import type { Locale } from '@studyclub/types';
import { formattingZone } from '@studyclub/utils';

import type { EventLocalTime } from './response-schema';
import { zoneAbbreviation } from '@/features/schedule/timezone';

export function formatEventInstant(iso: string, timeZone: string, locale: Locale): string {
  const at = new Date(iso);
  if (!Number.isFinite(at.getTime())) return iso;
  const loc = locale === 'ko' ? 'ko-KR' : 'en-US';
  const formatted = new Intl.DateTimeFormat(loc, {
    timeZone: formattingZone(timeZone, at),
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at);
  return `${formatted} ${zoneAbbreviation(timeZone, at)}`;
}

export function scheduleClock(time: EventLocalTime): string {
  return `${time.localTime} ${time.abbreviation ?? time.offsetLabel}`;
}

export function formatScheduleTime(time: EventLocalTime, locale: Locale): string {
  const date = new Intl.DateTimeFormat(locale === 'ko' ? 'ko-KR' : 'en-US', {
    timeZone: 'UTC',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  }).format(new Date(time.localDate));
  return `${date} ${scheduleClock(time)}`;
}
