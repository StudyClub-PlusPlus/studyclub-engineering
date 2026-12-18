'use client';

import Link from 'next/link';

import type { StudyclubEvent, Locale } from '@studyclub/types';
import { MapPin, ChevronRight } from 'lucide-react';

import { track } from '@/lib/analytics';
import { m, t } from '@/lib/i18n';

function dateParts(iso: string, locale: Locale) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return { mon: iso, day: '', year: '', time: '' };
  const loc = locale === 'ko' ? 'ko-KR' : 'en-US';
  return {
    mon: d.toLocaleDateString(loc, { month: 'short' }),
    day: d.toLocaleDateString(loc, { day: 'numeric' }),
    year: String(d.getFullYear()),
    time: iso.includes('T') ? d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' }) : '',
  };
}

// 행사 목록의 한 "행". (카드 그리드가 아니라 리스트형)
export function EventRow({
  event,
  locale,
  source = 'landing',
}: {
  event: StudyclubEvent;
  locale: Locale;
  source?: 'landing' | 'events_list';
}) {
  const parts = dateParts(event.date, locale);
  // 연도만 아는 행사는 월·일을 지어내지 않는다 — 박스에 연도만
  const { mon, day, year, time } =
    event.datePrecision === 'year' ? { mon: '', day: parts.year, year: '', time: '' } : parts;
  const typeLabel = m(`event_type.${event.type}`, locale);
  const locationLabel = event.location ? t(event.location, locale) : '';
  const showLocation = Boolean(locationLabel) && locationLabel.trim().toLowerCase() !== typeLabel.trim().toLowerCase();
  const isPast = event.datePrecision !== 'year' && /^\d{4}-\d{2}-\d{2}/.test(event.date) && event.date.slice(0, 10) < new Date().toISOString().slice(0, 10);
  return (
    <Link
      href={`/${locale}/events/${event.id}`}
      className='group flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-(--color-surface-subtle) sm:px-5'
      onClick={() =>
        track({
          name: 'Event Card Clicked',
          props: { event_id: String(event.id), event_title_ko: event.title.ko, source },
        })
      }
    >
      {/* 날짜 박스 */}
      <div
        className='flex w-14 shrink-0 flex-col items-center justify-center rounded-xl py-1.5 text-center'
        style={{ background: 'var(--color-brand-subtle)', color: 'var(--color-brand)' }}
      >
        {mon && <span className='type-label-sm'>{mon}</span>}
        <span className='type-title-md'>{day}</span>
        {year && <span className='mt-0.5 type-label-sm opacity-70'>{year}</span>}
      </div>

      {/* 본문 */}
      <div className='min-w-0 flex-1'>
        <div className='flex items-center gap-2 type-label-sm text-(--color-fg-faint)'>
          <span
            className='rounded-full px-2 py-0.5 font-semibold'
            style={{ color: 'var(--color-brand)', background: 'var(--color-brand-subtle)' }}
          >
            {typeLabel}
          </span>
          {isPast && (
            <span className='rounded-full bg-surface-2 px-2 py-0.5 font-semibold text-fg-muted'>
              {m('status.closed', locale)}
            </span>
          )}
          {time && <span>{time}</span>}
          {showLocation && (
            <span className='flex items-center gap-0.5'>
              <MapPin size={11} /> {locationLabel}
            </span>
          )}
        </div>
        <h3 className='mt-1 truncate type-title-md'>{t(event.title, locale)}</h3>
        <p className='truncate type-body-sm text-(--color-fg-muted)'>{t(event.summary, locale)}</p>
      </div>

      <ChevronRight
        size={18}
        className='shrink-0 text-(--color-fg-faint) transition-transform group-hover:translate-x-0.5'
      />
    </Link>
  );
}

// 이전 이름 호환 (행으로 렌더).
export const EventCard = EventRow;
