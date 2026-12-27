'use client';

import { useEffect, useRef, useState } from 'react';

import type { Locale, Study } from '@studyclub/types';
import { Button, FilterChip, Pagination, Segmented, TimeZonePicker } from '@studyclub/ui';
import { CATEGORY_DISPLAY, isNamedTimeZone, recruitmentLocationLabel } from '@studyclub/utils';
import { Search, X } from 'lucide-react';

import { saveStudyListConditions } from './list-return';
import { StudyListCard } from './StudyListCard';
import { StudyFeedbackButton } from '@/features/feedback/StudyFeedbackButton';
import { useRecruitmentZones, useStudies } from '@/features/studies/queries';
import type { StudyPhaseFilter, StudySearch } from '@/features/studies/types';
import { track, type AnalyticsEvent } from '@/lib/analytics';
import { m, t } from '@/lib/i18n';
import { useUrlState } from '@/lib/use-url-state';

type RecruitmentFilter = 'all' | StudyPhaseFilter;

const RECRUITMENT_OPTIONS: { value: RecruitmentFilter; label: string }[] = [
  { value: 'all', label: '전체' },
  { value: 'recruiting', label: '모집 중' },
  { value: 'upcoming', label: '시작 예정' },
  { value: 'ongoing', label: '진행 중' },
  { value: 'closed', label: '종료' },
];
/** 값은 API enum(`AI_ML` …), 라벨은 화면 표기. 순서는 `CATEGORY_DISPLAY` 선언 순서. */
const CATEGORY_OPTIONS: { value: string; label: string }[] = [
  { value: 'all', label: '전체' },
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

/** URL 쿼리 — `?q=react&status=recruiting&category=AI_ML&tz=KST&page=2`. 기본값은 싣지 않는다. */
const URL_DEFAULTS = { q: '', status: 'all', category: 'all', tz: 'all', page: '1' };
const URL_ALLOWED = {
  status: RECRUITMENT_OPTIONS.map((o) => o.value),
  category: CATEGORY_OPTIONS.map((o) => o.value),
};

/** 3열·2열 모두로 나누어떨어져 어느 폭에서도 마지막 줄이 찬다 (POL-0008). */
const PAGE_SIZE = 12;

/** `Number()` 는 `2.0` · `02` · `0x2` · `1e0` · 앞뒤 공백도 숫자로 읽는다. */
const PAGE_FORMAT = /^[1-9]\d*$/;

/** 입력이 이만큼 멈추면 검색한다 — 글자마다 조회하지 않는다. */
const SEARCH_DELAY_MS = 300;

function FilterRow({ children, ...rest }: React.ComponentPropsWithoutRef<'div'>) {
  return (
    // 좁은 화면에서는 칩을 한 줄에 두고 옆으로 민다 — 여러 줄이 되면 목록이 밀려 내려간다
    <div {...rest} className='flex gap-1.5 overflow-x-auto p-0.5 sm:flex-wrap sm:overflow-visible [&>*]:shrink-0'>
      {children}
    </div>
  );
}

/**
 * 스터디 목록 + 필터. 필터는 **서버가** 한다 — 조건이 바뀌면 `/api/studies` 를 다시 부른다.
 * 첫 화면은 서버 컴포넌트가 기본 조건으로 받아 둔 `studies` 를 그대로 쓴다.
 */
export function StudyBrowser({
  studies: initial,
  locale,
}: {
  studies?: Study[];
  locale: Locale;
}) {
  // 조건은 URL 이 정본이다 — 스터디를 열었다 뒤로 와도 걸어 둔 조건이 그대로다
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
      setFilters({ tz: 'all', page: '1' });
  }, [candidates.isSuccess, candidates.data, filters.tz, setFilters]);
  const zoneOptions = (candidates.data?.items ?? []).map((item) => ({
    value: item.timeZone,
    label: locale === 'ko' ? item.recruitmentZoneShortLabel : recruitmentLocationLabel(item.timeZone, locale),
  }));
  // 입력칸의 글자만 화면 state — 입력이 잠깐 멈추면 URL 에 쓴다
  const [input, setInput] = useState(query);
  const searchTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const search: StudySearch = {
    keyword: query.trim() || undefined,
    status: recruitment === 'all' ? undefined : recruitment,
    recruitmentZone: timezone === 'all' ? undefined : timezone,
    category: category === 'all' ? undefined : category,
  };
  // 첫 화면은 서버가 기본 조건으로 받아 뒀다(initial) — 같은 조건이면 다시 부르지 않는다.
  // 늦게 온 이전 응답이 새 결과를 덮는 문제는 쿼리 키가 조건별로 갈려 생기지 않는다.
  const { data, isFetching, isError } = useStudies(search, initial);
  const studies = data ?? initial ?? [];
  const loading = isFetching;
  const failed = isError;

  const totalPages = Math.max(1, Math.ceil(studies.length / PAGE_SIZE));
  const wellFormed = PAGE_FORMAT.test(filters.page);
  const askedPage = Number(filters.page);
  const validPage = wellFormed && askedPage <= totalPages;
  const page = validPage ? askedPage : 1;
  const pageStart = (page - 1) * PAGE_SIZE;
  // 응답이 오기 전에는 전체 페이지 수를 몰라 주소의 page 를 지우지 않는다
  const settled = data !== undefined && !loading && !failed;
  useEffect(() => {
    if (settled && !validPage) setFilters({ page: '1' });
  }, [settled, validPage, setFilters]);
  // 응답 전에는 전체 페이지 수를 몰라 형식이 맞는 page 를 그대로 남긴다
  const savedPage = settled ? String(page) : wellFormed ? filters.page : '1';
  useEffect(() => {
    saveStudyListConditions(
      { q: query, status: recruitment, category, tz: timezone, page: savedPage },
      URL_DEFAULTS,
    );
  }, [query, recruitment, category, timezone, savedPage]);
  const goPage = (next: number) => {
    setFilters({ page: String(next) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  /** 조건이 바뀌면 1페이지부터 다시 본다. */
  const applyFilter = (key: 'q' | 'status' | 'category' | 'tz', value: string) =>
    setFilters(value === filters[key] ? { [key]: value } : { [key]: value, page: '1' });

  // 결과 수는 새 조건의 응답이 와야 안다 — 클릭 순간의 studies 는 이전 조건의 목록이다.
  // 조건이 바뀌고 로딩이 끝나면 그때 보낸다. 실패한 조회는 보내지 않는다(결과 수가 없다).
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
  const commitSearch = (value: string) => {
    clearTimeout(searchTimer.current);
    if (value.trim() !== query.trim()) {
      const queryLength = value.trim().length;
      trackAfterLoad((count) => ({
        name: 'Study Searched',
        props: { query_length: queryLength, result_count: count, has_results: count > 0 },
      }));
    }
    applyFilter('q', value);
  };
  // 타이머는 입력할 때의 조건을 붙잡지 않는다 — 기다리는 사이 바뀐 필터를 되돌리지 않게 최신 함수를 부른다
  const latestCommit = useRef(commitSearch);
  useEffect(() => {
    latestCommit.current = commitSearch;
  });
  useEffect(() => () => clearTimeout(searchTimer.current), []);
  const typeSearch = (value: string) => {
    setInput(value);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => latestCommit.current(value), SEARCH_DELAY_MS);
  };
  const clearSearch = () => {
    clearTimeout(searchTimer.current);
    setInput('');
    applyFilter('q', '');
  };

  return (
    <div>
      {/*
        층마다 다른 모양을 쓴다. 상단 사이트 메뉴가 이미 밑줄 탭이라, 여기서도 밑줄을 쓰면
        같은 위계로 읽힌다. 상태는 **세그먼트**, 카테고리는 **테두리 칩**.
      */}
      <div className='mb-6 flex flex-col gap-4'>
        <div className='flex flex-wrap items-center justify-start gap-3'>
          <Segmented
            shape='pill'
            aria-label='모집 상태'
            value={recruitment}
            options={RECRUITMENT_OPTIONS}
            onChange={(value) => {
              if (value !== recruitment) {
                trackAfterLoad((count) => ({
                  name: 'Study Filter Tab Changed',
                  props: {
                    tab: value as 'all' | 'recruiting' | 'upcoming' | 'ongoing' | 'closed',
                    result_count: count,
                    category: filters.category,
                  },
                }));
              }
              applyFilter('status', value);
            }}
            className='shrink-0'
          />
          <div>
            <TimeZonePicker
              className='w-40'
              size='sm'
              label='모집 시간대 필터'
              hideLabel
              value={timezone}
              options={[{ value: 'all', label: '모집 시간대 전체' }, ...zoneOptions]}
              onChange={(tz) => applyFilter('tz', tz)}
            />
            {candidates.isError && (
              <Button size='sm' variant='tertiary' onClick={() => void candidates.refetch()}>
                시간대 다시 불러오기
              </Button>
            )}
          </div>
          <div className='flex w-full min-w-0 items-center gap-2 sm:ml-auto sm:w-auto sm:focus-within:flex-1 lg:focus-within:max-w-[28rem]'>
            <div className='relative flex h-9 min-w-0 flex-1 items-center rounded-pill border border-border bg-bg px-3 transition-[border-color,width] duration-200 focus-within:border-border-interactive sm:w-[200px]'>
              <Search size={16} className='shrink-0 text-fg-muted' aria-hidden='true' />
              <input
                // ui-native: 늘어나는 알약 검색창 — 돋보기와 지우기 단추를 품은 고유 검색칸
                role='searchbox'
                type='text'
                aria-label='검색'
                value={input}
                onChange={(e) => typeSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && commitSearch(input)}
                placeholder={m('filter.search_studies', locale)}
                className='h-9 min-w-0 flex-1 bg-transparent px-2 type-label-lg outline-none'
              />
              {(input || hasQuery) && (
                <button
                  // ui-native: 꾸민 검색창 안의 지우기 표시 — 늘어나는 알약 검색창의 일부
                  type='button'
                  onClick={clearSearch}
                  aria-label='검색어 지우기'
                  className='shrink-0 rounded-full p-1 text-fg-muted hover:text-fg'
                >
                  <X size={14} />
                </button>
              )}
            </div>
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
                applyFilter('category', option.value);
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
                ko: '스터디 목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.',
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
          {studies.slice(pageStart, pageStart + PAGE_SIZE).map((s, i) => (
            <StudyListCard key={s.id} study={s} locale={locale} index={pageStart + i} />
          ))}
        </div>
      ) : hasQuery ? (
        <div className='flex min-h-[240px] flex-col items-center justify-center gap-4 text-center'>
          <p className='type-title-md text-fg-secondary'>
            <span className='text-fg'>&quot;{query.trim()}&quot;</span>
            {t({ ko: '에 해당하는 스터디를 찾을 수 없어요', en: ': no studies found' }, locale)}
          </p>
          <Button type='button' variant='secondary' size='sm' onClick={clearSearch}>
            {t({ ko: '검색어 지우기', en: 'Clear search' }, locale)}
          </Button>
        </div>
      ) : (
        <div className='flex min-h-[240px] items-center justify-center'>
          <p className='type-title-md text-[var(--color-fg-muted)]'>{m('filter.none', locale)}</p>
        </div>
      )}

      {!failed && <Pagination className='mt-8' page={page} total={totalPages} onChange={goPage} />}

      <div className='mt-10 flex justify-center'>
        <StudyFeedbackButton locale={locale} />
      </div>
    </div>
  );
}
