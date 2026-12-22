'use client';

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import { Bold, Heading2, Italic, Link, List, ListOrdered } from 'lucide-react';

import { IconButton } from './Button';
import { Textarea } from './Field';
import { HelpPopover } from './HelpPopover';
import { MarkdownLite } from './MarkdownLite';
import { Segmented } from './Segmented';

/** design-system.md §9-8 Markdown Editor — 서식 단추 + 「작성 · 미리보기」. */
export interface MarkdownEditorProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** 라벨 옆 「?」 설명 */
  help?: ReactNode;
  rows?: number;
  disabled?: boolean;
  /** 읽는 화면의 렌더러가 다르면 그것을 넘긴다 — 미리보기와 실제가 같아야 한다. */
  renderPreview?: (value: string) => ReactNode;
}

type Format = 'heading' | 'bold' | 'italic' | 'list' | 'ordered' | 'link';

const TOOLS: { format: Format; label: string; icon: ReactNode }[] = [
  { format: 'heading', label: '머리글', icon: <Heading2 size={16} /> },
  { format: 'bold', label: '굵게', icon: <Bold size={16} /> },
  { format: 'italic', label: '기울임', icon: <Italic size={16} /> },
  { format: 'list', label: '목록', icon: <List size={16} /> },
  { format: 'ordered', label: '번호 목록', icon: <ListOrdered size={16} /> },
  { format: 'link', label: '링크', icon: <Link size={16} /> },
];

const WRAP = { bold: '**', italic: '*' } as const;
const PREFIX = { heading: '## ', list: '- ', ordered: '1. ' } as const;

/** 고른 구간에 서식을 입힌 글과, 이어서 칠 구간. */
export function applyMarkdown(value: string, start: number, end: number, format: Format) {
  const selected = value.slice(start, end);
  if (format === 'bold' || format === 'italic') {
    const mark = WRAP[format];
    return {
      value: value.slice(0, start) + mark + selected + mark + value.slice(end),
      start: start + mark.length,
      end: end + mark.length,
    };
  }
  if (format === 'link') {
    const text = selected || '링크 이름';
    const url = 'https://';
    const urlStart = start + text.length + 3;
    return {
      value: `${value.slice(0, start)}[${text}](${url})${value.slice(end)}`,
      start: urlStart,
      end: urlStart + url.length,
    };
  }
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  const prefix = PREFIX[format];
  const lines = value.slice(lineStart, end).split('\n');
  const marked = lines
    .map((line, i) => (format === 'ordered' ? `${i + 1}. ${line}` : prefix + line))
    .join('\n');
  return {
    value: value.slice(0, lineStart) + marked + value.slice(end),
    start: start + prefix.length,
    end: end + marked.length - (end - lineStart),
  };
}

export function MarkdownEditor({
  label,
  value,
  onChange,
  help,
  rows = 8,
  disabled,
  renderPreview = (text) => <MarkdownLite text={text} className='type-body-md' />,
}: MarkdownEditorProps) {
  const id = useId();
  const [mode, setMode] = useState<'write' | 'preview'>('write');
  const area = useRef<HTMLDivElement>(null);
  const selection = useRef<[number, number] | null>(null);

  useLayoutEffect(() => {
    if (!selection.current) return;
    const field = area.current?.querySelector('textarea');
    field?.focus();
    field?.setSelectionRange(...selection.current);
    selection.current = null;
  }, [value]);

  function format(kind: Format) {
    const field = area.current?.querySelector('textarea');
    if (!field) return;
    const next = applyMarkdown(value, field.selectionStart, field.selectionEnd, kind);
    selection.current = [next.start, next.end];
    onChange(next.value);
  }

  return (
    <div className='flex flex-col gap-1.5'>
      <span className='flex items-center gap-1'>
        <label htmlFor={id} className='type-label-lg text-ink'>
          {label}
        </label>
        {help && (
          <HelpPopover label={`${label} 설명`} className='-my-0.5'>
            {help}
          </HelpPopover>
        )}
      </span>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div role='toolbar' aria-label={`${label} 서식`} className='flex gap-0.5'>
          {TOOLS.map((tool) => (
            <IconButton
              key={tool.format}
              type='button'
              variant='tertiary'
              size='sm'
              icon={tool.icon}
              aria-label={tool.label}
              title={tool.label}
              disabled={disabled || mode === 'preview'}
              onClick={() => format(tool.format)}
            />
          ))}
        </div>
        <Segmented
          aria-label={`${label} 보기`}
          size='sm'
          options={[
            { value: 'write', label: '작성' },
            { value: 'preview', label: '미리보기' },
          ]}
          value={mode}
          onChange={setMode}
        />
      </div>
      <div ref={area} hidden={mode === 'preview'}>
        <Textarea id={id} rows={rows} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} />
      </div>
      {mode === 'preview' && (
        <div className='min-h-24 rounded-control border border-border px-3.5 py-2.5 text-fg-secondary'>
          {value.trim() ? renderPreview(value) : <p className='type-body-sm text-fg-muted'>내용이 없습니다.</p>}
        </div>
      )}
    </div>
  );
}
