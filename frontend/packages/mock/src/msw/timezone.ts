import { readSessionUser } from './utils';
export function mockLocalTime(instant: string, displayTimeZone: string) {
  const date = new Date(instant);
  const pacific = displayTimeZone === 'America/Vancouver' && date.getTime() >= Date.UTC(2026, 2, 8, 10);
  const timeZone = pacific ? 'Etc/GMT+7' : displayTimeZone;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'longOffset',
  }).formatToParts(date);
  const part = (name: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === name)?.value;
  const offset = part('timeZoneName')?.replace('GMT', '') || '+00:00';
  const short = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' })
    .formatToParts(date)
    .find((p) => p.type === 'timeZoneName')?.value;
  const abbreviation = pacific ? 'PCT' : displayTimeZone === 'Asia/Seoul' ? 'KST' : short;
  return {
    instant,
    displayTimeZone,
    localDate: `${part('year')}-${part('month')}-${part('day')}`,
    localTime: `${part('hour')}:${part('minute')}`,
    clock24: true,
    abbreviation: abbreviation && !/^GMT[+-]/.test(abbreviation) ? abbreviation : null,
    offsetLabel: `UTC${offset}`,
    dDay: null,
  };
}

export function mockViewerZone(request: Request) {
  const deviceZone = new URL(request.url).searchParams.get('timeZone') ?? 'Asia/Seoul';
  try {
    const profileZone = readSessionUser()?.timeZone;
    if (typeof profileZone === 'string') {
      return new Intl.DateTimeFormat('en', { timeZone: profileZone }).resolvedOptions().timeZone;
    }
  } catch {
    // 저장된 프로필 값이 유효하지 않으면 기기 시간대로 표시한다.
  }
  return deviceZone;
}

export function studyTimes<
  T extends { startAt: string | null; recruitDeadlineAt: string | null; recruitStatus: string | null },
>(study: T, displayTimeZone: string) {
  const deadline = study.recruitDeadlineAt && mockLocalTime(study.recruitDeadlineAt, displayTimeZone);
  const open = Boolean(study.recruitDeadlineAt && Date.now() < Date.parse(study.recruitDeadlineAt));
  const today = mockLocalTime(new Date().toISOString(), displayTimeZone).localDate;
  return {
    ...study,
    displayTimeZone,
    canApply: study.recruitStatus === 'RECRUITING' && open,
    recruitDeadlineFormatted: deadline
      ? { ...deadline, dDay: open ? (Date.parse(deadline.localDate) - Date.parse(today)) / 86400000 : null }
      : null,
    startAtFormatted: study.startAt ? mockLocalTime(study.startAt, displayTimeZone) : null,
  };
}
