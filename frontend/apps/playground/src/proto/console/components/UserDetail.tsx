'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { StatusBadge, TYPE_TONE } from '@console/components/FeedbacksTable';
import { LIFECYCLE_LABEL, LIFECYCLE_TONE } from '@console/components/lifecycle';
import { RoleBadgeSelect } from '@console/components/RoleBadgeSelect';
import { discordHandle } from '@console/lib/discord';
import { formatConsoleTimestamp } from '@console/lib/display-timezone';
import { maskEmail } from '@console/lib/mask';
import { assignBlockReason, requestRoleChange, type AccountRole } from '@console/lib/roles';
import {
  filterParticipations,
  getUserDetail,
  summarizeUserDetail,
  type UserDetailRecord,
  type UserEventRegistrationStatus,
  type UserParticipationFilter,
  type UserParticipationStatus,
} from '@console/lib/user-detail';
import { DORMANCY_DESCRIPTION } from '@console/lib/user-dormancy';
import { consoleUsers, ownedOngoingStudies } from '@console/lib/users';
import { useUsersListHref } from '@console/lib/users-list-return';
import { useDisplayTimeZone } from '@core/lib/use-display-timezone';
import {
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  IconButton,
  Pagination,
  Segmented,
  Select,
  StatCard,
  TableCard,
  Tabs,
  cx,
  toast,
  type BadgeTone,
} from '@studyclub/ui';
import { ArrowLeft, Eye, EyeOff, ThumbsUp } from 'lucide-react';

import { FEEDBACK_TYPE_LABEL } from '@/proto/lib/feedback';

type DetailTab = 'studies' | 'events' | 'feedbacks' | 'retros';

const VALID_TABS: DetailTab[] = ['studies', 'events', 'feedbacks', 'retros'];
const PAGE_SIZE = 20;

const PARTICIPATION_FILTERS: { value: UserParticipationFilter; label: string }[] = [
  { value: 'ALL', label: '전체' },
  { value: 'ACTIVE', label: '참여 중' },
  { value: 'COMPLETED', label: '완주' },
  { value: 'WITHDRAWN', label: '참여 중단' },
];

const PARTICIPATION_STATUS_META: Record<UserParticipationStatus, { label: string; tone: BadgeTone }> = {
  ACTIVE: { label: '참여 중', tone: 'present' },
  PAUSED: { label: '일시 중단', tone: 'late' },
  COMPLETED: { label: '완주', tone: 'inprogress' },
  WITHDRAWN: { label: '참여 중단', tone: 'neutral' },
};

const EVENT_STATUS_META: Record<UserEventRegistrationStatus, { label: string; tone: BadgeTone }> = {
  PENDING: { label: '확인 대기', tone: 'late' },
  CONFIRMED: { label: '참가 확정', tone: 'present' },
  DECLINED: { label: '거절', tone: 'error' },
  CANCELLED: { label: '취소', tone: 'neutral' },
};

function displayNameOf(detail: UserDetailRecord): string {
  if (detail.onboardingCompletedAt) return detail.user.name;
  const masked = maskEmail(detail.user.email);
  return masked.split('@')[0] || masked;
}

export function UserDetail({ id }: { id: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const listHref = useUsersListHref();
  const zone = useDisplayTimeZone();

  const detail = useMemo(() => getUserDetail(id), [id]);

  const rawTab = searchParams.get('tab');
  const activeTab: DetailTab = VALID_TABS.includes(rawTab as DetailTab) ? (rawTab as DetailTab) : 'studies';

  const [accountRole, setAccountRole] = useState<AccountRole>(detail?.user.account ?? 'crew');
  const [savingRole, setSavingRole] = useState(false);
  const [emailShown, setEmailShown] = useState(false);
  const [discordShown, setDiscordShown] = useState(false);
  const [studyFilter, setStudyFilter] = useState<UserParticipationFilter>('ALL');
  const [retroStudy, setRetroStudy] = useState('all');
  const [eventsPage, setEventsPage] = useState(1);
  const [feedbacksPage, setFeedbacksPage] = useState(1);
  const [retrosPage, setRetrosPage] = useState(1);

  // 다른 유저로 옮겨 가면 열람 상태·필터를 즉시 초기화한다 (POL-0007).
  useEffect(() => {
    setAccountRole(detail?.user.account ?? 'crew');
    setSavingRole(false);
    setEmailShown(false);
    setDiscordShown(false);
    setStudyFilter('ALL');
    setRetroStudy('all');
    setEventsPage(1);
    setFeedbacksPage(1);
    setRetrosPage(1);
  }, [detail]);

  const setTab = useCallback(
    (next: string) => {
      if (!VALID_TABS.includes(next as DetailTab)) return;
      const params = new URLSearchParams(searchParams.toString());
      if (next === 'studies') params.delete('tab');
      else params.set('tab', next);
      const qs = params.toString();
      router.replace(`/proto/console/users/${encodeURIComponent(id)}${qs ? `?${qs}` : ''}`, { scroll: false });
    },
    [id, router, searchParams],
  );

  const changeAccount = useCallback(
    async (next: AccountRole) => {
      if (!detail || accountRole === next || savingRole) return;
      setSavingRole(true);
      try {
        await requestRoleChange(detail.user.id);
        setAccountRole(next);
        toast.success('변경 성공. 디스코드 권한은 별도로 변경해야 합니다.', { duration: 6000 });
      } catch {
        toast.error(
          (t) => (
            <span className='flex items-center gap-3'>
              권한을 바꾸지 못했습니다. 다시 시도해 주세요.
              <Button
                type='button'
                variant='tertiary'
                size='sm'
                onClick={() => {
                  toast.dismiss(t.id);
                  void changeAccount(next);
                }}
              >
                다시 시도
              </Button>
            </span>
          ),
          { duration: 8000 },
        );
      } finally {
        setSavingRole(false);
      }
    },
    [accountRole, detail, savingRole],
  );

  if (!detail) {
    return (
      <div className='flex flex-col gap-4'>
        <Link
          href={listHref}
          className='inline-flex w-fit items-center gap-1.5 type-label-lg text-fg-secondary hover:text-fg'
        >
          <ArrowLeft size={15} /> 유저 목록
        </Link>
        <EmptyState
          title='유저를 찾을 수 없습니다.'
          description='탈퇴했거나 존재하지 않는 회원입니다.'
          action={
            <ButtonLink href={listHref} linkAs={Link} variant='secondary' size='sm'>
              유저 목록으로
            </ButtonLink>
          }
        />
      </div>
    );
  }

  const summary = summarizeUserDetail(detail);
  const name = displayNameOf(detail);
  const handle = discordHandle(detail.user.email);
  const actorId = consoleUsers.find((r) => r.account === 'captain')?.id ?? '';
  const captainCount = consoleUsers.filter((r) => r.account === 'captain').length;
  const ownsOngoing = accountRole === 'captain' && ownedOngoingStudies(detail.user.id).length > 0;
  const blocked =
    assignBlockReason({
      isSelf: detail.user.id === actorId,
      targetRole: accountRole,
      captainCount,
    }) ?? (ownsOngoing ? '담당 중인 스터디가 있습니다. 스터디 신청자 탭에서 담당 캡틴을 먼저 바꿔 주세요.' : null);

  const activeSubParts: string[] = [];
  if (summary.navigatorCount > 0) activeSubParts.push(`네비게이터 ${summary.navigatorCount}`);
  if (summary.ownedOngoingCount > 0) activeSubParts.push(`담당 캡틴 ${summary.ownedOngoingCount}`);

  const filteredParticipations = filterParticipations(detail.participations, studyFilter);
  const retroStudies = [...new Set(detail.retros.map((r) => r.studyTitle))];
  const filteredRetros = retroStudy === 'all' ? detail.retros : detail.retros.filter((r) => r.studyTitle === retroStudy);

  const eventPageCount = Math.max(1, Math.ceil(detail.events.length / PAGE_SIZE));
  const pagedEvents = detail.events.slice((eventsPage - 1) * PAGE_SIZE, eventsPage * PAGE_SIZE);

  const feedbackPageCount = Math.max(1, Math.ceil(detail.feedbacks.length / PAGE_SIZE));
  const pagedFeedbacks = detail.feedbacks.slice((feedbacksPage - 1) * PAGE_SIZE, feedbacksPage * PAGE_SIZE);

  const retroPageCount = Math.max(1, Math.ceil(filteredRetros.length / PAGE_SIZE));
  const pagedRetros = filteredRetros.slice((retrosPage - 1) * PAGE_SIZE, retrosPage * PAGE_SIZE);

  const lastLoginText = detail.user.lastLoginAt ? formatConsoleTimestamp(detail.user.lastLoginAt, zone) : '—';
  const showLegacyNickname = !detail.jobTitle && !detail.regionLabel && Boolean(detail.legacyDiscordNickname);

  return (
    <div className='flex flex-col gap-5'>
      <Link
        data-anno='detail:1'
        href={listHref}
        className='inline-flex w-fit items-center gap-1.5 type-label-lg text-fg-secondary hover:text-fg'
      >
        <ArrowLeft size={15} /> 유저 목록
      </Link>

      {/* 상단 헤더 + 기본 정보 카드 */}
      <article className='card divide-y divide-border overflow-hidden p-0'>
        <header data-anno='detail:2' className='flex flex-wrap items-start justify-between gap-4 px-6 py-5'>
          <div className='flex min-w-0 items-center gap-3.5'>
            <Avatar
              name={name}
              size={40}
              role={accountRole === 'captain' ? 'captain' : summary.navigatorCount > 0 ? 'navigator' : 'member'}
            />
            <div className='min-w-0'>
              <div className='flex flex-wrap items-center gap-2'>
                <h1 className='type-headline-md text-fg'>
                  {name}
                  {detail.realName && <span className='ml-1.5 type-body-sm font-normal text-fg-muted'>({detail.realName})</span>}
                </h1>
                {!detail.onboardingCompletedAt && <Badge tone='neutral'>온보딩 미완료</Badge>}
                {detail.user.status === 'dormant' && (
                  <span title={DORMANCY_DESCRIPTION}>
                    <Badge tone='late'>휴면</Badge>
                  </span>
                )}
                {detail.superAdmin && <Badge tone='captain'>최고 관리자</Badge>}
              </div>
              <p className='tnum mt-1 type-label-sm text-fg-muted'>
                {detail.onboardingCompletedAt ? `온보딩 완료 (${detail.onboardingCompletedAt})` : '온보딩 미완료'} · 최근 로그인{' '}
                {lastLoginText}
                {showLegacyNickname && ` · 디스코드 별명 ${detail.legacyDiscordNickname}`}
              </p>
            </div>
          </div>

          <div className='flex shrink-0 items-center'>
            <RoleBadgeSelect
              role={accountRole}
              blocked={blocked}
              saving={savingRole}
              onChange={(next) => void changeAccount(next)}
            />
          </div>
        </header>

        <section data-anno='detail:3' className='grid grid-cols-1 gap-x-8 gap-y-2.5 px-6 py-4 type-body-sm sm:grid-cols-2'>
          <div className='flex items-center justify-between gap-3 py-0.5'>
            <span className='shrink-0 text-fg-muted'>직군</span>
            <span className={detail.jobTitle ? 'font-medium text-fg' : 'text-fg-muted'}>{detail.jobTitle ?? '—'}</span>
          </div>

          <div className='flex items-center justify-between gap-3 py-0.5'>
            <span className='shrink-0 text-fg-muted'>지역</span>
            <span className={detail.regionLabel ? 'font-medium text-fg' : 'text-fg-muted'}>{detail.regionLabel ?? '—'}</span>
          </div>

          <div className='flex items-center justify-between gap-3 py-0.5'>
            <span className='shrink-0 text-fg-muted'>이메일</span>
            <span className='inline-flex min-w-0 items-center gap-1.5'>
              <span className='tnum truncate font-medium text-fg' title={emailShown ? detail.user.email : undefined}>
                {emailShown ? detail.user.email : maskEmail(detail.user.email)}
              </span>
              <IconButton
                variant='tertiary'
                size='xs'
                onClick={() => setEmailShown((v) => !v)}
                aria-label={emailShown ? '전체 주소 가리기' : '전체 주소 보기'}
                title={emailShown ? '가리기' : '전체 주소 보기'}
                icon={emailShown ? <EyeOff /> : <Eye />}
              />
            </span>
          </div>

          <div className='flex items-center justify-between gap-3 py-0.5'>
            <span className='shrink-0 text-fg-muted'>시간대</span>
            <span className={detail.timeZone ? 'font-medium text-fg' : 'text-fg-muted'}>{detail.timeZone ?? '—'}</span>
          </div>

          <div className='flex items-center justify-between gap-3 py-0.5'>
            <span className='shrink-0 text-fg-muted'>디스코드</span>
            {handle ? (
              <span className='inline-flex items-center gap-1.5'>
                <span className='font-medium text-fg'>{discordShown ? `@${handle}` : '연동'}</span>
                <IconButton
                  variant='tertiary'
                  size='xs'
                  onClick={() => setDiscordShown((v) => !v)}
                  aria-label={discordShown ? '디스코드 아이디 가리기' : '디스코드 아이디 보기'}
                  title={discordShown ? '가리기' : '디스코드 아이디 보기'}
                  icon={discordShown ? <EyeOff /> : <Eye />}
                />
              </span>
            ) : (
              <span className='font-medium text-warning-700'>미연동</span>
            )}
          </div>

          <div className='flex items-center justify-between gap-3 py-0.5'>
            <span className='shrink-0 text-fg-muted'>가입일</span>
            <span className='tnum font-medium text-fg'>{detail.user.joinedAt}</span>
          </div>

          <div className='flex items-center justify-between gap-3 py-0.5'>
            <span className='shrink-0 text-fg-muted'>로그인 수단</span>
            <span className='font-medium text-fg'>{detail.loginProviders.join(', ')}</span>
          </div>

          <div className='flex items-center justify-between gap-3 py-0.5'>
            <span className='shrink-0 text-fg-muted'>마케팅 동의</span>
            <span className={detail.marketingConsent ? 'tnum font-medium text-fg' : 'text-fg-muted'}>
              {detail.marketingConsent
                ? `${detail.marketingConsent.agreed ? '동의' : '미동의'} (${detail.marketingConsent.date})`
                : '—'}
            </span>
          </div>
        </section>
      </article>

      {/* 요약 지표 4칸 */}
      <section data-anno='detail:4' className='grid grid-cols-2 gap-3 md:grid-cols-4'>
        <StatCard
          label='참여 중'
          value={<span className='flex items-baseline tnum type-title-lg'>{summary.activeCount}</span>}
          sub={activeSubParts.length > 0 ? activeSubParts.join(' · ') : '담당 없음'}
        />
        <StatCard
          label='누적 스터디·클럽'
          value={
            <span className='flex flex-wrap items-baseline gap-x-1.5 tnum type-title-lg'>
              <span className='whitespace-nowrap'>완주 {summary.completedCount}</span>
              <span className='font-normal text-fg-muted' aria-hidden>
                ·
              </span>
              <span className='whitespace-nowrap'>중단 {summary.withdrawnCount}</span>
            </span>
          }
          sub={`전체 참여 ${summary.totalParticipations}`}
        />
        <StatCard
          label='행사 참여'
          value={<span className='flex items-baseline whitespace-nowrap tnum type-title-lg'>확정 {summary.confirmedEventsCount}</span>}
          sub={`전체 신청 ${summary.totalEventsCount}`}
        />
        <StatCard
          label='문의 · 회고'
          value={
            <span className='flex flex-wrap items-baseline gap-x-1.5 tnum type-title-lg'>
              <span className='whitespace-nowrap'>문의 {summary.feedbackCount}</span>
              <span className='font-normal text-fg-muted' aria-hidden>
                ·
              </span>
              <span className='whitespace-nowrap'>회고 {summary.retroCount}</span>
            </span>
          }
          sub='누적 작성 기록'
        />
      </section>

      {/* 4개 탭 */}
      <section>
        <Tabs
          activeKey={activeTab}
          onChange={setTab}
          items={[
            { key: 'studies', label: '스터디 · 클럽', badge: detail.participations.length + detail.ownedStudies.length },
            { key: 'events', label: '행사', badge: detail.events.length },
            { key: 'feedbacks', label: '문의 · 오류 신고', badge: detail.feedbacks.length },
            { key: 'retros', label: '회고', badge: detail.retros.length },
          ]}
        />

        <div className='mt-5'>
          {activeTab === 'studies' && (
            <div data-anno='detail:5' className='flex flex-col gap-6'>
              {detail.ownedStudies.length > 0 && (
                <section>
                  <h2 className='mb-2.5 flex items-baseline gap-1.5 type-title-md text-fg'>
                    담당 캡틴 스터디
                    <span className='tnum type-label-sm font-normal text-fg-muted'>{detail.ownedStudies.length}</span>
                  </h2>
                  <TableCard>
                    <thead>
                      <tr>
                        <th className='w-[46%]'>스터디명</th>
                        <th className='whitespace-nowrap'>구분</th>
                        <th className='whitespace-nowrap'>스터디 상태</th>
                        <th className='whitespace-nowrap'>진행 기간</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.ownedStudies.map((s) => (
                        <tr key={s.studyId}>
                          <td className='font-semibold'>
                            <Link
                              href={`/proto/console/studies/${s.studyId}?tab=crew`}
                              className='hover:text-brand hover:underline underline-offset-4'
                            >
                              {s.title}
                            </Link>
                          </td>
                          <td className='whitespace-nowrap'>
                            <Badge tone={s.kind === 'CLUB' ? 'recruiting' : 'neutral'}>
                              {s.kind === 'CLUB' ? '클럽' : '스터디'}
                            </Badge>
                          </td>
                          <td className='whitespace-nowrap'>
                            <Badge tone={LIFECYCLE_TONE[s.lifecycle]} dot className='px-2.5 py-1 font-semibold'>
                              {LIFECYCLE_LABEL[s.lifecycle]}
                            </Badge>
                          </td>
                          <td className='tnum whitespace-nowrap type-label-sm text-fg-muted'>{s.period}</td>
                        </tr>
                      ))}
                    </tbody>
                  </TableCard>
                </section>
              )}

              <section>
                <div className='mb-3 flex flex-wrap items-center justify-between gap-2'>
                  <Segmented
                    shape='pill'
                    options={PARTICIPATION_FILTERS}
                    value={studyFilter}
                    onChange={setStudyFilter}
                  />
                  <span className='tnum type-body-sm text-fg-muted'>{filteredParticipations.length}건</span>
                </div>

                <TableCard>
                  <thead>
                    <tr>
                      <th className='w-[30%]'>스터디명</th>
                      <th className='whitespace-nowrap'>구분</th>
                      <th className='whitespace-nowrap'>소속 반</th>
                      <th className='whitespace-nowrap'>역할</th>
                      <th className='whitespace-nowrap'>참여 상태</th>
                      <th className='whitespace-nowrap'>출석 · 달성</th>
                      <th className='whitespace-nowrap'>참여 기간</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredParticipations.map((p) => {
                      const statusMeta = PARTICIPATION_STATUS_META[p.status];
                      return (
                        <tr key={`${p.studyId}-${p.title}-${p.period}`}>
                          <td className='font-semibold'>
                            <Link
                              href={`/proto/console/studies/${p.studyId}`}
                              className='hover:text-brand hover:underline underline-offset-4'
                            >
                              {p.title}
                            </Link>
                          </td>
                          <td className='whitespace-nowrap'>
                            <Badge tone={p.kind === 'CLUB' ? 'recruiting' : 'neutral'}>
                              {p.kind === 'CLUB' ? '클럽' : '스터디'}
                            </Badge>
                          </td>
                          <td className='whitespace-nowrap type-label-sm text-fg-secondary'>{p.groupName ?? '—'}</td>
                          <td className='whitespace-nowrap'>
                            {p.role === 'LEADER' ? (
                              <Badge tone='navigator'>네비게이터</Badge>
                            ) : (
                              <span className='type-label-sm text-fg-secondary'>크루</span>
                            )}
                          </td>
                          <td className='whitespace-nowrap'>
                            <Badge tone={statusMeta.tone} dot>
                              {statusMeta.label}
                            </Badge>
                          </td>
                          <td className='tnum whitespace-nowrap type-label-sm'>
                            <span className='font-semibold text-fg'>{p.attendanceMain}</span>
                            {p.attendanceSub && <span className='ml-1 text-fg-muted'>{p.attendanceSub}</span>}
                          </td>
                          <td className='tnum whitespace-nowrap type-label-sm text-fg-muted'>{p.period}</td>
                        </tr>
                      );
                    })}
                    {filteredParticipations.length === 0 && (
                      <tr>
                        <td colSpan={7} className='py-10 text-center text-fg-muted'>
                          {detail.participations.length === 0
                            ? '참여한 스터디가 없습니다.'
                            : '선택한 조건의 참여 이력이 없습니다.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </TableCard>
              </section>
            </div>
          )}

          {activeTab === 'events' && (
            <div data-anno='detail:6'>
              <TableCard>
                <thead>
                  <tr>
                    <th className='w-[36%]'>행사명</th>
                    <th className='whitespace-nowrap'>행사 일시</th>
                    <th className='whitespace-nowrap'>참여 방식</th>
                    <th className='whitespace-nowrap'>신청 상태</th>
                    <th className='whitespace-nowrap'>신청일</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedEvents.map((ev) => {
                    const meta = EVENT_STATUS_META[ev.status];
                    return (
                      <tr key={`${ev.eventId}-${ev.appliedAt}`}>
                        <td className='font-semibold'>
                          <Link
                            href={`/proto/console/events/${ev.eventId}`}
                            className='hover:text-brand hover:underline underline-offset-4'
                          >
                            {ev.title}
                          </Link>
                        </td>
                        <td className='tnum whitespace-nowrap type-label-sm text-fg-secondary'>
                          {formatConsoleTimestamp(ev.eventAt, zone)}
                        </td>
                        <td className='whitespace-nowrap type-label-sm text-fg-secondary'>{ev.channel}</td>
                        <td className='whitespace-nowrap'>
                          <Badge tone={meta.tone} dot>
                            {meta.label}
                          </Badge>
                        </td>
                        <td className='tnum whitespace-nowrap type-label-sm text-fg-muted'>{ev.appliedAt}</td>
                      </tr>
                    );
                  })}
                  {pagedEvents.length === 0 && (
                    <tr>
                      <td colSpan={5} className='py-10 text-center text-fg-muted'>
                        신청한 행사가 없습니다.
                      </td>
                    </tr>
                  )}
                </tbody>
              </TableCard>
              <Pagination page={eventsPage} total={eventPageCount} onChange={setEventsPage} className='mt-4' />
            </div>
          )}

          {activeTab === 'feedbacks' && (
            <div data-anno='detail:7'>
              <TableCard>
                <thead>
                  <tr>
                    <th className='whitespace-nowrap'>접수 시각</th>
                    <th className='whitespace-nowrap'>유형</th>
                    <th className='w-[44%]'>제목</th>
                    <th className='whitespace-nowrap'>상태</th>
                    <th className='whitespace-nowrap'>회신 여부</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedFeedbacks.map((fb) => (
                    <tr key={fb.id}>
                      <td className='tnum whitespace-nowrap type-label-sm text-fg-secondary'>
                        {formatConsoleTimestamp(fb.createdAt, zone)}
                      </td>
                      <td className='whitespace-nowrap'>
                        <Badge tone={TYPE_TONE[fb.type]}>{FEEDBACK_TYPE_LABEL[fb.type]}</Badge>
                      </td>
                      <td className='max-w-0 truncate font-semibold' title={fb.title}>
                        <Link
                          href={`/proto/console/feedbacks/${fb.id}`}
                          className='hover:text-brand hover:underline underline-offset-4'
                        >
                          {fb.title}
                        </Link>
                      </td>
                      <td className='whitespace-nowrap'>
                        <StatusBadge status={fb.status} />
                      </td>
                      <td className='whitespace-nowrap type-label-sm text-fg-secondary'>
                        {fb.replied ? '회신 완료' : '미회신'}
                      </td>
                    </tr>
                  ))}
                  {pagedFeedbacks.length === 0 && (
                    <tr>
                      <td colSpan={5} className='py-10 text-center text-fg-muted'>
                        접수한 문의·오류 신고가 없습니다.
                      </td>
                    </tr>
                  )}
                </tbody>
              </TableCard>
              <Pagination page={feedbacksPage} total={feedbackPageCount} onChange={setFeedbacksPage} className='mt-4' />
            </div>
          )}

          {activeTab === 'retros' && (
            <div data-anno='detail:8' className='flex flex-col gap-3'>
              {detail.retros.length > 0 && (
                <div className='flex flex-wrap items-center justify-between gap-2'>
                  <Select
                    size='sm'
                    aria-label='스터디'
                    value={retroStudy}
                    onChange={(e) => {
                      setRetroStudy(e.target.value);
                      setRetrosPage(1);
                    }}
                    className={cx(
                      'w-auto shrink-0',
                      retroStudy === 'all' ? 'border-border-strong text-fg-secondary' : 'border-brand font-semibold text-fg',
                    )}
                  >
                    <option value='all'>{retroStudy === 'all' ? '스터디' : '전체'}</option>
                    {retroStudies.map((title) => (
                      <option key={title} value={title}>
                        {title}
                      </option>
                    ))}
                  </Select>
                  <span className='tnum type-body-sm text-fg-muted'>{filteredRetros.length}건</span>
                </div>
              )}

              {pagedRetros.length === 0 ? (
                <Card className='py-10 text-center type-body-sm text-fg-muted'>
                  {detail.retros.length === 0 ? '작성한 회고가 없습니다.' : '선택한 스터디의 회고가 없습니다.'}
                </Card>
              ) : (
                pagedRetros.map((r) => (
                  <article key={r.id} className='card overflow-hidden p-0'>
                    <header className='flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-2 px-5 py-3 type-label-sm'>
                      <div className='flex flex-wrap items-center gap-2'>
                        <Link
                          href={`/proto/console/studies/${r.studyId}?tab=retro`}
                          className='font-semibold text-fg hover:text-brand hover:underline underline-offset-4'
                        >
                          {r.studyTitle}
                        </Link>
                        <span className='text-fg-muted'>·</span>
                        <span className='text-fg-secondary'>{r.groupName}</span>
                        <span className='text-fg-muted'>·</span>
                        <span className='font-medium text-fg'>{r.round}</span>
                      </div>
                      <span className='tnum text-fg-muted'>{formatConsoleTimestamp(r.writtenAt, zone)}</span>
                    </header>
                    <div className='divide-y divide-border px-5 py-1 type-body-sm'>
                      <div className='py-3'>
                        <div className='mb-1 flex items-center justify-between'>
                          <span className='type-label-sm font-semibold text-fg-muted'>좋았던 점</span>
                          <span className='tnum inline-flex items-center gap-1 type-label-sm text-fg-muted'>
                            <ThumbsUp size={12} aria-hidden /> {r.goodLikes}
                          </span>
                        </div>
                        <p className='whitespace-pre-wrap break-words text-fg'>{r.good}</p>
                      </div>
                      <div className='py-3'>
                        <div className='mb-1 flex items-center justify-between'>
                          <span className='type-label-sm font-semibold text-fg-muted'>개선할 점</span>
                          <span className='tnum inline-flex items-center gap-1 type-label-sm text-fg-muted'>
                            <ThumbsUp size={12} aria-hidden /> {r.improveLikes}
                          </span>
                        </div>
                        <p className='whitespace-pre-wrap break-words text-fg'>{r.improve}</p>
                      </div>
                      {r.feeling && (
                        <div className='py-3'>
                          <div className='mb-1 flex items-center justify-between'>
                            <span className='type-label-sm font-semibold text-fg-muted'>소감</span>
                            <span className='tnum inline-flex items-center gap-1 type-label-sm text-fg-muted'>
                              <ThumbsUp size={12} aria-hidden /> {r.feelingLikes}
                            </span>
                          </div>
                          <p className='whitespace-pre-wrap break-words text-fg'>{r.feeling}</p>
                        </div>
                      )}
                    </div>
                  </article>
                ))
              )}

              <Pagination page={retrosPage} total={retroPageCount} onChange={setRetrosPage} className='mt-2' />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
