'use client';


import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { Locale, Operator, Study } from '@core/lib/content';
import { m, t } from '@core/lib/i18n';
import { recruitState } from '@core/lib/recruit';
import { matchesRecruitmentZone, recruitmentLocationLabel, recruitmentZoneOptions } from '@core/lib/recruitment-timezones';
import { saveStudyListPage } from '@core/lib/study-list-return';
import { Button, FilterChip, Pagination, Segmented, TimeZonePicker } from '@studyclub/ui';
import { Search, X } from 'lucide-react';

import { StudyFeedbackButton } from './StudyFeedbackButton';
import { StudyListCard } from './StudyListCard';
import { useRecruitmentStudies } from '@/proto/lib/recruitment-zone-store';
import { useRecruitmentClock } from '@/proto/lib/use-recruitment-clock';

/**
 * 한 페이지에 보여줄 스터디 수 — 3열·2열 둘 다로 나누어떨어져야 마지막 줄이 비지 않는다.
 * 12 = 3열 × 4줄 = 2열 × 6줄 (POL-0008 「긴 목록 나누기」).
 */
const STUDIES_PER_PAGE = 12;

type RecruitmentFilter = 'all' | 'recruiting' | 'upcoming' | 'ongoing' | 'closed';
type TimezoneFilter = string;

const RECRUITMENT_OPTIONS: { value: RecruitmentFilter; label: string }[] = [
  { value: 'all', label: '전체' },
  { value: 'recruiting', label: '모집 중' },
  { value: 'upcoming', label: '시작 예정' },
  { value: 'ongoing', label: '진행 중' },
  { value: 'closed', label: '종료' },
];
const CATEGORY_OPTIONS: { value: string; label: string }[] = [
  { value: 'all', label: '전체' },
  { value: 'AI&ML', label: 'AI · ML' },
  { value: '알고리즘', label: '알고리즘' },
  { value: '데이터', label: '데이터' },
  { value: '소프트웨어 개발', label: '소프트웨어 개발' },
  { value: '커리어', label: '커리어' },
  { value: '북클럽', label: '북클럽' },
  { value: '어학', label: '어학' },
  { value: '라이프스타일', label: '라이프스타일' },
  { value: '기획 · PM', label: '기획 · PM' },
  { value: '비즈니스', label: '비즈니스' },
  { value: '기타', label: '기타' },
];

function statusOf(study: Study, now = Date.now()): Exclude<RecruitmentFilter, 'all'> {
  if (study.status === 'closed') return 'closed';
  if (study.status === 'ongoing') return 'ongoing';
  // 시작 전인데 모집이 마감됐으면 종료가 아니라 시작 예정이다 (ST-049)
  if (study.status === 'upcoming' || recruitState(study, now) === 'closed') return 'upcoming';
  return 'recruiting';
}
function categoryMatches(study: Study, value: string): boolean {
  const text = `${study.category ?? ''} ${study.title.ko} ${study.summary.ko}`;
  const patterns: Record<string, RegExp> = {
    알고리즘: /알고리즘|algorithm|leetcode|리트코드|코테/i,
    데이터: /데이터|data|sql|db|디비/i,
    '소프트웨어 개발': /be|fe|소프트웨어 개발|코딩|coding|backend|frontend|개발/i,
    커리어: /커리어|career|취업|resume|이력서|interview|면접/i,
    북클럽: /북클럽|book|독서|리딩/i,
    '기획 · PM': /기획|pm|프로덕트|product/i,
  };
  return patterns[value]?.test(text) ?? study.category === value;
}
function searchText(study: Study): string {
  return [study.title.ko, study.title.en, study.summary.ko, study.summary.en].filter(Boolean).join(' ').toLowerCase();
}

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

export function StudyBrowser({
  studies: initialStudies,
  locale,
  leads,
}: {
  studies: Study[];
  locale: Locale;
  leads: Record<string, Operator>;
}) {
  const [sourceStudies, setStudies] = useState<Study[]>(initialStudies);
  const studies = useRecruitmentStudies(sourceStudies);
  const clock = useRecruitmentClock(studies);
  const timezoneOptions = useMemo(() => recruitmentZoneOptions(studies, locale).map((zone) => ({ value: zone, label: recruitmentLocationLabel(zone, locale) })), [studies, locale]);
  const router = useRouter();
  const searchParams = useSearchParams();
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const searchTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [recruitment, setRecruitment] = useState<RecruitmentFilter>('all');
  const [category, setCategory] = useState<string>('all');
  const [timezone, setTimezone] = useState<TimezoneFilter>('all');

  useEffect(() => {
    let isCancelled = false;

    const syncFromMsw = () => {
      fetch('/api/studies')
        .then((res) => {
          if (!res.ok) {
            if (!isCancelled) setStudies([]);
            return;
          }
          return res.json();
        })
        .then((page) => {
          if (isCancelled || !page) return;
          if (Array.isArray(page.items)) {
            if (page.items.length === 0) {
              setStudies([]);
            } else {
              const ids = new Set(page.items.map((item: { studyId: number }) => item.studyId));
              setStudies(initialStudies.filter((s) => ids.has(s.study_id)));
            }
          }
        })
        .catch(() => {
          if (!isCancelled) setStudies([]);
        });
    };

    syncFromMsw();
    window.addEventListener('msw:config-change', syncFromMsw);
    return () => {
      isCancelled = true;
      window.removeEventListener('msw:config-change', syncFromMsw);
    };
  }, [initialStudies]);

  const base = useMemo(() => {
    const q = query.trim().toLowerCase();
    return studies.filter((s) => {
      if (category !== 'all' && !categoryMatches(s, category)) return false;
      if (!matchesRecruitmentZone(s, timezone)) return false;
      if (q && !searchText(s).includes(q)) return false;
      return true;
    });
  }, [studies, query, category, timezone]);

  useEffect(() => {
    if (timezone !== 'all' && !timezoneOptions.some((option) => option.value === timezone)) setTimezone('all');
  }, [timezoneOptions, timezone]);

  const hasQuery = query.trim().length > 0;
  const commitSearch = (value: string) => {
    clearTimeout(searchTimer.current);
    setQuery(value);
  };
  useEffect(() => () => clearTimeout(searchTimer.current), []);
  const typeSearch = (value: string) => {
    setInput(value);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setQuery(value), SEARCH_DELAY_MS);
  };
  const clearSearch = () => {
    clearTimeout(searchTimer.current);
    setInput('');
    setQuery('');
  };

  // 정렬은 두지 않는다 — 목록은 둘러보기 전용이라 등록 순서 그대로 보인다.
  const filtered = useMemo(() => {
    const list = recruitment === 'all' ? base : base.filter((s) => statusOf(s, clock) === recruitment);
    return [...list].sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  }, [base, recruitment, clock]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / STUDIES_PER_PAGE));
  const askedPage = Math.max(1, Number(searchParams.get('page')) || 1);
  const page = Math.min(askedPage, totalPages);
  const shown = filtered.slice((page - 1) * STUDIES_PER_PAGE, page * STUDIES_PER_PAGE);
  useEffect(() => saveStudyListPage(page), [page]);

  // 페이지 번호는 주소에 둔다 — 상세를 보고 뒤로 왔을 때 보던 페이지가 그대로여야 한다 (POL-0008).
  const goPage = useCallback(
    (next: number) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next <= 1) params.delete('page');
      else params.set('page', String(next));
      const qs = params.toString();
      router.replace(qs ? `?${qs}` : '?', { scroll: false });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [router, searchParams],
  );

  // 거르면 1페이지로 돌아간다 — 3페이지를 보던 중에 거르면 그 페이지가 없을 수 있다 (POL-0008).
  // 주소에 적힌 값으로 견준다. 깎은 값으로 견주면 늘 같아서 주소가 그대로 남는다.
  useEffect(() => {
    if (askedPage > totalPages) goPage(1);
  }, [askedPage, totalPages, goPage]);

  return (
    <div>
      {/*
        층마다 다른 모양을 쓴다. 상단 사이트 메뉴가 이미 밑줄 탭이라, 여기서도 밑줄을 쓰면
        같은 위계로 읽힌다. 상태는 **세그먼트**, 카테고리는 **테두리 칩**.
      */}
      <div className='mb-6 flex flex-col gap-4'>
        <div className='flex flex-wrap items-center justify-start gap-3'>
          <span data-anno='2' className='inline-flex shrink-0'>
            <Segmented
              shape='pill'
              aria-label='모집 상태'
              value={recruitment}
              options={RECRUITMENT_OPTIONS}
              onChange={setRecruitment}
            />
          </span>
          <div data-anno='3'>
            <TimeZonePicker
              className='w-40'
              size='sm'
              label={locale === 'ko' ? '모집 시간대 필터' : 'Recruiting time zone filter'}
              hideLabel
              locale={locale}
              value={timezone}
              options={[{ value: 'all', label: locale === 'ko' ? '모집 시간대 전체' : 'All time zones' }, ...timezoneOptions]}
              onChange={setTimezone}
            />
          </div>
          <div className='flex w-full min-w-0 items-center gap-2 sm:ml-auto sm:w-auto sm:focus-within:flex-1 lg:focus-within:max-w-[28rem]'>
            <div
              data-anno='1'
              className='relative flex h-9 min-w-0 flex-1 items-center rounded-pill border border-border bg-bg px-3 transition-[border-color,width] duration-200 focus-within:border-border-interactive sm:w-[200px]'
            >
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
        <FilterRow data-anno='4'>
          {CATEGORY_OPTIONS.map((option) => (
            <FilterOption
              key={option.value}
              active={category === option.value}
              onClick={() => setCategory(option.value)}
            >
              {option.label}
            </FilterOption>
          ))}
        </FilterRow>
      </div>

      {/* Grid */}
      {filtered.length > 0 ? (
        <>
          <div data-anno='5' className='grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3'>
            {shown.map((s) => (
              <StudyListCard
                key={s.id}
                study={s}
                locale={locale}
                lead={s.lead ? leads[s.lead] : undefined}
              />
            ))}
          </div>
          <Pagination data-anno='8' className='mt-8' page={page} total={totalPages} onChange={goPage} />
        </>
      ) : hasQuery ? (
        /* 검색 결과 없음 — PRD §2 상태별 화면 empty */
        <div data-anno='6' className='flex min-h-[240px] flex-col items-center justify-center gap-4 text-center'>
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
          <p data-anno='7' className='type-title-md text-[var(--color-fg-muted)]'>
            {m('filter.none', locale)}
          </p>
        </div>
      )}

      <div className='mt-10 flex justify-center'>
        <StudyFeedbackButton locale={locale} />
      </div>
    </div>
  );
}
