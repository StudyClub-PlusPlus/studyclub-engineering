'use client';

import { useState, type ReactNode } from 'react';

import { cx } from './cx';

export interface SegmentedOption<T extends string = string> {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
}

export interface SegmentedProps<T extends string = string> {
  options: SegmentedOption<T>[];
  value?: T;
  defaultValue?: T;
  onChange?: (value: T) => void;
  size?: 'sm' | 'md';
  shape?: 'rounded' | 'pill';
  fullWidth?: boolean;
  className?: string;
  /** 탭 묶음의 이름 — 스크린리더가 무엇을 고르는 탭인지 읽는다 (예: 「일정 표시 시간대」). */
  'aria-label'?: string;
  /**
   * `tabs`(기본) — 화면 전환. `radio` — 폼 값 2~4개 중 하나를 고른다(종류 · 모집 시간대).
   * radio 는 `radiogroup` · `radio` · `aria-checked` 로 알린다 (design-system §9-8).
   */
  mode?: 'tabs' | 'radio';
}

/**
 * design-system.md §9-8 Segmented Control.
 *
 * - track: surface-2
 * - active: 흰 bg(bg-bg) + shadow-xs
 * - inactive: text-muted (hover: ink)
 */
export function Segmented<T extends string = string>({
  options,
  value,
  defaultValue,
  onChange,
  size = 'md',
  shape = 'rounded',
  fullWidth = false,
  className,
  'aria-label': ariaLabel,
  mode = 'tabs',
}: SegmentedProps<T>) {
  const [internalValue, setInternalValue] = useState<T>(defaultValue ?? options[0]?.value as T);
  const currentValue = value !== undefined ? value : internalValue;

  function handleClick(optValue: T, disabled?: boolean) {
    if (disabled) return;
    if (value === undefined) {
      setInternalValue(optValue);
    }
    onChange?.(optValue);
  }

  const trackRadius = shape === 'pill' ? 'rounded-pill' : 'rounded-control';
  const itemRadius = shape === 'pill' ? 'rounded-pill' : 'rounded-control';
  const itemPadding = size === 'sm' ? 'px-2.5 py-1 type-label-lg' : 'px-3.5 py-1.5 type-label-lg';

  return (
    <div
      role={mode === 'radio' ? 'radiogroup' : 'tablist'}
      aria-label={ariaLabel}
      className={cx(
        'inline-flex items-center gap-1 bg-surface-2 p-1',
        trackRadius,
        fullWidth && 'flex w-full',
        className,
      )}
    >
      {options.map((opt) => {
        const active = opt.value === currentValue;

        return (
          <button
            key={opt.value}
            role={mode === 'radio' ? 'radio' : 'tab'}
            type='button'
            disabled={opt.disabled}
            aria-selected={mode === 'radio' ? undefined : active}
            aria-checked={mode === 'radio' ? active : undefined}
            onClick={() => handleClick(opt.value, opt.disabled)}
            className={cx(
              'inline-flex items-center justify-center gap-1.5 font-semibold transition-all duration-fast focus-visible:outline-none focus-visible:shadow-(--ring)',
              itemRadius,
              itemPadding,
              fullWidth && 'flex-1',
              active
                ? 'bg-surface-raised font-semibold text-ink shadow-xs'
                : 'text-fg-muted hover:text-fg',
              opt.disabled && 'cursor-not-allowed opacity-40 hover:text-fg-muted',
            )}
          >
            {opt.icon && <span className='shrink-0'>{opt.icon}</span>}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
