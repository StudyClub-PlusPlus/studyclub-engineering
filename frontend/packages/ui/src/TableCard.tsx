'use client';

import { useCallback, useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';

import { cx } from './cx';

/**
 * 콘솔 표의 겉 상자 — design-system.md §9-7-2.
 *
 * 카드는 overflow-clip 이라 `top` 의 작업 바(§9-7-1)가 화면 위에 붙고, 스크롤은 안쪽 상자만 한다.
 * 가로로 넘치면 가려진 쪽 가장자리에 그늘을 깔아 칸이 더 있다는 것을 보인다.
 */
export interface TableCardProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** `<thead>` · `<tbody>` — `<table className='bo-table'>` 안에 들어간다. */
  children: ReactNode;
  /** 표 맨 위(카드 안) — 보통 `<TableActionBar position='top'>`. */
  top?: ReactNode;
  /** `<table>` 에 더할 클래스 — 좁은 화면에서 칸을 줄이지 않고 가로로 밀 최소 너비 등. */
  tableClassName?: string;
  /**
   * 길어지는 명단 — 높이를 40rem(약 10줄)으로 묶고 안에서 세로로 민다. 화면이 그보다 낮으면 화면에 맞춘다.
   * 칸 제목 줄은 위에 붙고, 가로 스크롤 막대가 늘 화면 안에 보인다.
   */
  fitScreen?: boolean;
  /**
   * 첫 칸(보통 누구인지 · 무엇인지)을 왼쪽에 붙인다 — 칸이 많아 가로로 밀어도 어느 줄인지 보인다.
   * 붙은 칸 오른쪽에 `border` 선이 생기고, 왼쪽 그늘은 그리지 않는다(붙은 칸을 덮는다).
   */
  stickyFirstColumn?: boolean;
}

type Edges = { start: boolean; end: boolean };

export function TableCard({
  children,
  top,
  tableClassName,
  fitScreen = false,
  stickyFirstColumn = false,
  className,
  ...rest
}: TableCardProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState<Edges>({ start: false, end: false });

  const measure = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    // 소수 픽셀 반올림으로 끝에 닿아도 1px 남는 브라우저가 있다
    const start = el.scrollLeft > 1;
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    measure();
    // jsdom 처럼 ResizeObserver 가 없는 환경 — 처음 한 번만 잰다
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const table = el.firstElementChild;
    if (table) ro.observe(table);
    return () => ro.disconnect();
  }, [measure]);

  return (
    <div {...rest} className={cx('card overflow-clip', className)}>
      {top}
      <div className='relative'>
        <div
          ref={scrollRef}
          onScroll={measure}
          className={cx(
            'overflow-x-auto',
            fitScreen &&
              'max-h-[min(40rem,calc(100dvh-var(--table-action-bar-top,4rem)-6rem))] overflow-y-auto [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10 [&_thead_th]:bg-surface-raised [&_thead_th]:shadow-[inset_0_-1px_0_var(--color-border)]',
            stickyFirstColumn &&
              '[&_tr>:first-child]:sticky [&_tr>:first-child]:left-0 [&_tr>:first-child]:z-[1] [&_tr>:first-child]:bg-surface-raised [&_tr>:first-child]:shadow-[inset_-1px_0_0_var(--color-border)]',
            stickyFirstColumn &&
              fitScreen &&
              '[&_thead_tr>:first-child]:z-[11] [&_thead_tr>:first-child]:shadow-[inset_-1px_0_0_var(--color-border),inset_0_-1px_0_var(--color-border)]',
          )}
        >
          <table className={cx('bo-table', tableClassName)}>{children}</table>
        </div>
        <span
          aria-hidden
          data-edge='start'
          className={cx(
            'pointer-events-none absolute inset-y-0 left-0 z-20 w-6 bg-linear-to-r from-scroll-shade to-transparent transition-opacity duration-fast',
            edges.start && !stickyFirstColumn ? 'opacity-100' : 'opacity-0',
          )}
        />
        <span
          aria-hidden
          data-edge='end'
          className={cx(
            'pointer-events-none absolute inset-y-0 right-0 z-20 w-6 bg-linear-to-l from-scroll-shade to-transparent transition-opacity duration-fast',
            edges.end ? 'opacity-100' : 'opacity-0',
          )}
        />
      </div>
    </div>
  );
}
