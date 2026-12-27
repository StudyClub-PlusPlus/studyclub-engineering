'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';

import { CLUBS, clubOfStudy } from '@console/lib/clubs';
import { CalendarSubscription } from '@core/components/CalendarSubscription';
import { NotificationReadReceipt } from '@core/components/NotificationsProvider';
import { ProfileBackfillBanner } from '@core/components/ProfileConsent';
import { SegmentTabs } from '@core/components/SegmentTabs';
import { StudyFeedbackButton } from '@core/components/StudyFeedbackButton';
import { meetingWindow, meetingsOf } from '@core/lib/attendance';
import { bookScore, myAttendanceBook, type MyAttendanceBook } from '@core/lib/attendance-book';
import { getUser, needsProfileBackfill } from '@core/lib/auth';
import { type Locale } from '@core/lib/content';
import { t } from '@core/lib/i18n';
import {
  LEFT_BADGE,
  LIFE_LABEL,
  addDays,
  durationOf,
  isCompleted,
  lifeStatus,
  upcomingMeeting,
  mondayOf,
  upcomingOf,
  weekDays,
  ymdInTz,
  type LifeStatus,
  type WallTz,
  type WeekDay,
} from '@core/lib/joined';
import { PAGE } from '@core/lib/layout';
import { getApplications } from '@core/lib/me';
import { SCHEDULE_ROLE_LABEL, isKickoff, manageAccessOf, type ScheduleRole } from '@core/lib/meetings';
import { scheduleZoneTitle } from '@core/lib/schedule-timezone';
import { useDisplayTimeZone } from '@core/lib/use-display-timezone';
import { type Study } from '@studyclub/types';
import { categoryGradient, categoryMeta, Pagination } from '@studyclub/ui';
import { Badge, IconButton, Card, EmptyState, Select, cx } from '@studyclub/ui';
import { Award, BookOpen, ChevronLeft, ChevronRight } from 'lucide-react';

import { SPEC as LEAD_SPEC } from './[id]/meeting/[meetingId]/spec';
import { MEETING_SPEC, SPEC } from './spec';
import { ScreenSpecRegistrar } from '@/proto/annotate';
import { cohortMonthOf, cohortProgress, cohortScore, cohortSpan } from '@/proto/club/club-card';
import { useClubSheet } from '@/proto/club/sheet';
import { kindRules } from '@/proto/lib/study-kind';
import { useMswStudies } from '@/proto/lib/use-msw-studies';

type Filter = 'all' | LifeStatus;

const PAGE_SIZE = 10;

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: '전체' },
  { key: 'upcoming', label: '시작전' },
  { key: 'active', label: '참여중' },
  { key: 'ended', label: '참여 종료' },
];

const LIFE_TONE: Record<LifeStatus, 'recruiting' | 'inprogress' | 'ended'> = {
  upcoming: 'recruiting',
  active: 'inprogress',
  ended: 'ended',
};

const EMPTY: Record<Filter, { title: string; description: string }> = {
  all: { title: '참여한 스터디가 없습니다', description: '신청이 승인되면 여기에 모입니다.' },
  upcoming: {
    title: '시작 전 스터디가 없습니다',
    description: '승인된 뒤 아직 시작하지 않은 스터디가 여기에 모입니다.',
  },
  active: { title: '참여 중인 스터디가 없습니다', description: '지금 들어가는 스터디가 여기에 모입니다.' },
  ended: {
    title: '참여가 끝난 스터디가 없습니다',
    description: '완주했거나 참여가 끝난 스터디가 여기에 모입니다.',
  },
};

/** 목록 정렬. 처음 값은 탭마다 다르다 — 참여 종료 탭은 종료일 최근 순, 나머지는 다음 회차 순. */
type SortKey = 'next' | 'start' | 'end' | 'name';

const SORTS: { key: SortKey; label: string }[] = [
  { key: 'next', label: '다음 회차 순' },
  { key: 'start', label: '시작일 최근 순' },
  { key: 'end', label: '종료일 최근 순' },
  { key: 'name', label: '이름 순' },
];

const defaultSortOf = (filter: Filter): SortKey => (filter === 'ended' ? 'end' : 'next');

/** 역할로 거르기 — 운영 = 캡틴(담당 캡틴)·네비게이터, 참여 = 크루. */
type RoleFilter = 'all' | 'manage' | 'join';

const ROLE_FILTERS: { key: RoleFilter; label: string }[] = [
  { key: 'all', label: '모든 역할' },
  { key: 'manage', label: '운영 (캡틴·네비게이터)' },
  { key: 'join', label: '참여 (크루)' },
];

/** 내가 캡틴(그 스터디의 담당 캡틴)이나 네비게이터로 맡은 스터디. */
const isMine = (study: Study) => manageAccessOf(study.id) !== undefined;

/** 첫·마지막 정규 회차 일자 — 킥오프는 기간에 넣지 않는다. */
function spanOf(study: Study): { start: string; end: string } {
  const regular = meetingsOf(study).filter((m) => !isKickoff(m));
  return { start: regular[0]?.date ?? '', end: regular[regular.length - 1]?.date ?? '' };
}

function studiesIn(
  mine: Study[],
  filter: Filter,
  sort: SortKey,
  role: RoleFilter,
  wallTz: WallTz,
  locale: Locale,
): Study[] {
  const list = mine
    .filter((s) => filter === 'all' || lifeStatus(s) === filter)
    .filter((s) => role === 'all' || (role === 'manage') === isMine(s));
  // 다음 회차가 없는 스터디(참여 종료 등)는 다음 회차 순에서 맨 뒤로 간다.
  const nextAt = (s: Study) => {
    const m = upcomingMeeting(s, wallTz);
    return m ? meetingWindow(s, m).start.getTime() : Number.POSITIVE_INFINITY;
  };
  const byKey = (a: Study, b: Study) => {
    if (sort === 'next') return nextAt(a) - nextAt(b);
    if (sort === 'start') return spanOf(b).start.localeCompare(spanOf(a).start);
    if (sort === 'end') return spanOf(b).end.localeCompare(spanOf(a).end);
    return t(a.title, locale).localeCompare(t(b.title, locale), locale);
  };
  // 참여 종료 탭은 완주 카드를 먼저 둔다 — 그 안에서 고른 순서로.
  return [...list].sort(
    (a, b) => (filter === 'ended' ? Number(isCompleted(b)) - Number(isCompleted(a)) : 0) || byKey(a, b),
  );
}

function weekRangeLabel(days: WeekDay[]): string {
  if (days.length === 0) return '';
  const ymd = days[0].date;
  return `${ymd.slice(0, 4)}년 ${Number(ymd.slice(5, 7))}월`;
}

/** 내 스터디에서 들어가는 스터디 일정. 주소 값은 study_id(STUDY.ID). 클럽도 같은 껍데기에 탭만 다르다 */
function schedulePath(locale: Locale, study: Study): string {
  return `/proto/core/${locale}/my/joined/${study.study_id}/schedule`;
}

function meetingPath(locale: Locale, study: Study, meetingId: string): string {
  return `/proto/core/${locale}/my/joined/${study.study_id}/meeting/${encodeURIComponent(meetingId)}`;
}

function weekChip(category: string | undefined): { accent: string; tint: number } {
  const [accent] = categoryMeta(category).color;
  return { accent, tint: 14 };
}

function WeekStrip({
  days,
  thisWeek,
  locale,
  wallTz,
  studies,
  onPrev,
  onNext,
}: {
  days: WeekDay[];
  thisWeek: boolean;
  locale: Locale;
  wallTz: WallTz;
  studies: Study[];
  onPrev: () => void;
  onNext: () => void;
}) {
  const router = useRouter();
  const range = weekRangeLabel(days);
  const byId = new Map(studies.map((s) => [s.id, s]));
  return (
    <section data-anno='1-1' className='mt-5'>
      <div className='flex flex-wrap items-end justify-between gap-2'>
        <h2 className='type-title-md'>
          {thisWeek ? '이번 주 일정 ' : '주간 일정 '} <span className='tnum font-semibold text-fg-muted'>{range}</span>
        </h2>
        <div className='flex max-w-full flex-wrap items-center gap-x-2 gap-y-1'>
          <p data-anno='1-1-1' className='type-label-sm text-fg-secondary'>
            {locale === 'ko' ? '내 시간대: ' : 'My time zone: '}
            {scheduleZoneTitle(wallTz, locale)}
          </p>
          {!needsProfileBackfill(getUser()) && (
            <Suspense fallback={null}>
              <CalendarSubscription studies={studies} locale={locale} />
            </Suspense>
          )}
          <div className='flex items-center gap-3'>
            <IconButton variant='tertiary' size='sm' aria-label='이전 주' onClick={onPrev} icon={<ChevronLeft />} />
            <IconButton variant='tertiary' size='sm' aria-label='다음 주' onClick={onNext} icon={<ChevronRight />} />
          </div>
        </div>
      </div>

      <div className='mt-3 rounded-card border border-border bg-bg p-3 shadow-xs'>
        <ol className='grid grid-cols-7 gap-1'>
          {days.map((d) => (
            <li
              key={d.date}
              className={cx('min-w-0 rounded-card px-1 py-1.5', d.today ? 'bg-brand-subtle' : 'bg-surface-1')}
            >
              <p className={cx('text-center type-label-sm', d.today ? 'text-primary-700' : 'text-fg-muted')}>
                {d.label}
              </p>
              <p className={cx('tnum text-center type-label-lg', d.today ? 'text-primary-700' : 'text-fg')}>{d.day}</p>
              <ul className='mt-1 flex min-h-10 flex-col gap-1'>
                {d.hits.map((hit) => {
                  const study = byId.get(hit.studyId);
                  const { accent, tint } = weekChip(study?.category);
                  return (
                    <li key={`${hit.studyId}-${hit.meetingId}`}>
                      <button
                        // ui-native: 달력 칸의 일정 — 스터디 색 띠가 칠해진 칸 전체가 누르는 곳
                        type='button'
                        title={`${hit.time} ${hit.title} ${hit.no === 0 ? '킥오프' : `${hit.no}회차`}`}
                        data-anno='lead:8'
                        onClick={() =>
                          study &&
                          router.push(
                            // 클럽과 킥오프는 회차 상세가 없다.
                            hit.no === 0 || !kindRules(study).meetings
                              ? schedulePath(locale, study)
                              : meetingPath(locale, study, hit.meetingId),
                          )
                        }
                        className='block w-full rounded-sm border-l-[3px] px-1.5 py-1 text-left type-label-lg hover:brightness-[0.97]'
                        style={{
                          borderLeftColor: accent,
                          backgroundColor: `color-mix(in srgb, ${accent} ${tint}%, var(--color-bg))`,
                          color: accent,
                        }}
                      >
                        <span className='tnum block type-label-sm opacity-75'>
                          {hit.time} {hit.abbreviation}
                        </span>
                        <span data-anno='1-1-2' className='line-clamp-2 break-keep'>
                          {hit.title}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/**
 * 내 스터디 — 참여 목록.
 *
 * 기본 탭은 참여중. 크루가 여기 오는 이유는 지금 어디 들어가는지 확인하는 것이다.
 * 이번 주 회차는 주간 줄에서 보고, 카드나 주간 칸을 누르면 그 스터디의 스터디 일정으로 간다.
 * 출석 기록 · 디스코드 · 자료실은 스터디 일정에 있다.
 */
export default function MyJoinedPage() {
  return <Suspense fallback={null}><MyJoinedContent /></Suspense>;
}

function MyJoinedContent() {
  const params = useParams();
  const router = useRouter();
  const requestedFilter = useSearchParams().get('status');
  const locale = ((params?.locale as string) ?? 'ko') as Locale;
  const [ready, setReady] = useState(false);
  const [mineIds, setMineIds] = useState<string[]>([]);
  const [filter, setFilter] = useState<Filter>('active');
  const [sort, setSort] = useState<SortKey>(defaultSortOf('active'));
  const [role, setRole] = useState<RoleFilter>('all');
  const [page, setPage] = useState(1);
  const wallTz = useDisplayTimeZone();
  const [weekOffset, setWeekOffset] = useState(0);
  const weekStart = addDays(mondayOf(ymdInTz(new Date(), wallTz)), weekOffset * 7);
  const listTop = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!getUser()) {
      router.replace(`/proto/core/${locale}/login?next=/proto/core/${locale}/my/joined`);
      return;
    }
    setMineIds(
      getApplications()
        .filter((a) => a.status === 'accepted')
        .map((a) => a.studyId),
    );
    if (requestedFilter && FILTERS.some((item) => item.key === requestedFilter)) {
      setFilter(requestedFilter as Filter);
      setSort(defaultSortOf(requestedFilter as Filter));
      setPage(1);
    }
    setReady(true);
  }, [locale, requestedFilter, router]);

  const allStudies = useMswStudies();

  const mine = useMemo<Study[]>(() => {
    const byId = new Map(allStudies.map((s) => [s.id, s]));
    return mineIds.map((id) => byId.get(id)).filter((s): s is Study => Boolean(s));
  }, [mineIds, allStudies]);

  // 주간 일정은 회차가 있는 것만 — 클럽은 회차가 없다
  const days = useMemo(
    () =>
      weekDays(
        mine.filter((s) => kindRules(s).meetings),
        locale,
        wallTz,
        weekStart,
      ),
    [mine, locale, wallTz, weekStart],
  );
  const thisWeek = weekStart === mondayOf(ymdInTz(new Date(), wallTz));

  const shown = useMemo(
    () => studiesIn(mine, filter, sort, role, wallTz, locale),
    [filter, mine, sort, role, wallTz, locale],
  );
  // 맡은 스터디가 하나도 없으면(대부분의 크루) 역할 거르기를 두지 않는다 — 어느 값이든 같은 목록이다.
  const hasMine = mine.some(isMine);

  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const pageSafe = Math.min(page, pages);
  const paged = shown.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE);

  function changeFilter(next: Filter) {
    setFilter(next);
    setSort(defaultSortOf(next));
    setPage(1);
  }

  function changePage(next: number) {
    setPage(next);
    listTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  if (!ready) {
    return <div className='px-6 py-16 text-center type-body-sm text-fg-secondary'>불러오는 중…</div>;
  }

  const empty =
    role === 'manage'
      ? { title: '운영하는 스터디가 없습니다', description: '이 탭에는 캡틴이나 네비게이터로 맡은 스터디가 없습니다.' }
      : role === 'join'
        ? { title: '크루로 참여한 스터디가 없습니다', description: '이 탭에는 크루로 참여한 스터디가 없습니다.' }
        : EMPTY[filter];

  return (
    <div className={`${PAGE} pb-16 pt-10`}>
      <NotificationReadReceipt target={requestedFilter ? `/my/joined?status=${requestedFilter}` : '/my/joined'} />
      <ScreenSpecRegistrar spec={SPEC} />
      <ScreenSpecRegistrar spec={MEETING_SPEC} />
      <ScreenSpecRegistrar spec={LEAD_SPEC} />
      <header className='flex items-center justify-between gap-3'>
        <h1 data-anno='1' className='type-headline-lg'>내 스터디</h1>
        <StudyFeedbackButton locale={locale} />
      </header>

      {needsProfileBackfill(getUser()) && (
        <ProfileBackfillBanner
          locale={locale}
          next={requestedFilter ? `/proto/core/${locale}/my/joined?status=${requestedFilter}` : `/proto/core/${locale}/my/joined`}
        />
      )}

      <WeekStrip
        days={days}
        thisWeek={thisWeek}
        locale={locale}
        wallTz={wallTz}
        studies={mine}
        onPrev={() => setWeekOffset((n) => n - 1)}
        onNext={() => setWeekOffset((n) => n + 1)}
      />

      <div className='mt-5 flex flex-wrap items-center gap-2'>
        <SegmentTabs anno='2' value={filter} options={FILTERS} onChange={changeFilter} />
        <div className='ml-auto flex flex-wrap items-center gap-2'>
          {hasMine && (
            <Select
              data-anno='2-2'
              aria-label='역할'
              value={role}
              onChange={(ev) => {
                setRole(ev.target.value as RoleFilter);
                setPage(1);
              }}
              size='sm'
              className='text-fg-secondary'
            >
              {ROLE_FILTERS.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </Select>
          )}
          <Select
            data-anno='2-3'
            aria-label='정렬'
            value={sort}
            onChange={(ev) => {
              setSort(ev.target.value as SortKey);
              setPage(1);
            }}
            size='sm'
            className='text-fg-secondary'
          >
            {SORTS.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {shown.length === 0 ? (
        <div data-anno='3' className='mt-8'>
          <EmptyState icon={<BookOpen size={28} />} title={empty.title} description={empty.description} />
        </div>
      ) : (
        <div ref={listTop}>
          <ul className='mt-6 flex flex-col gap-3'>
            {paged.map((study) => (
              <StudyItem key={study.id} study={study} locale={locale} wallTz={wallTz} />
            ))}
          </ul>
          {pages > 1 && (
            <Pagination data-anno='5' className='mt-8' page={pageSafe} total={pages} onChange={changePage} />
          )}
        </div>
      )}
    </div>
  );
}

/** 완주 점수판 — 스터디는 회차, 클럽은 날짜로 센다. 막대는 센 칸마다 하나 */
type Score = { attended: number; total: number; bars: boolean[]; unit: '회' | '일' };

function studyScore(book: MyAttendanceBook): Score {
  const { attended, total } = bookScore(book);
  const bars = book.meetings
    .filter((s) => {
      const st = book.cells[s.id];
      return st !== undefined && st !== 'excused';
    })
    .map((s) => ['present', 'late'].includes(book.cells[s.id] ?? ''));
  return { attended, total, bars, unit: '회' };
}

function MissionClear({ score }: { score: Score }) {
  const { attended, total, bars, unit } = score;
  return (
    <div data-anno='4-4' className='mt-3 rounded-card border border-complete-line bg-bg px-3 py-2.5 shadow-xs'>
      <p className='flex items-center gap-1.5 type-label-lg text-complete-fg'>
        <Award size={15} strokeWidth={2.5} aria-hidden='true' />
        완주를 축하합니다!
      </p>
      <p className='mt-1 flex items-baseline gap-1'>
        <span className='tnum type-headline-md text-complete-fg'>{attended}</span>
        <span className='type-title-md text-fg-muted'>/</span>
        <span className='tnum type-title-md text-fg-muted'>{total}</span>
        <span className='ml-1 type-label-lg text-fg-muted'>{unit}</span>
      </p>
      <ol className='mt-2.5 flex gap-1' aria-hidden='true'>
        {bars.map((filled, i) => (
          <li key={i} className={cx('h-2 min-w-0 flex-1 rounded-pill', filled ? 'bg-complete-line' : 'bg-surface-3')} />
        ))}
      </ol>
    </div>
  );
}

function StudyItem({ study, locale, wallTz }: { study: Study; locale: Locale; wallTz: WallTz }) {
  const { icon: Icon } = categoryMeta(study.category);
  const life = lifeStatus(study);
  const completed = isCompleted(study);
  const left = life === 'ended' && !completed;
  const book = myAttendanceBook(study);
  const ended = life === 'ended' && !completed;
  // 이 스터디에서 내 역할 — 맡은 스터디가 아니면 크루.
  const role: ScheduleRole = manageAccessOf(study.id)?.role ?? 'crew';
  // 클럽은 회차가 없다 — 기간 · 진행 · 완주를 그 기수 달의 날짜로 센다 (출석 판과 같은 기록)
  const club = clubOfStudy(study);
  const clubMonth = cohortMonthOf(study, life !== 'ended');
  const [sheet] = useClubSheet(club ?? CLUBS[0], clubMonth);
  // 프로토의 「나」 — 출석 판과 같이 명단 첫 사람. 캡틴은 명단에 없다
  const meId = role === 'captain' ? undefined : sheet.members[0]?.id;
  // 카드는 스터디 일정으로 간다. 참여를 중단한 스터디는 더 이상 참가자가 아니라 링크가 없다.
  const linked = !ended;
  const upcoming = !club && linked && !completed ? upcomingMeeting(study, wallTz) : undefined;
  // 킥오프는 회차 상세가 없다.
  const next = upcoming && !isKickoff(upcoming) ? upcoming : undefined;

  return (
    <li>
      <Card
        data-anno='4'
        padding='lg'
        className={cx(
          'relative flex gap-4 overflow-hidden',
          linked && 'transition-colors hover:border-border-strong hover:bg-surface-1',
          completed && 'border-complete-line bg-complete-bg shadow-sm',
        )}
      >
        {completed && <span className='absolute inset-y-0 left-0 w-1 bg-complete-line' aria-hidden='true' />}
        <span
          data-anno='4-1'
          className='relative grid h-12 w-12 shrink-0 place-items-center rounded-card text-white'
          style={{ background: categoryGradient(study.category) }}
          aria-hidden='true'
        >
          <Icon size={20} strokeWidth={1.75} />
          {completed && (
            <span className='absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full bg-complete-line text-fg shadow-sm'>
              <Award size={12} strokeWidth={2.5} />
            </span>
          )}
        </span>

        <div className='min-w-0 flex-1'>
          <div className='flex items-start justify-between gap-3'>
            <div className='min-w-0'>
              <div className='flex min-w-0 items-center gap-2'>
                {linked ? (
                  // 제목 링크를 카드 전체로 늘린다 — 카드 어디를 눌러도 스터디 일정으로 간다.
                  <Link
                    data-anno='4-2'
                    href={schedulePath(locale, study)}
                    className="min-w-0 truncate type-body-md text-fg after:absolute after:inset-0 after:content-['']"
                  >
                    {t(study.title, locale)}
                  </Link>
                ) : (
                  <span data-anno='4-2' className='min-w-0 truncate type-body-md text-fg'>
                    {t(study.title, locale)}
                  </span>
                )}
                {/* 크루는 표시하지 않는다 — 대부분 모든 카드가 크루라 정보가 없다 */}
                {role !== 'crew' && (
                  <span data-anno='meeting:1' className='shrink-0'>
                    <Badge tone={role}>{SCHEDULE_ROLE_LABEL[role]}</Badge>
                  </span>
                )}
              </div>
              <p data-anno='4-5' className='mt-0.5 type-body-sm text-fg-muted'>
                {club ? cohortSpan(clubMonth) : durationOf(study, locale, wallTz)}
              </p>
            </div>
            <span className='flex shrink-0 items-center gap-0.5'>
              <span data-anno='4-3' className='ml-1'>
                {completed ? (
                  <span className='inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-pill bg-complete-bg px-2 py-0.5 type-label-sm text-complete-fg'>
                    <Award size={12} strokeWidth={2.5} aria-hidden='true' />
                    완주
                  </span>
                ) : (
                  <Badge tone={left ? LEFT_BADGE.tone : LIFE_TONE[life]} dot>
                    {left ? LEFT_BADGE.label : LIFE_LABEL[life]}
                  </Badge>
                )}
              </span>
            </span>
          </div>

          {completed ? (
            <MissionClear score={club ? { ...cohortScore(sheet, meId), unit: '일' } : studyScore(book)} />
          ) : (
            <div className='mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2'>
              <p
                data-anno='4-4'
                className={cx('min-w-0', ended ? 'type-label-lg text-fg-muted' : 'type-title-md text-fg')}
              >
                {club ? (
                  cohortProgress(sheet, role === 'captain', meId)
                ) : next ? (
                  // 카드 전체 링크 위에 올린다 — 여기만 회차 상세로 간다.
                  <Link
                    data-anno='lead:6'
                    href={meetingPath(locale, study, next.id)}
                    className='relative z-10 inline-flex items-center gap-1 underline-offset-4 hover:underline'
                  >
                    {upcomingOf(study, locale, wallTz)}
                    <ChevronRight size={16} aria-hidden='true' />
                  </Link>
                ) : (
                  upcomingOf(study, locale, wallTz)
                )}
              </p>
            </div>
          )}
        </div>
      </Card>
    </li>
  );
}
