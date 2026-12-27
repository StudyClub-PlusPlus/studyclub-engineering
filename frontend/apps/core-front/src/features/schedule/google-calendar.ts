// ponytail: 회차 응답에 길이가 없어 늘 1시간으로 넣는다. 회차 길이가 생기면 minutes 로 넘긴다
const DEFAULT_MINUTES = 60;

const utcStamp = (d: Date) =>
  d
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');

/** 구글 캘린더 「일정 만들기」 화면 주소. 로그인한 사람의 캘린더에 사람이 직접 저장한다. */
export function googleCalendarUrl({
  title,
  start,
  end,
  minutes = DEFAULT_MINUTES,
  location,
  details,
}: {
  title: string;
  start: Date;
  /** 주면 minutes 대신 이 시각으로 끝낸다 */
  end?: Date;
  minutes?: number;
  location?: string | null;
  details?: string | null;
}): string {
  const until = end ?? new Date(start.getTime() + minutes * 60_000);
  const params = new URLSearchParams({ action: 'TEMPLATE', text: title, dates: `${utcStamp(start)}/${utcStamp(until)}` });
  if (location) params.set('location', location);
  if (details) params.set('details', details);
  return `https://calendar.google.com/calendar/render?${params}`;
}
