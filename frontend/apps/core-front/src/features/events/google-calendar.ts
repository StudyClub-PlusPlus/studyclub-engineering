import type { Locale } from '@studyclub/types';

import type { ApiEventDetail } from './repository';
import { googleCalendarUrl } from '@/features/schedule/google-calendar';

type CalendarEvent = Pick<ApiEventDetail, 'title' | 'startsAt' | 'endsAt' | 'offline'>;
type CalendarRegistration = Pick<NonNullable<ApiEventDetail['myRegistration']>, 'channel' | 'onlineUrl'>;

const END_TIME_NOTE: Record<Locale, string> = {
  ko: '종료 시각은 아직 정해지지 않았어요.',
  en: 'End time to be confirmed.',
};

/**
 * 행사 한 건을 구글 캘린더 「일정 만들기」 화면으로 여는 주소. 장소는 행사 형식이 아니라 **내 신청의 참여 방식**을 따른다.
 * 종료 시각이 없으면 1시간짜리로 넣고 설명에 미정이라고 적는다. `effectiveEndsAt` 은 「다음 날 0시」라 일정이 하루로 늘어나서 쓰지 않는다.
 */
export function eventGoogleCalendarUrl(
  event: CalendarEvent,
  registration: CalendarRegistration,
  locale: Locale,
  pageUrl: string,
): string {
  const location = registration.channel === 'ONLINE' ? registration.onlineUrl : event.offline?.location;
  return googleCalendarUrl({
    title: event.title,
    start: new Date(event.startsAt),
    end: event.endsAt ? new Date(event.endsAt) : undefined,
    location,
    details: event.endsAt ? pageUrl : `${pageUrl}\n\n${END_TIME_NOTE[locale]}`,
  });
}
