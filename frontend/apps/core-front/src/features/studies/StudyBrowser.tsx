'use client';

import { useEffect, useRef, useState } from 'react';

import type { Locale, Study } from '@studyclub/types';
import { Button, FilterChip, Segmented, TimeZonePicker } from '@studyclub/ui';
import { CATEGORY_DISPLAY, isNamedTimeZone, recruitmentLocationLabel } from '@studyclub/utils';
import { Search, X } from 'lucide-react';

import { StudyListCard } from './StudyListCard';
import { StudyFeedbackButton } from '@/features/feedback/StudyFeedbackButton';
import { useRecruitmentZones, useStudies } from '@/features/studies/queries';
import type { StudyPhaseFilter, StudySearch, StudyTimezoneFilter } from '@/features/studies/types';
import { track, type AnalyticsEvent } from '@/lib/analytics';
import { m, t } from '@/lib/i18n';
import { useUrlState } from '@/lib/use-url-state';

type RecruitmentFilter = 'all' | StudyPhaseFilter;
type TimezoneFilter = 'all' | StudyTimezoneFilter;

const RECRUITMENT_OPTIONS: { value: RecruitmentFilter; label: string }[] = [
  { value: 'all', label: 'ì „ì²´' },
  { value: 'recruiting', label: 'ëª¨ì§‘ ì¤‘' },
  { value: 'ongoing', label: 'ì§„í–‰ ì¤‘' },
  { value: 'closed', label: 'ì¢…ë£Œ' },
];
/** ê°’ì€ API enum(`AI_ML` â€¦), ë¼ë²¨ì€ í™”ë©´ í‘œê¸°. ìˆœì„œëŠ” `CATEGORY_DISPLAY` ì„ ì–¸ ìˆœì„œ. */
const CATEGORY_OPTIONS: { value: string; label: string }[] = [
  { value: 'all', label: 'ì „ì²´' },
  ...Object.entries(CATEGORY_DISPLAY).map(([value, label]) => ({ value, label })),
];
function FilterOption({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <FilterChip selected={active} selectMode='single' onClick={onClick}>
      {children}
    </FilterChip>
  );
}

/** URL ì¿¼ë¦¬ â€” `?q=react&status=recruiting&category=AI_ML&tz=KST`. ê¸°ë³¸ê°’ì€ ì‹£ì§€ ì•ŠëŠ”ë‹¤. */
const URL_DEFAULTS = { q: '', status: 'all', category: 'all', tz: 'all' };
const URL_ALLOWED = {
  status: RECRUITMENT_OPTIONS.map((o) => o.value),
  category: CATEGORY_OPTIONS.map((o) => o.value),
};

function FilterRow({ children, ...rest }: React.ComponentPropsWithoutRef<'div'>) {
  return (
    <div {...rest} className='flex flex-wrap gap-1.5'>
      {children}
    </div>
  );
}

/**
 * ìŠ¤í„°ë”” ëª©ë¡ + í•„í„°. í•„í„°ëŠ” **ì„œë²„ê°€** í•œë‹¤ â€” ì¡°ê±´ì´ ë°”ë€Œë©´ `/api/studies` ë¥¼ ë‹¤ì‹œ ë¶€ë¥¸ë‹¤.
 * ì²« í™”ë©´ì€ ì„œë²„ ì»´í¬ë„ŒíŠ¸ê°€ ê¸°ë³¸ ì¡°ê±´ìœ¼ë¡œ ë°›ì•„ ë‘” `studies` ë¥¼ ê·¸ëŒ€ë¡œ ì“´ë‹¤.
 */
export function StudyBrowser({
  studies: initial,
  locale,
}: {
  studies?: Study[];
  locale: Locale;
}) {
  // ì¡°ê±´ì€ URL ì´ ì •ë³¸ì´ë‹¤ â€” ìŠ¤í„°ë””ë¥¼ ì—´ì—ˆë‹¤ ë’¤ë¡œ ì™€ë„ ê±¸ì–´ ë‘” ì¡°ê±´ì´ ê·¸ëŒ€ë¡œë‹¤
  const [filters, setFilters] = useUrlState(URL_DEFAULTS, URL_ALLOWED);
  const query = filters.q;
  const recruitment = filters.status as RecruitmentFilter;
  const category = filters.category;
  const timezone = isNamedTimeZone(filters.tz) ? filters.tz : 'all';
  const candidates = useRecruitmentZones();
  useEffect(() => {
    if (
      candidates.isSuccess &&
      filters.tz !== 'all' &&
      !candidates.data.items.some((item) => item.timeZone === filters.tz)
    )
      setFilters({ tz: 'all' });
  }, [candidates.isSuccess, candidates.data, filters.tz, setFilters]);
  const zoneOptions = (candidates.data?.items ?? []).map((item) => ({
    value: item.timeZone,
    label: locale === 'ko' ? item.recruitmentZoneShortLabel : recruitmentLocationLabel(item.timeZone, locale),
  }));
  // ìž…ë ¥ì¹¸ì˜ ê¸€ìžë§Œ í™”ë©´ state â€” EnterÂ·ê²€ìƒ‰ ë²„íŠ¼ìœ¼ë¡œ í™•ì •í•  ë•Œ URL ì— ì“´ë‹¤
  const [input, setInput] = useState(query);

  const search: StudySearch = {
    keyword: query.trim() || undefined,
    status: recruitment === 'all' ? undefined : recruitment,
    recruitmentZone: timezone === 'all' ? undefined : timezone,
    category: category === 'all' ? undefined : category,
  };
  // ì²« í™”ë©´ì€ ì„œë²„ê°€ ê¸°ë³¸ ì¡°ê±´ìœ¼ë¡œ ë°›ì•„ ë’€ë‹¤(initial) â€” ê°™ì€ ì¡°ê±´ì´ë©´ ë‹¤ì‹œ ë¶€ë¥´ì§€ ì•ŠëŠ”ë‹¤.
  // ëŠ¦ê²Œ ì˜¨ ì´ì „ ì‘ë‹µì´ ìƒˆ ê²°ê³¼ë¥¼ ë®ëŠ” ë¬¸ì œëŠ” ì¿¼ë¦¬ í‚¤ê°€ ì¡°ê±´ë³„ë¡œ ê°ˆë ¤ ìƒê¸°ì§€ ì•ŠëŠ”ë‹¤.
  const { data, isFetching, isError } = useStudies(search, initial);
  const studies = data ?? initial ?? [];
  const loading = isFetching;
  const failed = isError;

  // ê²°ê³¼ ìˆ˜ëŠ” ìƒˆ ì¡°ê±´ì˜ ì‘ë‹µì´ ì™€ì•¼ ì•ˆë‹¤ â€” í´ë¦­ ìˆœê°„ì˜ studies ëŠ” ì´ì „ ì¡°ê±´ì˜ ëª©ë¡ì´ë‹¤.
  // ì¡°ê±´ì´ ë°”ë€Œê³  ë¡œë”©ì´ ëë‚˜ë©´ ê·¸ë•Œ ë³´ë‚¸ë‹¤. ì‹¤íŒ¨í•œ ì¡°íšŒëŠ” ë³´ë‚´ì§€ ì•ŠëŠ”ë‹¤(ê²°ê³¼ ìˆ˜ê°€ ì—†ë‹¤).
  const searchKey = JSON.stringify(search);
  const pendingTrack = useRef<{ fromKey: string; build: (resultCount: number) => AnalyticsEvent } | null>(null);
  const trackAfterLoad = (build: (resultCount: number) => AnalyticsEvent) => {
    pendingTrack.current = { fromKey: searchKey, build };
  };
  useEffect(() => {
    const pending = pendingTrack.current;
    if (!pending || loading || searchKey === pending.fromKey) return;
    pendingTrack.current = null;
    if (!failed) track(pending.build(studies.length));
  }, [searchKey, loading, failed, studies.length]);

  const hasQuery = query.trim().length > 0;
  const commitSearch = () => {
    if (input.trim() !== query.trim()) {
      const queryLength = input.trim().length;
      trackAfterLoad((count) => ({
        name: 'Study Searched',
        props: { query_length: queryLength, result_count: count, has_results: count > 0 },
      }));
    }
    setFilters({ q: input });
  };
  const clearSearch = () => {
    setInput('');
    setFilters(URL_DEFAULTS);
  };

  return (
    <div>
      {/*
        ì¸µë§ˆë‹¤ ë‹¤ë¥¸ ëª¨ì–‘ì„ ì“´ë‹¤. ìƒë‹¨ ì‚¬ì´íŠ¸ ë©”ë‰´ê°€ ì´ë¯¸ ë°‘ì¤„ íƒ­ì´ë¼, ì—¬ê¸°ì„œë„ ë°‘ì¤„ì„ ì“°ë©´
        ê°™ì€ ìœ„ê³„ë¡œ ì½ížŒë‹¤. ìƒíƒœëŠ” **ì„¸ê·¸ë¨¼íŠ¸**, ì¹´í…Œê³ ë¦¬ëŠ” **í…Œë‘ë¦¬ ì¹©**.
      */}
      <div className='mb-6 flex flex-col gap-4'>
        <div className='flex flex-wrap items-center justify-start gap-3'>
          <Segmented
            shape='pill'
            aria-label='ëª¨ì§‘ ìƒíƒœ'
            value={recruitment}
            options={RECRUITMENT_OPTIONS}
            onChange={(value) => {
              if (value !== recruitment) {
                trackAfterLoad((count) => ({
                  name: 'Study Filter Tab Changed',
                  props: {
                    tab: value as 'all' | 'recruiting' | 'ongoing' | 'closed',
                    result_count: count,
                    category: filters.category,
                  },
                }));
              }
              setFilters({ status: value });
            }}
            className='shrink-0'
          />
          <div>
            <TimeZonePicker
              className='w-40'
              size='sm'
              label='ëª¨ì§‘ ì‹œê°„ëŒ€ í•„í„°'
              hideLabel
              value={timezone}
              options={[{ value: 'all', label: 'ì‹œê°„ëŒ€ ì „ì²´' }, ...zoneOptions]}
              onChange={(tz) => setFilters({ tz: tz as TimezoneFilter })}
            />
            {candidates.isError && (
              <Button size='sm' variant='tertiary' onClick={() => void candidates.refetch()}>
                ì‹œê°„ëŒ€ ë‹¤ì‹œ ë¶ˆëŸ¬ì˜¤ê¸°
              </Button>
            )}
          </div>
          <div className='flex w-full min-w-0 items-center gap-2 sm:ml-auto sm:w-auto sm:focus-within:flex-1 lg:focus-within:max-w-[28rem]'>
            <div className='relative flex h-9 min-w-0 flex-1 items-center rounded-pill border border-border bg-bg px-1 transition-[border-color,width] duration-200 focus-within:border-border-interactive sm:w-[200px]'>
              <input
                // ui-native: ëŠ˜ì–´ë‚˜ëŠ” ì•Œì•½ ê²€ìƒ‰ì°½ â€” ì§€ìš°ê¸° Â· ê²€ìƒ‰ ë‹¨ì¶”ë¥¼ í’ˆì€ ê³ ìœ  ê²€ìƒ‰ì¹¸
                role='searchbox'
                type='text'
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && commitSearch()}
                placeholder={m('filter.search_studies', locale)}
                className='h-9 min-w-0 flex-1 bg-transparent pl-3 pr-2 type-label-lg outline-none'
              />
              {(input || hasQuery) && (
                <button
                  // ui-native: ê¾¸ë¯¼ ê²€ìƒ‰ì°½ ì•ˆì˜ ì§€ìš°ê¸° í‘œì‹œ â€” ëŠ˜ì–´ë‚˜ëŠ” ì•Œì•½ ê²€ìƒ‰ì°½ì˜ ì¼ë¶€
                  type='button'
                  onClick={clearSearch}
                  aria-label='ê²€ìƒ‰ì–´ ì§€ìš°ê¸°'
                  className='shrink-0 rounded-full p-1 text-fg-muted hover:text-fg'
                >
                  <X size={14} />
                </button>
              )}
              <div className='mx-1 h-5 w-px shrink-0 bg-border' />
              <button
                // ui-native: ê¾¸ë¯¼ ê²€ìƒ‰ì°½ ì•ˆì˜ ê²€ìƒ‰ ë‹¨ì¶” â€” ëŠ˜ì–´ë‚˜ëŠ” ì•Œì•½ ê²€ìƒ‰ì°½ì˜ ì¼ë¶€
                type='button'
                onClick={commitSearch}
                aria-label='ê²€ìƒ‰'
                className='shrink-0 rounded-lg px-3 py-2 text-fg-secondary hover:text-fg'
              >
                <Search size={16} />
              </button>
            </div>
            <StudyFeedbackButton locale={locale} />
          </div>
        </div>
        <FilterRow>
          {CATEGORY_OPTIONS.map((option) => (
            <FilterOption
              key={option.value}
              active={category === option.value}
              onClick={() => {
                if (category !== option.value) {
                  trackAfterLoad((count) => ({
                    name: 'Study Category Filtered',
                    props: { category: option.value, tab: filters.status, result_count: count },
                  }));
                }
                setFilters({ category: option.value });
              }}
            >
              {option.label}
            </FilterOption>
          ))}
        </FilterRow>
      </div>

      {/* Grid */}
      {failed ? (
        <div className='flex min-h-[240px] items-center justify-center'>
          <p className='type-title-md text-fg-secondary'>
            {t(
              {
                ko: 'ìŠ¤í„°ë”” ëª©ë¡ì„ ë¶ˆëŸ¬ì˜¤ì§€ ëª»í–ˆì–´ìš”. ìž ì‹œ í›„ ë‹¤ì‹œ ì‹œë„í•´ ì£¼ì„¸ìš”.',
                en: 'Could not load studies. Please try again.',
              },
              locale,
            )}
          </p>
        </div>
      ) : studies.length > 0 ? (
        <div
          aria-busy={loading}
          className={`grid grid-cols-2 gap-3 transition-opacity sm:gap-4 lg:grid-cols-3 ${loading ? 'opacity-60' : ''}`}
        >
          {studies.map((s, i) => (
            <StudyListCard key={s.id} study={s} locale={locale} index={i} />
          ))}
        </div>
      ) : hasQuery ? (
        <div className='flex min-h-[240px] flex-col items-center justify-center gap-4 text-center'>
          <p className='type-title-md text-fg-secondary'>
            <span className='text-fg'>&quot;{query.trim()}&quot;</span>
            {t({ ko: 'ì— í•´ë‹¹í•˜ëŠ” ìŠ¤í„°ë””ë¥¼ ì°¾ì„ ìˆ˜ ì—†ì–´ìš”', en: ': no studies found' }, locale)}
          </p>
          <Button type='button' variant='secondary' size='sm' onClick={clearSearch}>
            {t({ ko: 'ê²€ìƒ‰ì–´ ì§€ìš°ê¸°', en: 'Clear search' }, locale)}
          </Button>
        </div>
      ) : (
        <div className='flex min-h-[240px] items-center justify-center'>
          <p className='type-title-md text-[var(--color-fg-muted)]'>{m('filter.none', locale)}</p>
        </div>
      )}
    </div>
  );
}
