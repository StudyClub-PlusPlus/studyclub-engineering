'use client';

import { useEffect, useId, useRef, useState, type ComponentType, type ReactNode } from 'react';

import { Menu, X } from 'lucide-react';

import { IconButton } from './Button';
import { cx } from './cx';

export interface MobileMenuItem {
  href: string;
  label: ReactNode;
  /** 지금 보고 있는 메뉴 — aria-current="page" 와 굵은 글씨로 알린다 */
  active?: boolean;
  /** 바깥 사이트 — 새 탭으로 연다 */
  external?: boolean;
}

export interface MobileMenuProps {
  items: MobileMenuItem[];
  /** 열기 단추의 이름 (예: 「메뉴」) */
  label?: string;
  /** 닫기 단추의 이름 (예: 「메뉴 닫기」) */
  closeLabel?: string;
  /** 앱 안 링크 컴포넌트(next/link 등). 없으면 `<a>` */
  linkAs?: ComponentType<{ href: string; className?: string; onClick?: () => void; 'aria-current'?: 'page'; children: ReactNode }>;
  /** 목록 아래에 덧붙일 것 (언어 전환 · 디스코드 합류 등) */
  footer?: ReactNode;
  className?: string;
}

/**
 * design-system.md §9-8 Mobile Menu — 사이트 상단 메뉴가 숨는 폭(md 미만)에서 같은 메뉴를 연다.
 *
 * - 단추: IconButton(tertiary) 햄버거 ↔ X. `aria-expanded` · `aria-controls`
 * - 패널: 헤더 바로 아래 전체 폭(fixed top-16), bg + border 하단 + shadow-lg. 항목은 한 줄 48px
 * - Esc · 바깥 누르기 · 항목 누르기로 닫힌다. Esc 로 닫으면 포커스가 단추로 돌아간다
 */
export function MobileMenu({ items, label = '메뉴', closeLabel = '메뉴 닫기', linkAs, footer, className }: MobileMenuProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  const Anchor = linkAs;
  const itemClass = (active?: boolean) =>
    cx(
      'flex min-h-12 items-center rounded-control px-3 type-label-lg transition-colors focus-visible:outline-none focus-visible:shadow-(--ring)',
      active ? 'bg-surface-2 font-semibold text-fg' : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
    );

  return (
    <div ref={root} className={cx('md:hidden', className)}>
      <IconButton
        ref={trigger}
        variant='tertiary'
        aria-label={open ? closeLabel : label}
        aria-expanded={open}
        aria-controls={panelId}
        icon={open ? <X size={20} /> : <Menu size={20} />}
        onClick={() => setOpen(!open)}
      />
      {open && (
        <nav id={panelId} aria-label={label} className='fixed inset-x-0 top-16 z-40 border-b border-border bg-bg p-3 shadow-lg'>
          <ul className='flex flex-col gap-0.5'>
            {items.map((item) => (
              <li key={item.href}>
                {item.external || !Anchor ? (
                  <a
                    href={item.href}
                    className={itemClass(item.active)}
                    aria-current={item.active ? 'page' : undefined}
                    onClick={() => setOpen(false)}
                    {...(item.external ? { target: '_blank', rel: 'noreferrer' } : {})}
                  >
                    {item.label}
                  </a>
                ) : (
                  <Anchor
                    href={item.href}
                    className={itemClass(item.active)}
                    aria-current={item.active ? 'page' : undefined}
                    onClick={() => setOpen(false)}
                  >
                    {item.label}
                  </Anchor>
                )}
              </li>
            ))}
          </ul>
          {footer && <div className='mt-2 border-t border-border pt-3'>{footer}</div>}
        </nav>
      )}
    </div>
  );
}
