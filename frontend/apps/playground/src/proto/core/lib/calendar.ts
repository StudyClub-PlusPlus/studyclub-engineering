import { meetingWindow, meetingsOf } from '@core/lib/attendance';
import { t } from '@core/lib/i18n';
import { lifeStatus } from '@core/lib/joined';
import { isKickoff, meetingLabel, type ProtoMeeting } from '@core/lib/meetings';
import type { Locale, Study } from '@studyclub/types';

const SESSION_DURATION_MS = 60 * 60_000;

export function calendarEvent(study: Study, meeting: ProtoMeeting, start: Date, locale: Locale) {
  const label = isKickoff(meeting)
    ? locale === 'en'
      ? 'Kickoff'
      : '킥오프'
    : locale === 'en'
      ? `Session ${meeting.no}`
      : meetingLabel(meeting);
  const topic = meeting.title === meetingLabel(meeting) ? label : meeting.title;
  return {
    title: [t(study.title, locale), label, topic]
      .filter((part, index, parts) => part && parts.indexOf(part) === index)
      .join(' '),
    start,
    end: new Date(start.getTime() + SESSION_DURATION_MS),
  };
}

export type PreviewCalendarEvent = { title: string; start: number; end: number };

export function upcomingCalendarEvents(studies: Study[], locale: Locale, now = Date.now()) {
  const events: Record<string, PreviewCalendarEvent> = {};
  for (const study of studies) {
    if (lifeStatus(study) === 'ended') continue;
    for (const meeting of meetingsOf(study)) {
      const { start } = meetingWindow(study, meeting);
      if (start.getTime() + SESSION_DURATION_MS <= now) continue;
      const event = calendarEvent(study, meeting, start, locale);
      events[`${study.id}/${meeting.id}`] = { title: event.title, start: start.getTime(), end: event.end.getTime() };
    }
  }
  return events;
}

export function calendarSummary(studies: Study[], locale: Locale, subscribed: boolean, now = Date.now()) {
  const included = studies.filter((study) => lifeStatus(study) !== 'ended');
  const en = locale === 'en';
  const count = included.length;
  const studyLabel = en ? `${count} ${count === 1 ? 'study' : 'studies'}` : `스터디 ${count}개`;
  if (subscribed) {
    const preview = included.sort((a, b) => a.study_id - b.study_id).slice(0, 2);
    const names = preview.map((study) => t(study.title, locale)).join(', ');
    const remaining = count - preview.length;
    return {
      title: en ? `${studyLabel} connected` : `${studyLabel} 연동 중`,
      detail: remaining > 0 ? names + (en ? ` and ${remaining} more` : ` 외 ${remaining}개`) : names,
    };
  }

  const sessionCount = Object.keys(upcomingCalendarEvents(studies, locale, now)).length;
  return {
    title: en ? `${studyLabel} to connect` : `연동할 ${studyLabel}`,
    detail: en
      ? `${sessionCount} ${sessionCount === 1 ? 'event' : 'events'} will appear on your calendar`
      : `캘린더에 표시될 일정 ${sessionCount}개`,
  };
}

export function googleEventUrl(event: { title: string; start: Date; end?: Date; location?: string }, details?: string) {
  const stamp = (d: Date) =>
    d
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}Z$/, 'Z');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${stamp(event.start)}/${stamp(event.end ?? new Date(event.start.getTime() + SESSION_DURATION_MS))}`,
  });
  if (event.location) params.set('location', event.location);
  if (details) params.set('details', details);
  return `https://calendar.google.com/calendar/render?${params}`;
}
