'use client';

import { useId, useLayoutEffect, useRef, useState } from 'react';
import type {
  ChangeEvent,
  InputHTMLAttributes,
  ReactNode,
  Ref,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';

import { ChevronDown } from 'lucide-react';

import { cx } from './cx';
import { HelpPopover } from './HelpPopover';

/** design-system.md §9-2 — 입력 계열 공통 셸. */
const CONTROL_BASE = cx(
  'w-full rounded-control border bg-surface-raised px-3.5 type-body-md text-ink',
  'placeholder:text-fg-placeholder',
  'transition-[border-color,box-shadow] duration-fast ease-out',
  'focus:outline-none',
  'disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-fg',
);

const CONTROL_OK = 'border-border focus:border-border-interactive focus:shadow-(--ring)';
const CONTROL_ERROR = 'border-danger-fg focus:border-danger-fg focus:shadow-(--ring-error)';

export function controlClass(invalid: boolean, extra?: string) {
  return cx(CONTROL_BASE, invalid ? CONTROL_ERROR : CONTROL_OK, extra);
}

export interface FieldShellProps {
  label?: string;
  helper?: string;
  error?: string;
  required?: boolean;
  /** 라벨 우측에 붙는 짧은 보조 문구(글자수 권장·단위 등). helper 와 달리 줄을 차지하지 않는다. */
  labelHint?: ReactNode;
  /** 라벨 바로 옆 「?」 에 담는 설명. 화면에 늘 펼치는 helper 대신 쓴다. */
  help?: ReactNode;
  htmlFor?: string;
  /** helper/error 문구의 id. 컨트롤이 `aria-describedby` 로 가리켜 스크린리더가 문구를 함께 읽는다. */
  messageId?: string;
  children: ReactNode;
}

/** 라벨 + 컨트롤 + helper/error 를 묶는다. error 가 있으면 helper 대신 error 를 보여준다. */
export function FieldShell({
  label,
  helper,
  error,
  required,
  labelHint,
  help,
  htmlFor,
  messageId,
  children,
}: FieldShellProps) {
  const message = error ?? helper;
  return (
    <div className='flex flex-col gap-1.5'>
      {(label || labelHint) && (
        <div className='flex items-baseline justify-between gap-2'>
          <span className='flex items-center gap-1'>
            <label htmlFor={htmlFor} className='type-label-lg text-ink'>
              {label}
              {required && (
                <span className='ml-0.5 text-danger-fg' aria-hidden='true'>
                  *
                </span>
              )}
            </label>
            {help && (
              // 단추(24px)가 라벨 줄을 키워 옆 칸과 어긋나지 않게 위아래를 당긴다
              <HelpPopover label={`${label} 설명`} className='-my-0.5'>
                {help}
              </HelpPopover>
            )}
          </span>
          {labelHint && (
            <span
              className={cx(
                'flex shrink-0 type-label-sm text-fg-placeholder',
                // 글자 수 같은 글은 라벨과 글자 바닥을 맞춘다. 체크박스 같은 요소는 바닥선이 상자 아래라 맞추면 줄이 내려가
                // 옆 칸보다 입력칸이 낮아진다 — 가운데로 둔다
                typeof labelHint !== 'string' && typeof labelHint !== 'number' && 'self-center',
              )}
            >
              {labelHint}
            </span>
          )}
        </div>
      )}
      {children}
      {message && (
        <p id={messageId} className={cx('type-label-sm', error ? 'text-danger-fg' : 'text-fg-muted')}>
          {message}
        </p>
      )}
    </div>
  );
}

type FieldMeta = Pick<FieldShellProps, 'label' | 'helper' | 'error' | 'required' | 'labelHint' | 'help'>;

/**
 * helper/error 문구를 컨트롤에 잇는다. 문구가 있을 때만 id 를 만들고, 부르는 쪽이 넘긴 `aria-describedby` 뒤에 붙인다.
 * 라벨 없이 `aria-label` 만 쓰는 표 칸도 오류 문구를 읽게 된다.
 */
function describedBy(fieldId: string, meta: Pick<FieldMeta, 'error' | 'helper'>, external?: string) {
  const messageId = meta.error || meta.helper ? `${fieldId}-message` : undefined;
  return { messageId, ariaDescribedBy: [external, messageId].filter(Boolean).join(' ') || undefined };
}

export type InputSize = 'sm' | 'md' | 'lg';

const INPUT_SIZES: Record<InputSize, string> = {
  sm: 'h-8 type-body-sm',
  md: 'h-10',
  lg: 'h-12',
};

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'>, FieldMeta {
  ref?: Ref<HTMLInputElement>;
  size?: InputSize;
  /** 칸 오른쪽 끝에 붙는 단위 글자(「명」 · 「원」 등). 입력값이 그 앞에서 멈추도록 오른쪽 여백을 비운다. */
  suffix?: ReactNode;
  /** 칸 왼쪽에 붙는 장식 아이콘(검색 돋보기 등). 장식이라 스크린리더는 읽지 않는다. */
  leadingIcon?: ReactNode;
  /** 칸 오른쪽 끝의 누르는 단추(달력 · 시계 열기 등). 칸 상자 기준으로 놓이고 입력값은 그 앞에서 멈춘다. */
  trailing?: ReactNode;
}

export function Input({
  label,
  helper,
  error,
  required,
  labelHint,
  help,
  className,
  id,
  size = 'md',
  suffix,
  leadingIcon,
  trailing,
  ...rest
}: InputProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const invalid = Boolean(error);
  const { messageId, ariaDescribedBy } = describedBy(fieldId, { error, helper }, rest['aria-describedby']);
  return (
    <FieldShell
      label={label}
      helper={helper}
      error={error}
      required={required}
      labelHint={labelHint}
      help={help}
      htmlFor={fieldId}
      messageId={messageId}
    >
      <div className='relative'>
        {leadingIcon != null && (
          <span
            aria-hidden='true'
            className='pointer-events-none absolute top-1/2 left-3 flex -translate-y-1/2 text-fg-placeholder'
          >
            {leadingIcon}
          </span>
        )}
        <input
          {...rest}
          id={fieldId}
          required={required}
          aria-invalid={invalid || undefined}
          aria-describedby={ariaDescribedBy}
          className={controlClass(
            invalid,
            cx(
              INPUT_SIZES[size],
              leadingIcon != null && 'pl-9',
              (suffix != null || trailing != null) && 'pr-9',
              className,
            ),
          )}
        />
        {suffix != null && (
          <span className='pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 type-body-sm text-fg-muted'>
            {suffix}
          </span>
        )}
        {trailing}
      </div>
    </FieldShell>
  );
}

export type SelectSize = 'sm' | 'md' | 'lg';

const SELECT_SIZES: Record<SelectSize, string> = {
  sm: 'h-8 type-body-sm',
  md: 'h-10',
  lg: 'h-12',
};

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'>, FieldMeta {
  size?: SelectSize;
  /** 선택 컨트롤에 표시할 장식 아이콘. 기본값은 ChevronDown. */
  icon?: ReactNode;
  /** 아이콘 위치. 기본값은 오른쪽. */
  iconPosition?: 'left' | 'right';
}

export function Select({
  label,
  helper,
  error,
  required,
  labelHint,
  help,
  className,
  id,
  size = 'md',
  icon = <ChevronDown size={16} aria-hidden />,
  iconPosition = 'right',
  ...rest
}: SelectProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const invalid = Boolean(error);
  const { messageId, ariaDescribedBy } = describedBy(fieldId, { error, helper }, rest['aria-describedby']);
  return (
    <FieldShell
      label={label}
      helper={helper}
      error={error}
      required={required}
      labelHint={labelHint}
      help={help}
      htmlFor={fieldId}
      messageId={messageId}
    >
      <div className='relative'>
        <select
          {...rest}
          id={fieldId}
          required={required}
          aria-invalid={invalid || undefined}
          aria-describedby={ariaDescribedBy}
          className={controlClass(
            invalid,
            cx(SELECT_SIZES[size], 'appearance-none', iconPosition === 'left' ? 'pl-9 pr-3.5' : 'pr-9', className),
          )}
        />
        <span
          className={cx(
            'pointer-events-none absolute top-1/2 -translate-y-1/2 text-fg-muted',
            iconPosition === 'left' ? 'left-3' : 'right-3',
          )}
        >
          {icon}
        </span>
      </div>
    </FieldShell>
  );
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement>, FieldMeta {
  /** true 이면 textarea 우하단에 현재 글자수 / maxLength 카운터를 표시한다. */
  showCount?: boolean;
}

export function Textarea({
  label,
  helper,
  error,
  required,
  labelHint,
  help,
  className,
  id,
  rows = 4,
  showCount,
  value,
  maxLength,
  onChange,
  ...rest
}: TextareaProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const invalid = Boolean(error);
  const { messageId, ariaDescribedBy } = describedBy(fieldId, { error, helper }, rest['aria-describedby']);

  const controlled = value !== undefined;
  const [uncontrolledLen, setUncontrolledLen] = useState(() => {
    const init = rest.defaultValue;
    return typeof init === 'string' ? init.length : 0;
  });
  const charCount = controlled ? String(value).length : uncontrolledLen;
  const taRef = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    if (!showCount) return;
    const el = taRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [charCount, showCount]);

  function handleChange(e: ChangeEvent<HTMLTextAreaElement>) {
    if (!controlled) setUncontrolledLen(e.target.value.length);
    onChange?.(e);
  }

  return (
    <FieldShell
      label={label}
      helper={helper}
      error={error}
      required={required}
      labelHint={labelHint}
      help={help}
      htmlFor={fieldId}
      messageId={messageId}
    >
      {showCount ? (
        <div className='relative'>
          <textarea
            {...rest}
            ref={taRef}
            value={value}
            maxLength={maxLength}
            id={fieldId}
            rows={rows}
            required={required}
            aria-invalid={invalid || undefined}
            aria-describedby={ariaDescribedBy}
            onChange={handleChange}
            className={controlClass(invalid, cx('pt-2.5 pb-5 leading-relaxed resize-none overflow-hidden', className))}
          />
          <span
            aria-hidden
            className='pointer-events-none absolute bottom-[5px] left-[1px] right-[1px] flex items-center justify-end rounded-b-control bg-transparent px-3.5 py-1.5 type-label-sm tabular-nums text-fg-placeholder'
          >
            {charCount}
            {maxLength != null ? `/${maxLength}` : ''}
          </span>
        </div>
      ) : (
        <textarea
          {...rest}
          value={value}
          maxLength={maxLength}
          id={fieldId}
          rows={rows}
          required={required}
          aria-invalid={invalid || undefined}
          aria-describedby={ariaDescribedBy}
          onChange={onChange}
          className={controlClass(invalid, cx('py-2.5', className))}
        />
      )}
    </FieldShell>
  );
}
