'use client';

import Link from 'next/link';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { StudyBoard } from '@core/components/StudyBoard';
import { StudyFeedbackButton } from '@core/components/StudyFeedbackButton';
import { getUser } from '@core/lib/auth';
import { t } from '@core/lib/i18n';
import { scheduleAccessOf, type NavigatorGroup, type ScheduleRole } from '@core/lib/meetings';
import { retroStatuses } from '@core/lib/retros';
import { otherGroupView, otherGroupsOf, type OtherGroupView } from '@core/lib/study-groups';
import { type Study } from '@studyclub/types';
import { Button, FilterChip, Modal, cx } from '@studyclub/ui';
import { ArrowLeft } from 'lucide-react';

import { kindRules } from '@/proto/lib/study-kind';
import { useMswStudies } from '@/proto/lib/use-msw-studies';

/**
 * ìŠ¤í„°ë”” ì¼ì • â€” êµ¬ê¸€ ì‹œíŠ¸ ì¶œì„ë¶€ë¥¼ ì˜®ê¸´ ê³³. ê·¸ ìŠ¤í„°ë”” ì°¸ê°€ìž ëˆ„êµ¬ë‚˜ ë“¤ì–´ì˜¨ë‹¤.
 *
 * ì¼ì •(ê·œì¹™ Â· íšŒì°¨ Â· ë°œí‘œìž)ê³¼ ì¶œì„ë¶€ ë‘ íƒ­. ì°½ ìœ„ì— ì°½ì„ ë„ìš°ëŠ” ëŒ€ì‹  íŽ˜ì´ì§€ë¡œ ëºë‹¤ â€”
 * íšŒì°¨ ëª©ë¡ê³¼ ì¶œì„ ê²©ìžëŠ” ë„“ì€ í™”ë©´ì´ í•„ìš”í•˜ë‹¤.
 *
 * ìº¡í‹´Â·ë„¤ë¹„ê²Œì´í„°ëŠ” ê³ ì¹˜ê³ , í¬ë£¨ëŠ” ë³¸ë‹¤(ë¹ˆ ë°œí‘œìž ì¹¸ ì‹ ì²­ë§Œ í•œë‹¤).
 * ì¼ì • Â· ì¶œì„ì€ ë°˜ ì¹©ìœ¼ë¡œ **ê°™ì€ ìŠ¤í„°ë””ì˜ ë‹¤ë¥¸ ë°˜**ë„ ë³¸ë‹¤ â€” ìº¡í‹´ì²˜ëŸ¼ ëª¨ë“  ë°˜ì„ ë³´ë˜, ë‹¤ë¥¸ ë°˜ì€ ë³´ê¸°ë§Œ í•œë‹¤(2026-11-29).
 * íšŒê³  Â· ê³µì§€ëŠ” ëŠ˜ ë‚´ ë°˜ì´ë‹¤.
 */

type ManageCtx = {
  study: Study;
  group: NavigatorGroup;
  locale: string;
  role: ScheduleRole;
  captain: boolean;
  /** ìº¡í‹´Â·ë„¤ë¹„ê²Œì´í„°ë§Œ true. í¬ë£¨ëŠ” ì¡°íšŒ(+ ë°œí‘œ ì‹ ì²­)ë§Œ. */
  canEdit: boolean;
  setDirty: (dirty: boolean) => void;
  /** ë°˜ ì¹©ìœ¼ë¡œ ê³ ë¥¸ ë‹¤ë¥¸ ë°˜. ë‚´ ë°˜ì„ ë³´ê³  ìžˆìœ¼ë©´ undefined. */
  otherGroup?: OtherGroupView;
};

const Ctx = createContext<ManageCtx | null>(null);

export function useManage(): ManageCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useManage ëŠ” StudyManageShell ì•ˆì—ì„œë§Œ ì“´ë‹¤');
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
  /** íƒ­ ìœ„ ê·œì¹™ ì¹´ë“œì˜ ì €ìž¥í•˜ì§€ ì•Šì€ ê¸€ â€” íƒ­ì˜ ê³ ì¹¨ê³¼ ë”°ë¡œ ì„¼ë‹¤. */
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

  // ì¶œì„ë¶€ì— ì €ìž¥í•˜ì§€ ì•Šì€ ì¹¸ì´ ìžˆìœ¼ë©´, íƒ­Â·ë’¤ë¡œê°€ê¸° ë§í¬ë¥¼ ëˆ„ë¥¼ ë•Œ í•œ ë²ˆ ë¬»ëŠ”ë‹¤.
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
  // ì£¼ì†Œ ê°’ì€ study_id(STUDY.ID) ë‹¤. ì—­í•  íŒì •ì€ ë‚´ë¶€ í‚¤(`id`)ë¡œ í•œë‹¤.
  const study = studies.find((s) => String(s.study_id) === id);
  // TODO(api): ì°¸ê°€ìžê°€ ì•„ë‹Œ ì‚¬ëžŒì€ ì„œë²„ê°€ 403 ì„ ì¤€ë‹¤. í”„ë¡œí† ëŠ” ì°¾ì€ ìŠ¤í„°ë””ë©´ í¬ë£¨ë¡œ ë“¤ì¸ë‹¤.
  const access = study ? scheduleAccessOf(study) : undefined;
  // ë‚´ê°€ ì§€ê¸ˆ ì“¸ ìˆ˜ ìžˆëŠ”ë° ì•ˆ ì“´ íšŒê³  ìˆ˜ â€” íšŒê³  íƒ­ ì˜† ì . ëª…ë¶€ì— ì—†ëŠ” ìº¡í‹´ì€ ì“°ì§€ ì•ŠëŠ”ë‹¤(iWrite ê°€ false). í™”ë©´ì„ ì˜®ê¸¸ ë•Œë§ˆë‹¤ ë‹¤ì‹œ ì„¼ë‹¤(ì“°ê³  ëŒì•„ì˜¤ë©´ ì‚¬ë¼ì§„ë‹¤)
  const [pendingRetros, setPendingRetros] = useState(0);
  const myRole = access?.role;
  useEffect(() => {
    if (!study || !myRole) return setPendingRetros(0);
    setPendingRetros(retroStatuses(study).filter((s) => s.iWrite && s.open && !s.mine).length);
  }, [study, myRole, pathname]);

  if (!ready) return <div className='px-6 py-16 text-center type-body-sm text-fg-secondary'>ë¶ˆëŸ¬ì˜¤ëŠ” ì¤‘â€¦</div>;

  if (!study || !access) {
    return (
      <div className='mx-auto max-w-3xl px-6 py-16 text-center'>
        <p className='font-semibold text-fg'>ì´ ìŠ¤í„°ë””ì˜ ì¼ì •ì„ ë³¼ ìˆ˜ ì—†ìŠµë‹ˆë‹¤.</p>
        <p className='mt-1.5 type-body-sm text-fg-muted'>ì°¸ì—¬ ì¤‘ì¸ ìŠ¤í„°ë””ë§Œ ì—¬ê¸°ì„œ ì¼ì •ì„ ë´…ë‹ˆë‹¤.</p>
        <div className='mt-4 flex items-center justify-center gap-3'>
          <Link
            href={`/proto/core/${locale}/my/joined`}
            className='inline-block type-label-lg text-brand underline-offset-4 hover:underline'
          >
            ë‚´ ìŠ¤í„°ë””ë£¸ìœ¼ë¡œ
          </Link>
          <StudyFeedbackButton key={pathname} locale={locale} />
        </div>
      </div>
    );
  }

  // ì¼ì • Â· ì¶œì„ë§Œ ë°˜ì„ ê³ ë¥¸ë‹¤. í´ëŸ½ì€ ë°˜ì´ ì—†ë‹¤
  const groupScoped = kindRules(study).meetings && (pathname === base || pathname === `${base}/attendance`);
  const others = groupScoped ? otherGroupsOf(study) : [];
  const picked = searchParams.get('group');
  const otherGroup = picked && others.some((g) => g.id === picked) ? otherGroupView(study, picked) : undefined;

  const captain = access.role === 'captain';
  // ë‹¤ë¥¸ ë°˜ì€ ë³´ê¸°ë§Œ â€” ìº¡í‹´ë„ ì‚¬ìš©ìž ì‚¬ì´íŠ¸ì—ì„œëŠ” ë‹¤ë¥¸ ë°˜ì„ ê³ ì¹˜ì§€ ì•ŠëŠ”ë‹¤(ë°±ì˜¤í”¼ìŠ¤ ëª«)
  const role: ScheduleRole = otherGroup && !captain ? 'crew' : access.role;
  const group = otherGroup?.group ?? access.group;
  const canEdit = otherGroup ? false : access.canEdit;
  const groupQs = otherGroup ? `?group=${otherGroup.cls.id}` : '';
  function pickGroup(id: string | null) {
    const to = id ? `${pathname}?group=${id}` : pathname;
    if (anyDirty) setLeaveTo(to);
    else router.push(to);
  }
  // ê»ë°ê¸°ëŠ” ìŠ¤í„°ë”” Â· í´ëŸ½ì´ ê°™ê³  íƒ­ë§Œ ì¢…ë¥˜ ê·œì¹™ í‘œì—ì„œ ê³ ë¥¸ë‹¤ â€” ìŠ¤í„°ë””: ì¼ì • Â· ì¶œì„ Â· íšŒê³  Â· ê³µì§€ / í´ëŸ½: ì˜¤ëŠ˜ Â· ì¶œì„ Â· ê³µì§€
  const crewTabs = kindRules(study).crewTabs;
  const REST: Record<(typeof crewTabs.rest)[number], { href: string; to: string; label: string; match?: string } | null> = {
    attendance: { href: `${base}/attendance`, to: `${base}/attendance${groupQs}`, label: 'ì¶œì„' },
    retro: { href: `${base}/retro`, to: `${base}/retro`, label: 'íšŒê³ ', match: `${base}/retro` },
    // ê³µì§€ëŠ” ë³´ë‚´ëŠ” ì‚¬ëžŒ(ìº¡í‹´Â·ë„¤ë¹„ê²Œì´í„°)ë§Œ ì“´ë‹¤. ë°˜ ë©¤ë²„ê°€ ì½ëŠ” ê³µì§€ ëª©ë¡ì€ ì—†ë‹¤ (POL-0010)
    notice: access.canEdit ? { href: `${base}/notice`, to: `${base}/notice`, label: 'ê³µì§€' } : null,
  };
  const tabs = [
    { href: base, to: `${base}${groupQs}`, label: crewTabs.first },
    ...crewTabs.rest.map((k) => REST[k]).filter((x): x is NonNullable<typeof x> => x !== null),
  ];

  return (
    <Ctx.Provider value={{ study, group, locale, role, captain, canEdit, setDirty, otherGroup }}>
      {/* ì¼ì • í‘œ(ì¼ìžÂ·ì‹œê°Â·ì œëª©Â·ë°œí‘œìž ë‘ ì¹¸)ê°€ ê°€ë¡œ ìŠ¤í¬ë¡¤ ì—†ì´ ë“¤ì–´ê°€ëŠ” í­ */}
      <div className='mx-auto max-w-6xl px-6 pb-16 pt-8'>
        <Link
          href={`/proto/core/${locale}/my/joined`}
          className='inline-flex items-center gap-1.5 type-label-lg text-fg-secondary hover:text-fg'
        >
          <ArrowLeft size={15} /> ë‚´ ìŠ¤í„°ë””ë£¸
        </Link>

        <header data-anno='manage:1' className='mt-3 flex items-center justify-between gap-3'>
          <h1 className='min-w-0 break-words type-headline-lg'>{t(study.title, locale)}</h1>
          <StudyFeedbackButton key={pathname} locale={locale} />
        </header>

        {others.length > 0 && (
          // ë°±ì˜¤í”¼ìŠ¤ ë°˜ ì¹©ê³¼ ê°™ì€ ëª¨ì–‘ â€” ë‚´ ë°˜ì´ ì²« ì¹©ì´ìž ê¸°ë³¸ê°’
          <nav data-anno='manage:4' aria-label='ë°˜' className='mt-5 flex flex-wrap gap-1.5'>
            <FilterChip selected={!otherGroup} selectMode='single' onClick={() => otherGroup && pickGroup(null)}>
              {access.group.name} (ë‚´ ë°˜)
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

        <nav data-anno='manage:2' className='mt-6 flex gap-1 border-b border-border'>
          {/* ì¼ì • í‘œì—ì„œ íšŒê³  ì—´ì„ ëºë‹¤ â€” ë‚´ê°€ ì“¸ ìˆ˜ ìžˆëŠ” íšŒê³ ê°€ ë‚¨ì•˜ìœ¼ë©´ íšŒê³  íƒ­ ì˜† ì ìœ¼ë¡œ ì•Œë¦°ë‹¤ */}
          {tabs.map((tb) => {
            // íšŒê³  ìž‘ì„± íŽ˜ì´ì§€(â€¦/retro/write)ë„ íšŒê³  íƒ­ì— ë¨¸ë¬¸ë‹¤
            const on = pathname === tb.href || ('match' in tb && tb.match && pathname.startsWith(`${tb.match}/`));
            return (
              <Link
                key={tb.href}
                href={tb.to}
                data-anno={tb.label === 'íšŒê³ ' ? 'retro:2' : undefined}
                aria-current={on ? 'page' : undefined}
                className={cx(
                  '-mb-px border-b-2 px-4 py-2.5 type-label-lg transition-colors',
                  on ? 'border-brand text-fg' : 'border-transparent text-fg-muted hover:text-fg-secondary',
                )}
              >
                {tb.label}
                {tb.label === 'íšŒê³ ' && pendingRetros > 0 && (
                  <>
                    <span
                      data-anno='retro:1'
                      aria-hidden
                      className='ml-1.5 inline-block size-1.5 -translate-y-2 rounded-full bg-brand'
                    />
                    <span className='sr-only'>â€” ì“¸ ìˆ˜ ìžˆëŠ” íšŒê³  {pendingRetros}ê°œ</span>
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
        title='ì €ìž¥í•˜ì§€ ì•Šì€ ë³€ê²½ì´ ìžˆìŠµë‹ˆë‹¤'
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
              ì €ìž¥í•˜ì§€ ì•Šê³  ë‚˜ê°€ê¸°
            </Button>
            <Button onClick={() => setLeaveTo(null)}>ì´ í™”ë©´ì— ë¨¸ë¬¼ê¸°</Button>
          </>
        }
      >
        <p className='type-body-sm text-fg-secondary'>
          ì €ìž¥ì„ ëˆ„ë¥´ì§€ ì•Šìœ¼ë©´ ê³ ì¹œ ë‚´ìš©ì´ ì‚¬ë¼ì§‘ë‹ˆë‹¤. ë‚˜ê°€ê¸° ì „ì— ì €ìž¥í•´ ì£¼ì„¸ìš”.
        </p>
      </Modal>
    </Ctx.Provider>
  );
}
