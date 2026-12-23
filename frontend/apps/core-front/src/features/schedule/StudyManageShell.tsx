'use client';

import Link from 'next/link';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import type { Study } from '@studyclub/types';
import type { Locale } from '@studyclub/types';
import { Button, FilterChip, Modal, cx } from '@studyclub/ui';
import { ArrowLeft, ExternalLink } from 'lucide-react';

import { useClubRoster } from '@/features/attendance/queries';
import { getUser } from '@/features/auth/auth';
import { StudyFeedbackButton } from '@/features/feedback/StudyFeedbackButton';
import { pendingRetroCount } from '@/features/meeting-retro/model';
import { useRetroStatus } from '@/features/meeting-retro/queries';
import { useJoinedStudyMemberships } from '@/features/my-studies/queries';
import { NotificationUnavailable } from '@/features/notifications/components/NotificationUnavailable';
import { parseNotificationParam } from '@/features/notifications/notification-param';
import { useNotificationRefresh } from '@/features/notifications/use-notification-refresh';
import { currentPath, memberEntryPath, profileCompletionPath } from '@/features/profile-fields/access';
import { ProfileBackfillBanner } from '@/features/profile-fields/ProfileConsent';
import { useProfileCompleted } from '@/features/profile-fields/use-profile-completed';
import { type NavigatorGroup, type ScheduleRole } from '@/features/schedule/meetings';
import { useStudyGroupInfo, useStudyMeetings } from '@/features/schedule/queries';
import { StudyInfoCard } from '@/features/schedule/StudyInfoCard';
import { useStudyDetail } from '@/features/studies/queries';
import { track } from '@/lib/analytics';
import { ApiError } from '@/lib/http';
import { t } from '@/lib/i18n';

type ManageCtx = {
  study: Study;
  group: NavigatorGroup;
  groupId: number;
  locale: Locale;
  notificationId: number | null;
  checkingAccess: boolean;
  role: ScheduleRole;
  captain: boolean;
  canEdit: boolean;
  /** 내 반을 보는 중인가 — 반 칩으로 같은 스터디의 다른 반을 보면 false */
  ownGroup: boolean;
  setDirty: (dirty: boolean) => void;
};

const BACKOFFICE_BASE = process.env.NEXT_PUBLIC_BACKOFFICE_URL ?? 'http://localhost:4701';

const Ctx = createContext<ManageCtx | null>(null);

/** 403 · 404 만 「볼 수 없음」이다 — 참여하지 않았거나 없는 스터디. 그 밖의 실패는 다시 받으면 열릴 수 있다 */
function isDenied(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 403 || error.status === 404);
}

export function useManage(): ManageCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useManage 는 StudyManageShell 안에서만 쓴다');
  return v;
}

export function StudyManageShell({ children }: { children: ReactNode }) {
  const params = useParams();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const locale = ((params?.locale as string) ?? 'ko') as Locale;
  const id = typeof params?.id === 'string' ? params.id : '';
  const base = `/${locale}/my/joined/${id}/schedule`;

  const [ready, setReady] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [rulesDirty, setRulesDirty] = useState(false);
  const anyDirty = dirty || rulesDirty;
  const [leaveTo, setLeaveTo] = useState<string | null>(null);

  useEffect(() => {
    const user = getUser();
    if (!user) {
      router.replace(`/${locale}/login?next=${encodeURIComponent(pathname)}`);
      return;
    }
    // 프로필이 비어 있으면 기존 일정 읽기만 열려 있다. 출석 · 회고 · 공지 탭은 막힌 화면이다
    const entry = memberEntryPath(user, locale, currentPath());
    if (entry) {
      track({ name: 'Profile Backfill Redirected', props: { source: 'gate' } });
      router.replace(entry);
      return;
    }
    setReady(true);
  }, [locale, pathname, router]);

  useEffect(() => {
    if (!anyDirty) return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [anyDirty]);

  useEffect(() => {
    if (!anyDirty) return;
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      const el = (e.target as Element | null)?.closest?.('a[href]');
      if (!(el instanceof HTMLAnchorElement) || el.target === '_blank') return;
      const url = new URL(el.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      const notification = parseNotificationParam(url.searchParams.get('notification'));
      if (url.pathname === window.location.pathname && notification === null) return;
      e.preventDefault();
      e.stopPropagation();
      setLeaveTo(`${url.pathname}${url.search}`);
    }
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [anyDirty]);

  const profileCompleted = useProfileCompleted();
  const studyQuery = useStudyDetail(Number(id));
  const { data: study, isPending, isError } = studyQuery;
  const club = study?.kind === 'club';
  // 클럽 기수의 첫 탭은 출석 판이다 — 보충 전에 열린 일정 읽기에 들지 않는다
  useEffect(() => {
    if (!profileCompleted && club) {
      track({ name: 'Profile Backfill Redirected', props: { source: 'gate' } });
      router.replace(profileCompletionPath(locale, currentPath()));
    }
  }, [profileCompleted, club, locale, router]);
  const groupQuery = useStudyGroupInfo(Number(id));
  const { data: groupInfo, isPending: groupPending, isError: groupError } = groupQuery;
  const notificationId = parseNotificationParam(searchParams.get('notification'));
  const checking = useNotificationRefresh(notificationId, groupQuery.refetch);
  // 캡틴 여부는 내 스터디 명부(GET /api/me/studies 의 `captain`)가 정한다 — 회차 응답의 me 에는 캡틴 표시가 없다
  const { data: myStudies } = useJoinedStudyMemberships();
  const { data: retroStatus } = useRetroStatus(Number(id), groupInfo?.studyGroup.id);

  // 일정 · 출석은 같은 스터디의 다른 반도 보기만 한다 (?group=). 회고 · 공지는 늘 내 반이다 — 남의 반에 쓰는 곳이라서
  const groupScoped = pathname === base || pathname === `${base}/attendance`;
  const myGroupId = groupInfo?.studyGroup.id;
  const requestedGroupId = Number(searchParams.get('group'));
  const otherGroupId =
    groupScoped && requestedGroupId !== myGroupId && groupInfo?.groups.some((g) => g.id === requestedGroupId)
      ? requestedGroupId
      : undefined;
  const viewingOther = otherGroupId !== undefined;
  const otherGroupQuery = useStudyMeetings(Number(id), otherGroupId ?? Number.NaN);
  const viewInfo = viewingOther ? otherGroupQuery.data : groupInfo;
  // 명부에 없는 캡틴(신청하지 않음)은 participantId 가 null 이다. 신청한 캡틴은 명부의 captain 표시로 안다
  const captainInRoster = Boolean(myStudies?.items.find((item) => item.studyId === Number(id))?.captain);
  const captain = groupInfo?.me.participantId === null || captainInRoster;
  // 클럽은 네비게이터가 없어 정보 카드에 캡틴 이름을 보인다 — 출석 판과 같은 명부의 담당 캡틴 줄에서 읽는다
  const clubRoster = useClubRoster(Number(id), club ? groupInfo?.studyGroup.id : undefined, captain);

  function goTo(to: string) {
    if (anyDirty) setLeaveTo(to);
    else router.push(to);
  }

  if (!ready || isPending || groupPending || (viewingOther && otherGroupQuery.isPending)) {
    return <div className='px-6 py-16 text-center type-body-sm text-fg-secondary'>불러오는 중…</div>;
  }

  // 알림에서 온 길이면 「알림 대상 조회 불가」 — 읽음은 부르지 않는다 (PRD §2-7)
  if (notificationId !== null && (isError || !study || groupError || !groupInfo || !viewInfo)) {
    return <NotificationUnavailable kind='study' locale={locale} />;
  }

  // 다시 받기만 실패하고 받아 둔 data 가 있으면 그대로 그린다 — 화면을 갈아엎으면 고치던 칸이 사라진다
  const failed = [studyQuery, groupQuery, ...(viewingOther ? [otherGroupQuery] : [])].filter(
    (q) => q.isError && q.data === undefined,
  );
  if (failed.length > 0 && !failed.some((q) => isDenied(q.error))) {
    return (
      <div role='alert' className='mx-auto max-w-3xl px-6 py-16 text-center'>
        <p className='font-semibold text-fg'>일정을 불러오지 못했습니다.</p>
        <div className='mt-4 flex items-center justify-center gap-3'>
          <Button
            variant='secondary'
            size='sm'
            loading={failed.some((q) => q.isFetching)}
            onClick={() => failed.forEach((q) => void q.refetch())}
          >
            다시 시도
          </Button>
          <StudyFeedbackButton key={pathname} locale={locale} />
        </div>
      </div>
    );
  }

  if (!study || !groupInfo || !viewInfo) {
    return (
      <div className='mx-auto max-w-3xl px-6 py-16 text-center'>
        <p className='font-semibold text-fg'>이 스터디의 일정을 볼 수 없습니다.</p>
        <p className='mt-1.5 type-body-sm text-fg-muted'>참여 중인 스터디만 여기서 일정을 봅니다.</p>
        <div className='mt-4 flex items-center justify-center gap-3'>
          <Link
            href={`/${locale}/my/joined`}
            className='inline-block type-label-lg text-brand underline-offset-4 hover:underline'
          >
            내 스터디로
          </Link>
          <StudyFeedbackButton key={pathname} locale={locale} />
        </div>
      </div>
    );
  }

  // 캐시가 있으면 참여 권한을 다시 확인하는 동안에도 이전 분반 정보가 남아 있다.
  const checkingAccess =
    checking ||
    studyQuery.isFetching ||
    studyQuery.isPaused ||
    groupQuery.isFetching ||
    groupQuery.isPaused ||
    (viewingOther && (otherGroupQuery.isFetching || otherGroupQuery.isPaused));
  const groupId = viewInfo.studyGroup.id;
  const group: NavigatorGroup = {
    id: String(viewInfo.studyGroup.id),
    name: viewInfo.studyGroup.name,
    timeZone: viewInfo.studyGroup.timezone,
    startAt: viewInfo.studyGroup.startTime ?? '',
  };
  const canEdit = viewInfo.me.canEdit;
  const captainName = club
    ? (clubRoster.data?.participants.find((p) => p.captain)?.displayName ??
      (captain ? (getUser()?.nickname ?? null) : null))
    : undefined;
  const role: ScheduleRole = captain ? 'captain' : canEdit ? 'navigator' : 'crew';

  const groupQs = viewingOther ? `?group=${groupId}` : '';
  // 공지는 보내는 사람(캡틴·네비게이터)만 쓴다. 반 멤버가 읽는 공지 목록은 없다 (POL-0010)
  const noticeTab = groupInfo.me.canEdit ? [{ href: `${base}/notice`, label: '공지', to: `${base}/notice` }] : [];
  // 클럽은 「출석 · 공지」 — 첫 탭(주소 그대로)이 날짜 출석 판이다. 일정 · 회고가 없다 (ST-044)
  const tabs = club
    ? [{ href: base, label: '출석', to: base }, ...noticeTab]
    : [
        { href: base, label: '일정', to: `${base}${groupQs}` },
        { href: `${base}/attendance`, label: '출석', to: `${base}/attendance${groupQs}` },
        { href: `${base}/retro`, label: '회고', to: `${base}/retro` },
        ...noticeTab,
      ];
  // 쓸 수 있는데 안 쓴 회고가 있으면 회고 탭 옆 점. 명부에 없는 캡틴은 retroMine 이 null 이라 늘 0 (명부에 있는 캡틴은 크루와 같다)
  const pendingRetros = pendingRetroCount(retroStatus);

  return (
    <Ctx.Provider
      value={{
        study,
        group,
        groupId,
        locale,
        notificationId,
        checkingAccess,
        role,
        captain,
        canEdit,
        ownGroup: !viewingOther,
        setDirty,
      }}
    >
      <div className='mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-6'>
        <Link
          href={`/${locale}/my/joined`}
          className='inline-flex items-center gap-1.5 type-label-lg text-fg-secondary hover:text-fg'
        >
          <ArrowLeft size={15} /> 내 스터디
        </Link>
        <header className='mt-3 flex items-center justify-between gap-3'>
          <h1 className='min-w-0 break-words type-headline-lg'>{t(study.title, locale)}</h1>
          <StudyFeedbackButton key={pathname} locale={locale} />
        </header>
        {!profileCompleted && <ProfileBackfillBanner locale={locale} next={`${pathname}${groupQs}`} />}
        {groupScoped && !club && groupInfo.groups.length > 1 && (
          // 백오피스 반 칩(GroupPicker)과 같은 모양 — 내 반이 기본값
          <nav aria-label='반' className='mt-5 flex flex-wrap justify-end gap-1.5 sm:justify-start'>
            {groupInfo.groups.map((g) => (
              <FilterChip
                key={g.id}
                selected={g.id === groupId}
                selectMode='single'
                onClick={() => g.id !== groupId && goTo(g.id === myGroupId ? pathname : `${pathname}?group=${g.id}`)}
              >
                {g.id === myGroupId ? `${g.name} (내 반)` : g.name}
              </FilterChip>
            ))}
          </nav>
        )}
        <div className='mt-5'>
          <StudyInfoCard
            key={groupId}
            study={study}
            group={group}
            groupId={groupId}
            canEdit={canEdit}
            onDirty={setRulesDirty}
            discordChannelUrl={groupInfo.study.discordChannelUrl}
            driveUrlOverride={groupInfo.study.driveUrl}
            navigatorName={viewInfo.studyGroup.navigatorName}
            initialRules={viewInfo.studyGroup.rules}
            captainName={captainName}
            leadingAction={
              captain ? (
                <Button
                  size='sm'
                  variant='secondary'
                  trailingIcon={<ExternalLink size={14} />}
                  onClick={() => window.open(`${BACKOFFICE_BASE}/studies/${study.id}?tab=attendance`, '_blank')}
                >
                  백오피스 출석부
                </Button>
              ) : null
            }
          />
        </div>
        <nav className='mt-6 flex gap-1 border-b border-border'>
          {tabs.map((tb) => {
            // 회고 작성 페이지(…/retro/write)에서도 회고 탭이 선택된 채로 보인다
            const on = pathname === tb.href || (tb.label === '회고' && pathname.startsWith(`${tb.href}/`));
            return (
              <Link
                key={tb.href}
                href={tb.to}
                aria-current={on ? 'page' : undefined}
                className={cx(
                  '-mb-px border-b-2 px-4 py-2.5 type-label-lg transition-colors',
                  on ? 'border-brand text-fg' : 'border-transparent text-fg-muted hover:text-fg-secondary',
                )}
              >
                {tb.label}
                {tb.label === '회고' && pendingRetros > 0 && (
                  <>
                    <span aria-hidden className='ml-1.5 inline-block size-1.5 -translate-y-2 rounded-full bg-brand' />
                    <span className='sr-only'>, 쓸 수 있는 회고 {pendingRetros}개</span>
                  </>
                )}
              </Link>
            );
          })}
        </nav>
        <div className='mt-5'>{children}</div>
      </div>
      <Modal
        open={leaveTo !== null}
        onClose={() => setLeaveTo(null)}
        title='저장하지 않은 변경이 있습니다'
        footer={
          <>
            <Button
              variant='secondary'
              onClick={() => {
                const to = leaveTo!;
                setLeaveTo(null);
                setDirty(false);
                setRulesDirty(false);
                router.push(to);
              }}
            >
              저장하지 않고 나가기
            </Button>
            <Button onClick={() => setLeaveTo(null)}>이 화면에 머물기</Button>
          </>
        }
      >
        <p className='type-body-sm text-fg-secondary'>
          저장을 누르지 않으면 고친 내용이 사라집니다. 나가기 전에 저장해 주세요.
        </p>
      </Modal>
    </Ctx.Provider>
  );
}
