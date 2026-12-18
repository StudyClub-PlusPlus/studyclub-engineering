'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';

import { IconButton } from './Button';
import { cx } from './cx';

/**
 * 달 넘기기 「‹ 2026년 12월 ›」 — design-system.md §9-8 Month Stepper.
 *
 * 고를 수 있는 달(`months`, 「YYYY-MM」 오래된 것부터)만 오간다. 사이에 빠진 달은 건너뛴다.
 * `locked` 면 두 화살표를 닫는다 — 저장 안 한 고침을 두고 다른 달로 가지 않게.
 */
export interface MonthStepperProps {
  /** 오갈 수 있는 달 「YYYY-MM」, 오래된 것부터. */
  months: string[];
  /** 지금 달 「YYYY-MM」. */
  value: string;
  onChange: (month: string) => void;
  locked?: boolean;
  className?: string;
}

export function MonthStepper({ months, value, onChange, locked = false, className }: MonthStepperProps) {
  const i = months.indexOf(value);
  const [y, m] = value.split('-').map(Number);
  return (
    <span className={cx('inline-flex items-center gap-1', className)}>
      <IconButton
        variant='tertiary'
        size='sm'
        aria-label='이전 달'
        disabled={locked || i <= 0}
        onClick={() => onChange(months[i - 1])}
        icon={<ChevronLeft />}
      />
      <span className='tnum min-w-24 text-center type-label-lg text-fg' aria-live='polite'>
        {y}년 {m}월
      </span>
      <IconButton
        variant='tertiary'
        size='sm'
        aria-label='다음 달'
        disabled={locked || i < 0 || i >= months.length - 1}
        onClick={() => onChange(months[i + 1])}
        icon={<ChevronRight />}
      />
    </span>
  );
}
