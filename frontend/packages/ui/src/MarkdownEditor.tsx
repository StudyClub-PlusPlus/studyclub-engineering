'use client';

import { useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { Bold, Heading2, Link, List } from 'lucide-react';

import { IconButton } from './Button';
import { Textarea } from './Field';
import { HelpPopover } from './HelpPopover';
import { MarkdownLite } from './MarkdownLite';
import { Segmented } from './Segmented';

/**
 * design-system.md §9-8 Markdown Editor — 마크다운을 쓰고 그 자리에서 결과를 본다.
 * 미리보기는 실제 화면과 같은 렌더러를 `renderPreview` 로 넘긴다. 안 넘기면 MarkdownLite.
 */
export interface MarkdownEditorProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** 라벨 옆 「?」 설명 */
  help?: ReactNode;
  rows?: number;
  disabled?: boolean;
  renderPreview?: (value: string) => ReactNode;
}

const TOOLS = [
  { label: '제목', icon: <Heading2 />, before: '## ', after: '', line: true },
  { label: '굵게', icon: <Bold />, before: '**', after: '**', line: false },
  { label: '목록', icon: <List />, before: '- ', after: '', line: true },
  { label: '링크', icon: <Link />, before: '[', after: '](https://)', line: false },
] as const;

export function MarkdownEditor({
  label,
  value,
  onChange,
  help,
  rows = 8,
  disabled,
  renderPreview = (text) => <MarkdownLite text={text} className='type-body-sm text-fg' />,
}: MarkdownEditorProps) {
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<'write' | 'preview'>('write');

  function apply({ before, after, line }: (typeof TOOLS)[number]) {
    const area = rootRef.current?.querySelector('textarea');
    if (!area) return;
    const { selectionStart, selectionEnd } = area;
    // 제목 · 목록은 줄 앞에 붙어야 문법이 된다
    const start = line ? value.lastIndexOf('\n', selectionStart - 1) + 1 : selectionStart;
    const end = line ? start : selectionEnd;
    onChange(value.slice(0, start) + before + value.slice(start, end) + after + value.slice(end));
    requestAnimationFrame(() => {
      area.focus();
      const from = line ? selectionStart + before.length : start + before.length;
      area.setSelectionRange(from, line ? selectionEnd + before.length : end + before.length);
    });
  }

  return (
    <div ref={rootRef} className='flex flex-col gap-1.5'>
      <span className='flex items-center gap-1'>
        <label htmlFor={id} className='type-label-lg text-fg'>
          {label}
        </label>
        {help && (
          <HelpPopover label={`${label} 설명`} className='-my-0.5'>
            {help}
          </HelpPopover>
        )}
      </span>
      <div className='flex items-center justify-between gap-2'>
        <Segmented
          aria-label={`${label} 보기`}
          size='sm'
          options={[
            { value: 'write', label: '작성' },
            { value: 'preview', label: '미리보기' },
          ]}
          value={view}
          onChange={setView}
        />
        {view === 'write' && (
          <div role='toolbar' aria-label={`${label} 서식`} className='flex gap-0.5'>
            {TOOLS.map((tool) => (
              <IconButton
                key={tool.label}
                type='button'
                variant='tertiary'
                size='sm'
                aria-label={tool.label}
                title={tool.label}
                icon={tool.icon}
                disabled={disabled}
                onClick={() => apply(tool)}
              />
            ))}
          </div>
        )}
      </div>
      {view === 'write' ? (
        <Textarea
          id={id}
          rows={rows}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <div className='min-h-48 rounded-control border border-border bg-surface-raised px-3.5 py-2.5'>
          {value.trim() ? renderPreview(value) : <p className='type-body-sm text-fg-placeholder'>내용 없음</p>}
        </div>
      )}
    </div>
  );
}
