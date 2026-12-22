'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';

import type { Locale } from '@studyclub/types';
import { Badge, Button, IconButton, Card, EmptyState, Pagination, cx, Select } from '@studyclub/ui';
import { categoryGradient, categoryMeta } from '@studyclub/ui';
import { Award, BookOpen, ChevronLeft, ChevronRight } from 'lucide-react';

import { SegmentTabs } from '@/components/SegmentTabs';
import { bookScore, myAttendanceBook, type MyAttendanceBook } from '@/features/attendance/book';
import { useClubRoster } from '@/features/attendance/queries';
import { getUser } from '@/features/auth/auth';
import { IS_DEV, syncPreview } from '@/features/auth/preview';
import { CalendarSubscription } from '@/features/calendar/CalendarSubscription';
import { StudyFeedbackButton } from '@/features/feedback/StudyFeedbackButton';
import { captainProgress, cohortScore, cohortSpan, crewProgress } from '@/features/my-studies/club-card';
import {
  LEFT_BADGE,
  LIFE_LABEL,
  SCHEDULE_ROLE_LABEL,
  addDays,
  durationOf,
  isCompleted,
  lifeStatus,
  mondayOf,
  upcomingMeeting,
  upcomingOf,
  weekDays,
  ymdInTz,
  type LifeStatus,
  type WallTz,
  type WeekDay,
} from '@/features/my-studies/model';
import { useMyStudies } from '@/features/my-studies/queries';
import { type JoinedStudy } from '@/features/my-studies/types';
import { NotificationReadReceipt } from '@/features/notifications/components/NotificationReadReceipt';
import { useDisplayTimeZone } from '@/features/profile/use-display-timezone';
import { needsProfile } from '@/features/profile-fields/access';
import { ProfileBackfillBanner } from '@/features/profile-fields/ProfileConsent';
import { useStudyGroupInfo } from '@/features/schedule/queries';
import { scheduleZoneTitle } from '@/features/schedule/timezone';
import { t } from '@/lib/i18n';
import { PAGE } from '@/lib/layout';
import { pageOf, useUrlState } from '@/lib/use-url-state';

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

type SortKey = 'next' | 'start' | 'end' | 'name';

/** 역할로 거르기 — 운영 = 캡틴·네비게이터, 참여 = 크루. */
type RoleFilter = 'all' | 'manage' | 'join';

const ROLE_FILTERS: { key: RoleFilter; label: string }[] = [
  { key: 'all', label: '모든 역할' },
  { key: 'manage', label: '운영 (캡틴·네비게이터)' },
  { key: 'join', label: '참여 (크루)' },
];

const isMine = (study: JoinedStudy) => study.role !== 'crew';

const SORTS: { key: SortKey; label: string }[] = [
  { key: 'next', label: '다음 회차 순' },
  { key: 'start', label: '시작일 최근 순' },
  { key: 'end', label: '종료일 최근 순' },
  { key: 'name', label: '이름 순' },
];

const defaultSortOf = (filter: Filter): SortKey => (filter === 'ended' ? 'end' : 'next');

/** URL 쿼리 — `?status=ended&role=manage&sort=name&page=2`. 정렬을 비우면 상태별 기본 정렬이다. */
const URL_DEFAULTS = { status: 'active', role: 'all', sort: '', page: '1' };
const URL_ALLOWED = {
  status: FILTERS.map((f) => f.key),
  role: ROLE_FILTERS.map((r) => r.key),
  sort: SORTS.map((o) => o.key),
};

/** 첫·마지막 회차 일자 — 킥오프(no=0)를 제외한 정규 회차 기준. */
function spanOf(study: JoinedStudy): { start: string; end: string } {
  const regular = study.meetings.filter((m) => m.no !== 0);
  return { start: regular[0]?.date ?? '', end: regular[regular.length - 1]?.date ?? '' };
}

function studiesIn(
  mine: JoinedStudy[],
  filter: Filter,
  sort: SortKey,
  role: RoleFilter,
  wallTz: WallTz,
  locale: Locale,
): JoinedStudy[] {
  const list = mine
    .filter((s) => filter === 'all' || lifeStatus(s) === filter)
    .filter((s) => role === 'all' || (role === 'manage') === isMine(s));
  const nextAt = (s: JoinedStudy) => {
    const m = upcomingMeeting(s);
    return m ? new Date(m.scheduledAt).getTime() : Number.POSITIVE_INFINITY;
  };
  const byKey = (a: JoinedStudy, b: JoinedStudy) => {
    if (sort === 'next') return nextAt(a) - nextAt(b);
    if (sort === 'start') return spanOf(b).start.localeCompare(spanOf(a).start);
    if (sort === 'end') return spanOf(b).end.localeCompare(spanOf(a).end);
    return t(a.title, locale).localeCompare(t(b.title, locale), locale);
  };
  return [...list].sort(
    (a, b) => (filter === 'ended' ? Number(isCompleted(b)) - Number(isCompleted(a)) : 0) || byKey(a, b),
  );
}

function weekRangeLabel(days: WeekDay[]): string {
  if (days.length === 0) return '';
  const ymd = days[0].date;
  return `${ymd.slice(0, 4)}년 ${Number(ymd.slice(5, 7))}월`;
}

/** 내 스터디에서 스터디 일정으로 가는 경로. */
function schedulePath(locale: Locale, study: JoinedStudy): string {
  return `/${locale}/my/joined/${study.study_id}/schedule`;
}

function WeekStrip({
  days,
  thisWeek,
  locale,
  wallTz,
  studies,
  accountId,
  onPrev,
  onNext,
}: {
  days: WeekDay[];
  thisWeek: boolean;
  locale: Locale;
  wallTz: WallTz;
  studies: JoinedStudy[];
  accountId: number | undefined;
  onPrev: () => void;
  onNext: () => void;
}) {
  const router = useRouter();
  const range = weekRangeLabel(days);
  const byId = new Map(studies.map((s) => [s.id, s]));
  return (
    <section className='mt-5'>
      <div className='flex flex-wrap items-end justify-between gap-2'>
        <h2 className='type-title-md'>
          {thisWeek ? '이번 주 일정 ' : '주간 일정 '}
          <span className='tnum font-semibold text-fg-muted'>{range}</span>
        </h2>
        <div className='flex max-w-full flex-wrap items-center gap-x-2 gap-y-1'>
          <span className='type-label-sm text-fg-muted'>내 시간대: {scheduleZoneTitle(wallTz, locale)}</span>
          <CalendarSubscription locale={locale} accountId={accountId} />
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
                  const { color } = categoryMeta(study?.category);
                  const [accent] = color;
                  return (
                    <li key={`${hit.studyId}-${hit.meetingId}`}>
                      <button
                        // ui-native: 달력 칸의 일정 — 스터디 색 띠가 칠해진 칸 전체가 누르는 곳
                        type='button'
                        title={`${hit.time} ${hit.abbreviation} ${hit.title} ${hit.no === 0 ? '킥오프' : `${hit.no}회차`}`}
                        onClick={() => study && router.push(schedulePath(locale, study))}
                        className='block w-full rounded-sm border-l-[3px] px-1.5 py-1 text-left type-label-lg hover:brightness-[0.97]'
                        style={{
                          borderLeftColor: accent,
                          backgroundColor: `color-mix(in srgb, ${accent} 14%, var(--color-bg))`,
                          color: accent,
                        }}
                      >
                        <span className='tnum block type-label-sm opacity-75'>
                          {hit.time} {hit.abbreviation}
                        </span>
                        <span className='line-clamp-2 break-keep'>{hit.title}</span>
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

function MissionClear({ book }: { book: MyAttendanceBook }) {
  const { attended, total } = bookScore(book);
  const bars = book.meetings.filter((m) => {
    const st = book.cells[m.id];
    return st !== undefined && st !== 'excused';
  });
  return (
    <div className='mt-3 rounded-card border border-complete-line bg-bg px-3 py-2.5 shadow-xs'>
      <p className='flex items-center gap-1.5 type-label-lg text-complete-fg'>
        <Award size={15} strokeWidth={2.5} aria-hidden='true' />
        완주를 축하합니다!
      </p>
      <p className='mt-1 flex items-baseline gap-1'>
        <span className='tnum type-headline-md text-complete-fg'>{attended}</span>
        <span className='type-title-md text-fg-muted'>/</span>
        <span className='tnum type-title-md text-fg-muted'>{total}</span>
        <span className='ml-1 type-label-lg text-fg-muted'>회</span>
      </p>
      <ol className='mt-2.5 flex gap-1' aria-hidden='true'>
        {bars.map((m) => {
          const st = book.cells[m.id];
          const filled = st === 'present' || st === 'late';
          return (
            <li
              key={m.id}
              className={cx('h-2 min-w-0 flex-1 rounded-pill', filled ? 'bg-complete-line' : 'bg-surface-3')}
            />
          );
        })}
      </ol>
    </div>
  );
}

/** 클럽 완주 점수판 — 출석한 날 / 그 달 날짜 수. 막대는 날마다 하나 (ST-044). */
function ClubMissionClear({ study }: { study: JoinedStudy }) {
  const { attended, total, bars } = cohortScore(study);
  return (
    <div className='mt-3 rounded-card border border-complete-line bg-bg px-3 py-2.5 shadow-xs'>
      <p className='flex items-center gap-1.5 type-label-lg text-complete-fg'>
        <Award size={15} strokeWidth={2.5} aria-hidden='true' />
        완주를 축하합니다!
      </p>
      <p className='mt-1 flex items-baseline gap-1'>
        <span className='tnum type-headline-md text-complete-fg'>{attended}</span>
        <span className='type-title-md text-fg-muted'>/</span>
        <span className='tnum type-title-md text-fg-muted'>{total}</span>
        <span className='ml-1 type-label-lg text-fg-muted'>일</span>
      </p>
      <ol className='mt-2.5 flex gap-0.5' aria-hidden='true'>
        {bars.map((filled, i) => (
          <li key={i} className={cx('h-2 min-w-0 flex-1 rounded-pill', filled ? 'bg-complete-line' : 'bg-surface-3')} />
        ))}
      </ol>
    </div>
  );
}

/** 클럽 카드의 진행 줄 — 회차 대신 날짜. 캡틴은 출석 판과 같은 명부에서 멤버 수 · 기수 출석률을 읽는다. */
function ClubProgress({ study, upcoming }: { study: JoinedStudy; upcoming: boolean }) {
  const captain = study.role === 'captain' && !upcoming;
  const groupId = useStudyGroupInfo(captain ? study.study_id : Number.NaN).data?.studyGroup.id;
  const roster = useClubRoster(study.study_id, captain ? groupId : undefined, true).data;
  const month = cohortSpan(study)?.slice(5, 7);
  const line = upcoming
    ? month
      ? `${Number(month)}월 1일 시작`
      : '일정 준비 중'
    : captain
      ? captainProgress(
          study,
          roster && {
            members: roster.participants.filter((p) => !p.leftAt).length,
            rate: roster.study.avgAttendanceRate,
          },
        )
      : crewProgress(study);
  return <p className='min-w-0 type-title-md text-fg'>{line}</p>;
}

function StudyItem({ study, locale, wallTz }: { study: JoinedStudy; locale: Locale; wallTz: WallTz }) {
  const { icon: Icon } = categoryMeta(study.category);
  const life = lifeStatus(study);
  const completed = isCompleted(study);
  const left = life === 'ended' && !completed;
  const book = myAttendanceBook(study);
  const club = study.kind === 'club';
  // 이 스터디에서 내 역할 — 서버의 participantRole·captain 이 정한다
  const role = study.role;
  // 카드는 스터디 일정으로 간다. 참여를 중단한 스터디는 더 이상 참가자가 아니라 링크가 없다.
  const linked = !(life === 'ended' && !completed);

  return (
    <li>
      <Card
        padding='lg'
        className={cx(
          'relative flex gap-4 overflow-hidden',
          linked && 'cursor-pointer transition-colors hover:border-border-strong hover:bg-surface-1',
          completed && 'border-complete-line bg-complete-bg shadow-sm',
        )}
      >
        {completed && <span className='absolute inset-y-0 left-0 w-1 bg-complete-line' aria-hidden='true' />}
        <span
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
                  <Link
                    href={schedulePath(locale, study)}
                    className="min-w-0 truncate type-body-md text-fg after:absolute after:inset-0 after:content-['']"
                  >
                    {t(study.title, locale)}
                  </Link>
                ) : (
                  <span className='min-w-0 truncate type-body-md text-fg'>{t(study.title, locale)}</span>
                )}
                {/* 크루는 표시하지 않는다 — 대부분 모든 카드가 크루라 정보가 없다 */}
                {role !== 'crew' && (
                  <span className='shrink-0'>
                    <Badge tone={role}>{SCHEDULE_ROLE_LABEL[role]}</Badge>
                  </span>
                )}
              </div>
              <p className='mt-0.5 type-body-sm text-fg-muted'>
                {club ? (cohortSpan(study) ?? '기간 미정') : durationOf(study, locale, wallTz)}
              </p>
            </div>
            <span className='flex shrink-0 items-center gap-0.5'>
              <span className='ml-1'>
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

          {completed && club ? (
            <ClubMissionClear study={study} />
          ) : completed ? (
            <MissionClear book={book} />
          ) : club && life !== 'ended' ? (
            <div className='mt-3'>
              <ClubProgress study={study} upcoming={life === 'upcoming'} />
            </div>
          ) : (
            <div className='mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2'>
              <p className={cx('min-w-0', left ? 'type-label-lg text-fg-muted' : 'type-title-md text-fg')}>
                {upcomingOf(study, locale, wallTz)}
              </p>
            </div>
          )}
        </div>
      </Card>
    </li>
  );
}

/**
 * 내 스터디 — 참여 목록.
 *
 * 기본 탭은 참여중. 이번 주 회차는 주간 줄에서 보고, 카드나 주간 칸을 누르면 그 스터디의
 * 스터디 일정으로 간다. 출석 기록·디스코드·자료실은 스터디 일정에 있다.
 */
// 목록 조건을 URL 로 든다(useSearchParams) — 정적 프리렌더에서는 Suspense 경계가 있어야 레이아웃이 함께 렌더된다
export default function MyJoinedPage() {
  return (
    <Suspense>
      <MyJoinedPageContent />
    </Suspense>
  );
}

function MyJoinedPageContent() {
  const params = useParams();
  const router = useRouter();
  const locale = ((params?.locale as string) ?? 'ko') as Locale;
  const [ready, setReady] = useState(false);
  const [accountId, setAccountId] = useState<number>();
  // 상태·역할·정렬·페이지는 URL 이 정본이다 — 스터디를 열었다 뒤로 와도 그대로다
  const [query, setQuery] = useUrlState(URL_DEFAULTS, URL_ALLOWED);
  const filter = query.status as Filter;
  const role = query.role as RoleFilter;
  const sort = (query.sort || defaultSortOf(filter)) as SortKey;
  const page = pageOf(query.page);
  const wallTz = useDisplayTimeZone();
  const [weekOffset, setWeekOffset] = useState(0);
  const weekStart = addDays(mondayOf(ymdInTz(new Date(), wallTz)), weekOffset * 7);
  const listTop = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const u = IS_DEV ? syncPreview() : getUser();
    if (!u) {
      router.replace(`/${locale}/login?next=/${locale}/my/joined`);
      return;
    }
    if (!u.onboardingCompletedAt) {
      router.replace(`/${locale}/onboarding?next=${encodeURIComponent(`/${locale}/my/joined`)}`);
      return;
    }
    setAccountId(u.id);
    setReady(true);
  }, [locale, router]);

  const { data: mine = [], isPending, isError, fetchStatus, refetch } = useMyStudies(accountId);

  // 클럽은 날마다 회차가 있어 주간 일정에 넣지 않는다 — 카드의 「16일째」가 대신한다 (ST-044)
  const days = useMemo(
    () =>
      weekDays(
        mine.filter((s) => s.kind !== 'club'),
        locale,
        wallTz,
        weekStart,
      ),
    [mine, locale, wallTz, weekStart],
  );
  const thisWeek = weekStart === mondayOf(ymdInTz(new Date(), wallTz));

  const hasMine = mine.some(isMine);

  const shown = useMemo(
    () => studiesIn(mine, filter, sort, role, wallTz, locale),
    [mine, filter, sort, role, wallTz, locale],
  );

  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const pageSafe = Math.min(page, pages);
  const paged = shown.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE);

  function changeFilter(next: Filter) {
    // 정렬을 비우면 새 상태의 기본 정렬로 돌아간다
    setQuery({ status: next, sort: '', page: '1' });
  }

  function changePage(next: number) {
    setQuery({ page: String(next) });
    listTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  if (!ready || (isPending && !isError)) {
    return <div className='px-6 py-16 text-center type-body-sm text-fg-secondary'>불러오는 중…</div>;
  }

  if (isError) {
    return (
      <div className='px-6 py-16 text-center'>
        <p className='type-body-sm text-fg-secondary'>스터디 목록을 불러오지 못했습니다. 다시 시도해 주세요.</p>
        <Button variant='secondary' size='sm' className='mt-4' onClick={() => refetch()}>
          다시 시도
        </Button>
      </div>
    );
  }

  return (
    <div className={`${PAGE} pb-16 pt-10`}>
      {filter === 'ended' && fetchStatus === 'idle' && <NotificationReadReceipt />}
      <div className='flex items-center justify-between gap-3'>
        <h1 className='min-w-0 type-headline-lg'>내 스터디</h1>
        <StudyFeedbackButton locale={locale} />
      </div>

      {needsProfile(getUser()) && <ProfileBackfillBanner locale={locale} next={`/${locale}/my/joined`} />}

      <WeekStrip
        days={days}
        thisWeek={thisWeek}
        locale={locale}
        wallTz={wallTz}
        studies={mine}
        accountId={accountId}
        onPrev={() => setWeekOffset((offset) => offset - 1)}
        onNext={() => setWeekOffset((offset) => offset + 1)}
      />

      <div className='mt-5 flex flex-wrap items-center gap-2'>
        <SegmentTabs label='참여 상태' value={filter} options={FILTERS} onChange={changeFilter} />
        <div className='ml-auto flex flex-wrap items-center gap-2'>
          {hasMine && (
            <Select
              aria-label='역할'
              value={role}
              onChange={(ev) => {
                setQuery({ role: ev.target.value, page: '1' });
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
            aria-label='정렬'
            value={sort}
            onChange={(ev) => {
              setQuery({ sort: ev.target.value, page: '1' });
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
        <div className='mt-8'>
          <EmptyState
            icon={<BookOpen size={28} />}
            title={
              role === 'manage'
                ? '운영하는 스터디가 없습니다'
                : role === 'join'
                  ? '크루로 참여한 스터디가 없습니다'
                  : EMPTY[filter].title
            }
            description={
              role === 'manage'
                ? '이 탭에는 캡틴이나 네비게이터로 맡은 스터디가 없습니다.'
                : role === 'join'
                  ? '이 탭에는 크루로 참여한 스터디가 없습니다.'
                  : EMPTY[filter].description
            }
          />
        </div>
      ) : (
        <div ref={listTop}>
          <ul className='mt-6 flex flex-col gap-3'>
            {paged.map((study) => (
              <StudyItem key={study.id} study={study} locale={locale} wallTz={wallTz} />
            ))}
          </ul>
          {pages > 1 && <Pagination className='mt-8' page={pageSafe} total={pages} onChange={changePage} />}
        </div>
      )}
    </div>
  );
}
