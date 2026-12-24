'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';

import { Search } from 'lucide-react';

import { cx } from './cx';
import { Input } from './Field';
import { POPOVER_PANEL, useAnchoredPopover } from './popover';

export interface SearchComboboxOption {
  value: string;
  label: string;
  /** 같은 제목을 가르는 둘째 줄 */
  description?: string;
}

/**
 * design-system.md §9-2 Search Combobox — 서버에서 찾아 고르는 칸.
 * 글을 치다 멈추면 `onSearch` 로 검색어를 넘기고, 앱이 받아 온 `options` 를 칸 아래 목록 창에 띄운다.
 * ↑↓ 로 가리키고 Enter · 클릭으로 고른다. 고르거나 Esc · 바깥 클릭 · 포커스 이동이면 창이 닫힌다.
 */
export interface SearchComboboxProps {
  label: string;
  /** 라벨 옆 「?」 설명 */
  help?: ReactNode;
  placeholder?: string;
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  id?: string;
  /** 지금 검색어로 찾은 결과 */
  options: readonly SearchComboboxOption[];
  /** 글을 치다 멈추면 앞뒤 공백을 뺀 검색어로 부른다. 비면 빈 문자열 */
  onSearch: (keyword: string) => void;
  onPick: (value: string) => void;
  /** 목록 대신 · 아래에 보일 상태 문구(「검색 중」 · 「검색 결과가 없습니다.」 · 건수 안내). 스크린리더에도 읽힌다 */
  status?: string;
  /** 목록 창 맨 아래 자리(「다시 검색」 단추 등) */
  footer?: ReactNode;
  /** 마지막 글자를 친 뒤 검색까지 기다리는 시간(ms) */
  debounceMs?: number;
  className?: string;
}

export function SearchCombobox({
  label,
  help,
  placeholder,
  size = 'md',
  disabled,
  id: idProp,
  options,
  onSearch,
  onPick,
  status,
  footer,
  debounceMs = 300,
  className,
}: SearchComboboxProps) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const latestSearch = useRef(onSearch);
  latestSearch.current = onSearch;

  const showPanel = open && Boolean(query.trim()) && (options.length > 0 || Boolean(status) || Boolean(footer));
  const close = useCallback(() => setOpen(false), []);
  // 창은 결과가 온 뒤에야 생긴다 — 칸에 들어온 때(open)가 아니라 창이 보일 때 자리를 잡는다
  useAnchoredPopover({ open: showPanel, onClose: close, rootRef, anchorRef: inputRef, panelRef, matchWidth: true });

  useEffect(() => {
    const keyword = query.trim();
    const timer = setTimeout(() => latestSearch.current(keyword), keyword ? debounceMs : 0);
    return () => clearTimeout(timer);
  }, [query, debounceMs]);

  const optionKey = options.map((option) => option.value).join('|');
  useEffect(() => setActive(0), [optionKey]);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  useEffect(() => {
    const list = listRef.current;
    const item = document.getElementById(`${id}-option-${active}`);
    if (!open || !list || !item) return;
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop;
    else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight;
  }, [active, open, id]);

  function pick(value: string) {
    setOpen(false);
    onPick(value);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // Safari 는 한글 조합을 끝내는 Enter 를 isComposing 없이 keyCode 229 로 보낸다
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    // 창이 안 보일 때의 Esc 는 넘긴다 — 막으면 등록 창이 한 번에 닫히지 않는다
    if (event.key === 'Escape' && showPanel) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!showPanel) setOpen(Boolean(query.trim()));
      else setActive((v) => Math.min(v + 1, Math.max(0, options.length - 1)));
    } else if (event.key === 'ArrowUp' && showPanel) {
      event.preventDefault();
      setActive((v) => Math.max(v - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (showPanel && options[active]) pick(options[active].value);
    }
  }

  const activeId = showPanel && options[active] ? `${id}-option-${active}` : undefined;

  return (
    <div ref={rootRef} className={className}>
      <Input
        ref={inputRef}
        id={id}
        label={label}
        help={help}
        size={size}
        disabled={disabled}
        leadingIcon={<Search size={14} />}
        placeholder={placeholder}
        role='combobox'
        autoComplete='off'
        aria-autocomplete='list'
        aria-expanded={showPanel}
        aria-controls={showPanel ? `${id}-list` : undefined}
        aria-activedescendant={activeId}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onBlur={(event) => {
          // 창이 아직 없을 때 칸을 떠나면 늦게 온 결과가 엉뚱한 때 뜨지 않게 닫아 둔다
          if (!rootRef.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
        }}
        onKeyDown={onKeyDown}
      />
      {/* 늘 붙어 있는 알림 자리 — 글만 바꿔야 스크린리더가 바뀐 상태를 읽는다. 눈에 보이는 문구는 목록 창 안에 있다 */}
      <p role='status' className='sr-only'>
        {query.trim() ? status : ''}
      </p>
      {showPanel && (
        <div ref={panelRef} className={cx(POPOVER_PANEL, 'p-1.5')}>
          {options.length > 0 && (
            <div
              ref={listRef}
              id={`${id}-list`}
              role='listbox'
              aria-label={label}
              className='relative max-h-64 overflow-y-auto'
            >
              {options.map((option, index) => (
                <div
                  key={option.value}
                  id={`${id}-option-${index}`}
                  role='option'
                  aria-selected={active === index}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => pick(option.value)}
                  className={cx(
                    'cursor-pointer rounded-control px-3 py-2 type-label-lg text-ink',
                    active === index && 'bg-primary-light',
                  )}
                >
                  <div className='truncate'>{option.label}</div>
                  {option.description && (
                    <div className='truncate type-label-sm text-fg-muted'>{option.description}</div>
                  )}
                </div>
              ))}
            </div>
          )}
          {status && (
            <p aria-hidden='true' className='px-3 py-2 type-label-sm text-fg-muted'>
              {status}
            </p>
          )}
          {footer && (
            // 칸 포커스를 지켜 blur 로 창이 먼저 닫히지 않게 한다 (단추에 포커스를 주지 않는 Safari · macOS Firefox)
            <div className='px-1.5 pb-1' onMouseDown={(event) => event.preventDefault()}>
              {footer}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
