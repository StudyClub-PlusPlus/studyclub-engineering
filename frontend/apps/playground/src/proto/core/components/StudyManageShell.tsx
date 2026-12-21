'use client';

import Link from 'next/link';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { NotificationReadReceipt } from '@core/components/NotificationsProvider';
import { ProfileBackfillBanner } from '@core/components/ProfileConsent';
import { StudyBoard } from '@core/components/StudyBoard';
import { StudyFeedbackButton } from '@core/components/StudyFeedbackButton';
import { getUser, needsProfileBackfill } from '@core/lib/auth';
import { t } from '@core/lib/i18n';
import { endKindOf } from '@core/lib/joined';
import { getApplication } from '@core/lib/me';
import { scheduleAccessOf, type NavigatorGroup, type ScheduleRole } from '@core/lib/meetings';
import { retroStatuses } from '@core/lib/retros';
import { otherGroupView, otherGroupsOf, type OtherGroupView } from '@core/lib/study-groups';
import { type Study } from '@studyclub/types';
import { Button, FilterChip, Modal, cx } from '@studyclub/ui';
import { ArrowLeft } from 'lucide-react';

import { kindRules } from '@/proto/lib/study-kind';
import { useMswStudies } from '@/proto/lib/use-msw-studies';

/**
 * 스터디 일정 — 구글 시트 출석부를 옮긴 곳. 그 스터디 참가자 누구나 들어온다.
 *
 * 일정(규칙 · 회차 · 발표자)과 출석부 두 탭. 창 위에 창을 띄우는 대신 페이지로 뺐다 —
 * 회차 목록과 출석 격자는 넓은 화면이 필요하다.
 *
 * 캡틴·네비게이터는 고치고, 크루는 본다(빈 발표자 칸 신청만 한다).
 * 일정 · 출석은 반 칩으로 **같은 스터디의 다른 반**도 본다 — 캡틴처럼 모든 반을 보되, 다른 반은 보기만 한다(2026-11-29).
 * 회고 · 공지는 늘 내 반이다.
 */

type ManageCtx = {
  study: Study;
  group: NavigatorGroup;
  locale: string;
  role: ScheduleRole;
  captain: boolean;
  /** 캡틴·네비게이터만 true. 크루는 조회(+ 발표 신청)만. */
  canEdit: boolean;
  scheduleOnly: boolean;
  setDirty: (dirty: boolean) => void;
  /** 반 칩으로 고른 다른 반. 내 반을 보고 있으면 undefined. */
  otherGroup?: OtherGroupView;
};

const Ctx = createContext<ManageCtx | null>(null);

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
  const locale = params?.locale === 'en' ? 'en' : 'ko';
  const id = typeof params?.id === 'string' ? params.id : '';
  const base = `/proto/core/${locale}/my/joined/${id}/schedule`;

  const [ready, setReady] = useState(false);
  const [dirty, setDirty] = useState(false);
  /** 탭 위 규칙 카드의 저장하지 않은 글 — 탭의 고침과 따로 센다. */
  const [rulesDirty, setRulesDirty] = useState(false);
  const anyDirty = dirty || rulesDirty;
  const [leaveTo, setLeaveTo] = useState<string | null>(null);

  useEffect(() => {
    const user = getUser();
    if (!user) {
      router.replace(`/proto/core/${locale}/login?next=${encodeURIComponent(pathname)}`);
      return;
    }
    setReady(true);
  }, [locale, pathname, router]);

  // 출석부에 저장하지 않은 칸이 있으면, 탭·뒤로가기 링크를 누를 때 한 번 묻는다.
  useEffect(() => {
    if (!anyDirty) return;
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      const el = (e.target as Element | null)?.closest?.('a[href]');
      if (!(el instanceof HTMLAnchorElement) || el.target === '_blank') return;
      const url = new URL(el.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      setLeaveTo(`${url.pathname}${url.search}`);
    }
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [anyDirty]);

  const studies = useMswStudies();
  // 주소 값은 study_id(STUDY.ID) 다. 역할 판정은 내부 키(`id`)로 한다.
  const study = studies.find((s) => String(s.study_id) === id);
  // TODO(api): 참가자가 아닌 사람은 서버가 403 을 준다. 프로토는 찾은 스터디면 크루로 들인다.
  const access = study ? scheduleAccessOf(study) : undefined;
  // 내가 지금 쓸 수 있는데 안 쓴 회고 수 — 회고 탭 옆 점. 명부에 없는 캡틴은 쓰지 않는다(iWrite 가 false). 화면을 옮길 때마다 다시 센다(쓰고 돌아오면 사라진다)
  const [pendingRetros, setPendingRetros] = useState(0);
  const scheduleOnly = needsProfileBackfill(getUser());
  // 클럽의 첫 탭은 일정이 아니라 출석판이다.
  const needsClubProfile = scheduleOnly && study && !kindRules(study).meetings;
  useEffect(() => {
    if (!needsClubProfile) return;
    const next = pathname + window.location.search + window.location.hash;
    router.replace(`/proto/core/${locale}/onboarding?scenario=backfill&next=${encodeURIComponent(next)}`);
  }, [locale, needsClubProfile, pathname, router]);
  const myRole = scheduleOnly ? undefined : access?.role;
  useEffect(() => {
    if (!study || !myRole) return setPendingRetros(0);
    setPendingRetros(retroStatuses(study).filter((s) => s.iWrite && s.open && !s.mine).length);
  }, [study, myRole, pathname]);

  if (!ready || needsClubProfile) return <div className='px-6 py-16 text-center type-body-sm text-fg-secondary'>불러오는 중…</div>;

  if (!study || !access || (scheduleOnly && ((!getApplication(study.id) && access.role !== 'captain') || endKindOf(study) === 'withdrawn'))) {
    // TODO(api): 403 · 404 만 이 안내다. 네트워크 · 서버 오류는 「일정을 불러오지 못했습니다.」 + 「다시 시도」
    return (
      <div className='mx-auto max-w-3xl px-6 py-16 text-center'>
        <p className='font-semibold text-fg'>이 스터디의 일정을 볼 수 없습니다.</p>
        <p className='mt-1.5 type-body-sm text-fg-muted'>참여 중인 스터디만 여기서 일정을 봅니다.</p>
        <div className='mt-4 flex items-center justify-center gap-3'>
          <Link
            href={`/proto/core/${locale}/my/joined`}
            className='inline-block type-label-lg text-brand underline-offset-4 hover:underline'
          >
            내 스터디룸으로
          </Link>
          <StudyFeedbackButton key={pathname} locale={locale} />
        </div>
      </div>
    );
  }

  // 일정 · 출석만 반을 고른다. 클럽은 반이 없다
  const groupScoped = kindRules(study).meetings && (pathname === base || pathname === `${base}/attendance`);
  const others = groupScoped ? otherGroupsOf(study) : [];
  const picked = searchParams.get('group');
  const otherGroup = picked && others.some((g) => g.id === picked) ? otherGroupView(study, picked) : undefined;

  const captain = access.role === 'captain';
  // 다른 반은 보기만 — 캡틴도 사용자 사이트에서는 다른 반을 고치지 않는다(백오피스 몫)
  const role: ScheduleRole = otherGroup && !captain ? 'crew' : access.role;
  const group = otherGroup?.group ?? access.group;
  const canEdit = !scheduleOnly && !otherGroup && access.canEdit;
  const groupQs = otherGroup ? `?group=${otherGroup.cls.id}` : '';
  function pickGroup(id: string | null) {
    const to = id ? `${pathname}?group=${id}` : pathname;
    if (anyDirty) setLeaveTo(to);
    else router.push(to);
  }
  // 껍데기는 스터디 · 클럽이 같고 탭만 종류 규칙 표에서 고른다 — 스터디: 일정 · 출석 · 회고 · 공지 / 클럽: 오늘 · 출석 · 공지
  const crewTabs = kindRules(study).crewTabs;
  const REST: Record<(typeof crewTabs.rest)[number], { href: string; to: string; label: string; match?: string } | null> = {
    attendance: { href: `${base}/attendance`, to: `${base}/attendance${groupQs}`, label: '출석' },
    retro: { href: `${base}/retro`, to: `${base}/retro`, label: '회고', match: `${base}/retro` },
    // 공지는 보내는 사람(캡틴·네비게이터)만 쓴다. 반 멤버가 읽는 공지 목록은 없다 (POL-0010)
    notice: access.canEdit ? { href: `${base}/notice`, to: `${base}/notice`, label: '공지' } : null,
  };
  const tabs = [
    { href: base, to: `${base}${groupQs}`, label: crewTabs.first },
    ...crewTabs.rest.map((k) => REST[k]).filter((x): x is NonNullable<typeof x> => x !== null),
  ];

  return (
    <Ctx.Provider value={{ study, group, locale, role, captain, canEdit, scheduleOnly, setDirty, otherGroup }}>
      <NotificationReadReceipt target={pathname.replace(`/proto/core/${locale}`, '')} />
      {/* 일정 표(일자·시각·제목·발표자 두 칸)가 가로 스크롤 없이 들어가는 폭 */}
      <div className='mx-auto max-w-6xl px-6 pb-16 pt-8'>
        <Link
          href={`/proto/core/${locale}/my/joined`}
          className='inline-flex items-center gap-1.5 type-label-lg text-fg-secondary hover:text-fg'
        >
          <ArrowLeft size={15} /> 내 스터디
        </Link>

        <header data-anno='manage:1' className='mt-3 flex items-center justify-between gap-3'>
          <h1 className='min-w-0 break-words type-headline-lg'>{t(study.title, locale)}</h1>
          <StudyFeedbackButton key={pathname} locale={locale} />
        </header>

        {scheduleOnly && <ProfileBackfillBanner locale={locale} next={`${pathname}${groupQs}`} />}

        {others.length > 0 && (
          // 백오피스 반 칩과 같은 모양 — 내 반이 첫 칩이자 기본값
          <nav data-anno='manage:4' aria-label='반' className='mt-5 flex flex-wrap gap-1.5'>
            <FilterChip selected={!otherGroup} selectMode='single' onClick={() => otherGroup && pickGroup(null)}>
              {access.group.name} (내 반)
            </FilterChip>
            {others.map((g) => (
              <FilterChip
                key={g.id}
                selected={otherGroup?.cls.id === g.id}
                selectMode='single'
                onClick={() => otherGroup?.cls.id !== g.id && pickGroup(g.id)}
              >
                {g.title}
              </FilterChip>
            ))}
          </nav>
        )}

        {/* 회고 작성 페이지는 스터디 정보 카드를 접어 작성 칸을 첫 화면에 보인다 — 다른 탭에서는 그대로 편다 */}
        {!pathname.endsWith('/retro/write') && (
          <div className='mt-5'>
            <StudyBoard
              key={group.id}
              study={study}
              group={group}
              role={role}
              canEdit={canEdit}
              onDirtyChange={setRulesDirty}
              otherGroup={otherGroup}
            />
          </div>
        )}

        <nav data-anno='manage:2' className='mt-6 flex gap-1 border-b border-border'>
          {/* 일정 표에서 회고 열을 뺐다 — 내가 쓸 수 있는 회고가 남았으면 회고 탭 옆 점으로 알린다 */}
          {tabs.map((tb) => {
            // 회고 작성 페이지(…/retro/write)도 회고 탭에 머문다
            const on = pathname === tb.href || ('match' in tb && tb.match && pathname.startsWith(`${tb.match}/`));
            return (
              <Link
                key={tb.href}
                href={tb.to}
                data-anno={tb.label === '회고' ? 'retro:2' : undefined}
                aria-current={on ? 'page' : undefined}
                className={cx(
                  '-mb-px border-b-2 px-4 py-2.5 type-label-lg transition-colors',
                  on ? 'border-brand text-fg' : 'border-transparent text-fg-muted hover:text-fg-secondary',
                )}
              >
                {tb.label}
                {tb.label === '회고' && pendingRetros > 0 && (
                  <>
                    <span
                      data-anno='retro:1'
                      aria-hidden
                      className='ml-1.5 inline-block size-1.5 -translate-y-2 rounded-full bg-brand'
                    />
                    <span className='sr-only'>— 쓸 수 있는 회고 {pendingRetros}개</span>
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
