'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

import { ACCOUNT_ROLES, ROLE_LABEL, type AccountRole } from '@console/lib/roles';
import { Badge, type BadgeTone } from '@studyclub/ui';
import { ChevronDown, Loader2 } from 'lucide-react';

/** 계정 권한 색. 캡틴과 크루를 색만으로 가르지 않으므로 이름도 함께 적는다. */
export const ROLE_TONE: Record<AccountRole, BadgeTone> = { captain: 'captain', crew: 'member' };

const TOOLTIP_WIDTH = 264;

function BlockedRoleBadge({
  badge,
  reason,
  annoTrigger,
}: {
  badge: ReactNode;
  reason: string;
  annoTrigger?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  function show() {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const x = Math.min(Math.max(r.left + r.width / 2, TOOLTIP_WIDTH / 2 + 8), window.innerWidth - TOOLTIP_WIDTH / 2 - 8);
    setPos({ x, y: r.bottom + 6 });
  }

  return (
    <span
      ref={ref}
      tabIndex={0}
      data-anno={annoTrigger}
      onMouseEnter={show}
      onMouseLeave={() => setPos(null)}
      onFocus={show}
      onBlur={() => setPos(null)}
      onClick={show}
      className='inline-flex cursor-not-allowed rounded-pill outline-none focus-visible:shadow-[var(--ring)]'
    >
      <span className='inline-flex opacity-70'>{badge}</span>
      {pos && (
        <span
          role='tooltip'
          style={{ position: 'fixed', left: pos.x, top: pos.y, width: TOOLTIP_WIDTH, transform: 'translateX(-50%)' }}
          className='pointer-events-none z-50 whitespace-pre-line rounded-card border border-border bg-surface px-3 py-2.5 text-left type-label-sm font-normal text-fg-secondary shadow-md'
        >
          {reason.replace(/\.\s+/g, '.\n')}
        </span>
      )}
    </span>
  );
}

/**
 * 계정 권한 배지 — 누르면 그 자리에서 캡틴·크루를 고른다.
 * 유저 목록과 유저 상세 헤더에서 같은 규칙·잠금 툴팁·대기 표시를 공유한다.
 */
export function RoleBadgeSelect({
  role,
  blocked,
  saving,
  onChange,
  annoTrigger,
  annoMenu,
}: {
  role: AccountRole;
  blocked: string | null;
  saving: boolean;
  onChange: (next: AccountRole) => void;
  annoTrigger?: string;
  annoMenu?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function close() {
      setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const badge = (
    <Badge tone={ROLE_TONE[role]} dot className='whitespace-nowrap px-2.5 py-1 font-semibold'>
      {ROLE_LABEL[role]}
    </Badge>
  );

  if (blocked) {
    return <BlockedRoleBadge badge={badge} reason={blocked} annoTrigger={annoTrigger} />;
  }

  if (saving) {
    return (
      <span data-anno={annoTrigger} className='inline-flex items-center gap-1.5'>
        {badge}
        <Loader2 size={13} className='animate-spin text-fg-muted' aria-label='저장 중' />
      </span>
    );
  }

  return (
    <>
      <button
        // ui-native: 역할 고르기 열기 — 역할 뱃지 모양의 고유 listbox 팝오버 단추
        ref={buttonRef}
        type='button'
        data-anno={annoTrigger}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={() => {
          const r = buttonRef.current?.getBoundingClientRect();
          if (r) setPos({ top: r.bottom + 6, left: r.left });
          setOpen((v) => !v);
        }}
        aria-haspopup='listbox'
        aria-expanded={open}
        className='inline-flex items-center gap-1 rounded-pill transition-opacity hover:opacity-80'
      >
        {badge}
        <ChevronDown size={13} className='text-fg-muted' />
      </button>

      {open && pos && (
        <div
          role='listbox'
          data-anno={annoMenu}
          onMouseDown={(e) => e.stopPropagation()}
          style={{ top: pos.top, left: pos.left }}
          className='fixed z-50 rounded-card border border-border bg-surface p-1 shadow-lg'
        >
          {ACCOUNT_ROLES.map((r) => (
            <button
              // ui-native: 역할 목록의 한 줄 — listbox 팝오버의 option
              key={r.key}
              type='button'
              role='option'
              aria-selected={r.key === role}
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(r.key);
                setOpen(false);
              }}
              className='flex w-full rounded-control p-1 hover:bg-surface-2'
            >
              <Badge tone={ROLE_TONE[r.key]} dot className='whitespace-nowrap px-2.5 py-1 font-semibold'>
                {r.label}
              </Badge>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
