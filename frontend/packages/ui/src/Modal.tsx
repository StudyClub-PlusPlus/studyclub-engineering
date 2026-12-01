'use client';

import { useEffect, useRef, type ReactNode } from 'react';

import { X } from 'lucide-react';

import { cx } from './cx';

/**
 * design-system.md §9-8 Modal/Dialog.
 * radius-modal · shadow-xl · 오버레이 rgba(23,25,35,.48) · 등장 base/ease-out.
 * 모바일은 바텀시트(상단 radius 24).
 *
 * 접근성: Esc 닫기 · 배경 스크롤 잠금 · 열릴 때 첫 포커스 이동 · Tab 순환 가둠.
 */
export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  /** 하단 액션 영역 (버튼 등). */
  footer?: ReactNode;
  /** 제목 오른쪽 — 닫기(X) 같은 헤더 액션. */
  headerEnd?: ReactNode;
  size?: 'md' | 'lg';
  /** 처리 중 — 닫기(X)를 잠그고 Esc 로 닫지 않는다. 저장 · 적용을 보내 놓고 결과를 기다릴 때 */
  busy?: boolean;
  children: ReactNode;
  className?: string;
}

const SIZE = { md: 'sm:max-w-lg', lg: 'sm:max-w-2xl' } as const;

export function Modal({
  open,
  onClose,
  title,
  description,
  footer,
  headerEnd,
  size = 'md',
  busy = false,
  children,
  className,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  // onClose 는 부모가 매 렌더마다 새로 만드는 경우가 많다. 의존성에 그대로 두면
  // 입력 한 글자마다 아래 효과가 재실행돼 **포커스가 첫 요소로 튄다.** ref 로 최신 값만 참조한다.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const busyRef = useRef(busy);
  busyRef.current = busy;

  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const prevFocus = document.activeElement as HTMLElement | null;

    // 열릴 때 패널 안 첫 포커스 대상으로 이동
    const focusables = () =>
      Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );
    // 결정형 창은 **취소에 먼저 선다** (POL-0008) — `data-autofocus` 가 달린 쪽이 우선이다.
    // 아무것도 없으면 패널 안 첫 요소, 곧 닫기(X) 다.
    const preferred = panelRef.current?.querySelector<HTMLElement>('[data-autofocus]');
    (preferred ?? focusables()[0])?.focus();

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        // 창 안의 팝오버(달력 · 시각 · 시간대 목록)가 먼저 받은 Esc 는 그 팝오버만 닫는다.
        // Next 앱은 React 이벤트를 document 에 달아 stopPropagation 으로는 이 리스너를 못 막는다
        if (e.defaultPrevented) return;
        e.preventDefault();
        if (!busyRef.current) onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className='fixed inset-0 z-50 flex items-end justify-center sm:items-center'>
      {/*
        배경을 눌러도 닫히지 않는다 — 쓰던 것이 사라지는 창을 스쳐 누르다 잃는 일이 생긴다.
        닫는 길은 X 와 Esc 둘뿐이다 (POL-0008).
      */}
      <div
        className='absolute inset-0 animate-[fadeIn_var(--duration-base)_var(--ease-out)]'
        style={{ background: 'var(--overlay)' }}
        aria-hidden='true'
      />
      <div
        ref={panelRef}
        role='dialog'
        aria-modal='true'
        aria-label={title}
        className={cx(
          'relative flex max-h-[90vh] w-full flex-col overflow-hidden bg-bg shadow-xl',
          // 모바일 = 바텀시트(상단만 라운드), sm+ = 중앙 모달
          'rounded-t-modal sm:rounded-modal',
          SIZE[size],
          className,
        )}
      >
        <header className='flex items-start gap-3 border-b border-border px-6 py-4'>
          <div className='flex min-w-0 flex-1 flex-col gap-1'>
            <h2 className='type-title-md text-ink'>{title}</h2>
            {description && <p className='type-body-sm text-fg-muted'>{description}</p>}
          </div>
          {headerEnd}
          {/* 닫기는 늘 우상단 X 다. 제목이 무엇이든 같은 자리에 선다 */}
          <button
            type='button'
            onClick={onClose}
            disabled={busy}
            aria-label='닫기'
            className='-mr-1.5 -mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-control text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent'
          >
            <X size={18} />
          </button>
        </header>

        <div className='flex-1 overflow-y-auto px-6 py-4'>{children}</div>

        {footer && (
          <footer className='flex items-center justify-end gap-2 border-t border-border bg-surface-1 px-6 py-4'>
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}
