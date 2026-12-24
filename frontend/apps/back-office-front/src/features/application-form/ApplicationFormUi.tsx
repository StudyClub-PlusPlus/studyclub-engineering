'use client';

import type { ReactNode } from 'react';
import { isValidElement, useEffect, useRef } from 'react';

import type { ApplicationQuestion, ApplicationQuestionType } from '@studyclub/types';
import { Checkbox, Input, Select, Textarea, TimePicker, Button, IconButton } from '@studyclub/ui';
import { ArrowDown, ArrowUp, Pencil, X } from 'lucide-react';

import { allowsOther } from '@/features/application-form/question';

const TEXT_ANSWER_MAX = 200;
const TEXTAREA_ANSWER_MAX = 2_000;
const OTHER_ANSWER_MAX = 100;

export function formCardClass(active?: boolean) {
  return active
    ? 'break-words rounded-xl border border-border border-l-4 border-l-brand bg-surface px-6 py-5 shadow-sm'
    : 'break-words rounded-xl border border-border bg-surface px-6 py-5';
}

const HEADER_CLASS: Record<number, string> = {
  1: 'type-title-md',
  2: 'type-title-md',
  3: 'type-label-lg',
  4: 'type-label-lg',
  5: 'type-label-lg',
  6: 'type-label-sm',
};

export const MARKDOWN_PLACEHOLDER = '마크다운: # 제목, **굵게**, - 목록, [링크](url)';

function formatInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const regex =
    /!\[([^\]]*)\]\(([^)]+)\)|\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|__([^_]+)__|~~([^~]+)~~|\*([^*]+)\*|_([^_]+)_/g;
  let last = 0;
  let i = 0;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text))) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    const key = `${keyPrefix}-${i++}`;
    if (m[1] !== undefined) {
      if (/^https?:\/\//i.test(m[2])) {
        // eslint-disable-next-line @next/next/no-img-element
        nodes.push(<img key={key} src={m[2]} alt={m[1]} className='my-1 max-w-full rounded-control' />);
      } else {
        nodes.push(<span key={key}>{m[1]}</span>);
      }
    } else if (m[3] !== undefined) {
      nodes.push(
        <a
          key={key}
          href={/^https?:\/\//i.test(m[4]) ? m[4] : undefined}
          target='_blank'
          rel='noreferrer'
          className='text-brand underline underline-offset-2'
        >
          {m[3]}
        </a>,
      );
    } else if (m[5] !== undefined) {
      nodes.push(
        <code key={key} className='rounded-xs bg-surface-2 px-1 py-0.5 font-mono type-label-sm'>
          {m[5]}
        </code>,
      );
    } else if (m[6] !== undefined || m[7] !== undefined) {
      nodes.push(<strong key={key}>{m[6] ?? m[7]}</strong>);
    } else if (m[8] !== undefined) {
      nodes.push(<del key={key}>{m[8]}</del>);
    } else {
      nodes.push(<em key={key}>{m[9] ?? m[10]}</em>);
    }
    last = regex.lastIndex;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

/** 문단과 목록 사이의 빈 줄은 그리지 않는다 — 목록은 앞뒤 문단에 붙여 읽는다 */
function dropListGaps(blocks: ReactNode[]): ReactNode[] {
  const tagOf = (i: number) => {
    const node = blocks[i];
    return isValidElement(node) ? node.type : undefined;
  };
  const neighbor = (from: number, step: 1 | -1) => {
    let i = from + step;
    while (tagOf(i) === 'br') i += step;
    return tagOf(i);
  };
  const isList = (tag: unknown) => tag === 'ul' || tag === 'ol';

  return blocks.filter((_, i) => {
    if (tagOf(i) !== 'br') return true;
    const before = neighbor(i, -1);
    const after = neighbor(i, 1);
    return !((before === 'p' && isList(after)) || (isList(before) && after === 'p'));
  });
}

/**
 * 신청 폼 설명 · 질문 설명의 마크다운 — 사이트(core-front)와 같은 규칙으로 그린다.
 * 빈 줄은 `<br>` 한 줄로 남긴다(문단과 목록 사이는 빼고) — 빈 줄로 문단을 나눈 글이 붙어 보이지 않게.
 */
export function MarkdownLite({ text, className }: { text: string; className?: string }) {
  const blocks: ReactNode[] = [];
  let listBuffer: string[] = [];
  let listType: 'ul' | 'ol' | null = null;
  let codeBuffer: string[] | null = null;

  const flushList = (key: string) => {
    if (!listBuffer.length || !listType) return;
    const Tag = listType;
    blocks.push(
      <Tag key={key} className={Tag === 'ul' ? 'list-disc space-y-0.5 pl-5' : 'list-decimal space-y-0.5 pl-5'}>
        {listBuffer.map((item, idx) => (
          <li key={idx}>{formatInline(item, `${key}-${idx}`)}</li>
        ))}
      </Tag>,
    );
    listBuffer = [];
    listType = null;
  };

  text.split('\n').forEach((line, idx) => {
    if (/^```/.test(line)) {
      if (codeBuffer === null) {
        flushList(`list-${idx}`);
        codeBuffer = [];
      } else {
        blocks.push(
          <pre key={`code-${idx}`} className='overflow-x-auto rounded-control bg-surface-2 px-3 py-2 type-label-sm'>
            <code className='font-mono'>{codeBuffer.join('\n')}</code>
          </pre>,
        );
        codeBuffer = null;
      }
      return;
    }
    if (codeBuffer !== null) {
      codeBuffer.push(line);
      return;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      flushList(`list-${idx}`);
      const level = heading[1].length;
      const Tag = `h${level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      blocks.push(
        <Tag key={`h-${idx}`} className={HEADER_CLASS[level]}>
          {formatInline(heading[2], `h-${idx}`)}
        </Tag>,
      );
      return;
    }

    const ordered = /^\d+\.\s+(.*)$/.exec(line);
    const bullet = /^[-*+]\s+(.*)$/.exec(line);
    if (ordered) {
      if (listType === 'ul') flushList(`list-${idx}`);
      listType = 'ol';
      listBuffer.push(ordered[1]);
      return;
    }
    if (bullet) {
      if (listType === 'ol') flushList(`list-${idx}`);
      listType = 'ul';
      listBuffer.push(bullet[1]);
      return;
    }

    flushList(`list-${idx}`);
    if (line.trim() === '') {
      blocks.push(<br key={`br-${idx}`} />);
      return;
    }
    blocks.push(<p key={`p-${idx}`}>{formatInline(line, `p-${idx}`)}</p>);
  });
  if (codeBuffer !== null) {
    blocks.push(
      <pre key='code-end' className='overflow-x-auto'>
        <code>{(codeBuffer as string[]).join('\n')}</code>
      </pre>,
    );
  }
  flushList('list-end');
  return <div className={className}>{dropListGaps(blocks)}</div>;
}

export function FormHeaderCard({
  title,
  summary,
  editable,
  selected,
  onSelect,
  onTitleChange,
  onSummaryChange,
  cardRef,
}: {
  title: string;
  summary?: string;
  editable?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  onTitleChange?: (value: string) => void;
  onSummaryChange?: (value: string) => void;
  cardRef?: (el: HTMLElement | null) => void;
}) {
  const editing = Boolean(editable && selected);
  return (
    <section
      ref={cardRef}
      onClick={editable && !selected ? onSelect : undefined}
      className={`relative ${formCardClass(selected)} border-t-4 border-t-brand ${editable && !selected ? 'cursor-pointer' : ''}`}
    >
      {editable && !selected && (
        <IconButton
          variant='tertiary'
          size='xs'
          aria-label='설문지 제목·설명 수정'
          onClick={(ev) => {
            ev.stopPropagation();
            onSelect?.();
          }}
          icon={<Pencil />}
          className='absolute right-4 top-4'
        />
      )}

      {editing ? (
        <div className='flex flex-col gap-3 pr-1'>
          <Input
            autoFocus
            aria-label='설문 제목'
            maxLength={200}
            value={title}
            onChange={(ev) => onTitleChange?.(ev.target.value)}
            onClick={(ev) => ev.stopPropagation()}
            placeholder='설문지 제목'
            className='font-semibold'
          />
          <Textarea
            aria-label='설문 설명'
            maxLength={5000}
            value={summary ?? ''}
            onChange={(ev) => onSummaryChange?.(ev.target.value)}
            onClick={(ev) => ev.stopPropagation()}
            placeholder={`설문지 설명 (선택) · ${MARKDOWN_PLACEHOLDER}`}
            rows={3}
          />
        </div>
      ) : (
        <>
          <h2 className='whitespace-pre-wrap break-words pr-6 type-title-lg text-fg'>{title}</h2>
          {summary && <MarkdownLite text={summary} className='mt-2 type-body-sm text-fg-secondary' />}
        </>
      )}
    </section>
  );
}

export function OptionMarker({ type, index }: { type: ApplicationQuestionType; index?: number }) {
  if (type === 'select') {
    return (
      <span className='w-5 shrink-0 text-center type-label-sm tabular-nums text-fg-muted'>{(index ?? 0) + 1}.</span>
    );
  }
  if (type === 'checkbox') {
    return <span className='h-4 w-4 shrink-0 rounded-xs border border-border' aria-hidden />;
  }
  return <span className='h-4 w-4 shrink-0 rounded-full border border-border' aria-hidden />;
}

export function OptionEditor({
  type,
  options,
  allowOther,
  focusIndex,
  onChange,
  onAdd,
  onAddAfter,
  onRemove,
  onMove,
  onToggleOther,
}: {
  type: ApplicationQuestionType;
  options: string[];
  allowOther: boolean;
  focusIndex?: number;
  onChange: (index: number, value: string) => void;
  onAdd: () => void;
  onAddAfter: (index: number) => void;
  onRemove: (index: number) => void;
  onMove: (from: number, to: number) => void;
  onToggleOther: (on: boolean) => void;
}) {
  const showOther = allowsOther(type);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (focusIndex == null) return;
    inputRefs.current[focusIndex]?.focus();
  }, [focusIndex, options.length]);

  return (
    <div className='flex flex-col gap-1.5'>
      {options.map((opt, i) => (
        <div key={i} className='flex items-center gap-2'>
          <OptionMarker type={type} index={i} />
          <input
            // ui-native: 신청 폼 편집 — 선택지 이름을 그 자리에서 고치는 밑줄 칸(구글 폼 모양)
            ref={(el) => {
              inputRefs.current[i] = el;
            }}
            aria-label={`선택지 ${i + 1}`}
            maxLength={200}
            value={opt}
            onChange={(ev) => onChange(i, ev.target.value)}
            onKeyDown={(ev) => {
              if (ev.key !== 'Enter') return;
              ev.preventDefault();
              ev.stopPropagation();
              onAddAfter(i);
            }}
            placeholder={`옵션 ${i + 1}`}
            className='h-9 min-w-0 flex-1 border-0 border-b border-transparent bg-transparent px-1 type-body-sm text-neutral-900 placeholder:text-fg-placeholder transition-[border-color] hover:border-border focus:border-brand focus:outline-none'
          />
          <IconButton
            variant='tertiary'
            size='xs'
            aria-label={`선택지 ${i + 1} 위로`}
            onClick={() => onMove(i, i - 1)}
            disabled={i === 0}
            icon={<ArrowUp />}
          />
          <IconButton
            variant='tertiary'
            size='xs'
            aria-label={`선택지 ${i + 1} 아래로`}
            onClick={() => onMove(i, i + 1)}
            disabled={i === options.length - 1}
            icon={<ArrowDown />}
          />
          <IconButton
            variant='tertiary'
            size='xs'
            aria-label={`${opt || `옵션 ${i + 1}`} 삭제`}
            onClick={() => onRemove(i)}
            disabled={options.length <= 1}
            icon={<X />}
          />
        </div>
      ))}

      {allowOther && showOther && (
        <div className='flex items-center gap-2'>
          <OptionMarker type={type} />
          <span className='h-9 flex-1 px-1 type-body-sm text-fg-muted'>기타…</span>
          <IconButton variant='tertiary' size='xs' aria-label='기타 삭제' onClick={() => onToggleOther(false)} icon={<X />} />
        </div>
      )}

      <div className='flex items-center gap-2 pt-0.5'>
        <OptionMarker type={type} index={options.length} />
        <Button type='button' variant='tertiary' size='sm' onClick={onAdd}>
          옵션 추가
        </Button>
        {showOther && !allowOther && (
          <>
            <span className='type-label-sm text-fg-muted'>또는</span>
            <Button type='button' variant='tertiary' size='sm' onClick={() => onToggleOther(true)}>
              「기타」 추가
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function QuestionLabel({ label, required, description }: { label: string; required?: boolean; description?: string }) {
  return (
    <div className='flex flex-col gap-0.5'>
      <p className='type-label-lg text-neutral-800'>
        {label}
        {required && (
          <span className='ml-0.5 text-error-600' aria-hidden='true'>
            *
          </span>
        )}
      </p>
      {description && <MarkdownLite text={description} className='type-label-sm text-fg-muted' />}
    </div>
  );
}

export function QuestionFillView({
  q,
  ghost,
  disabled,
  value,
  values,
  onChange,
  onToggle,
}: {
  q: ApplicationQuestion;
  ghost?: boolean;
  disabled?: boolean;
  value?: string;
  values?: string[];
  onChange?: (value: string) => void;
  onToggle?: (option: string) => void;
}) {
  const label = q.label.trim() || '(질문을 입력하세요)';
  const options = (q.options ?? []).filter(Boolean);
  const fallback = options.length ? options : ghost ? ['옵션 1'] : ['(선택지를 입력하세요)'];
  const locked = Boolean(ghost || disabled);

  if (q.type === 'textarea') {
    return (
      <div className='flex flex-col gap-1.5'>
        {!ghost && <QuestionLabel label={label} required={q.required} description={q.description} />}
        <Textarea
          required={!ghost && q.required}
          disabled={locked}
          rows={3}
          maxLength={TEXTAREA_ANSWER_MAX}
          value={ghost ? '' : value}
          onChange={ghost ? undefined : (ev) => onChange?.(ev.target.value)}
          placeholder={ghost ? '장문형 텍스트' : (q.placeholder ?? '내 답변')}
        />
      </div>
    );
  }

  if (q.type === 'time') {
    return (
      <div className='flex flex-col gap-1.5'>
        {!ghost && <QuestionLabel label={label} required={q.required} description={q.description} />}
        <TimePicker
          aria-label={ghost ? '시각 답 미리보기' : label}
          disabled={locked}
          value={ghost ? '' : (value ?? '')}
          onChange={(next) => onChange?.(next)}
        />
      </div>
    );
  }

  if (q.type === 'select') {
    return (
      <div className='flex flex-col gap-1.5'>
        {!ghost && <QuestionLabel label={label} required={q.required} description={q.description} />}
        <Select
          required={!ghost && q.required}
          disabled={locked}
          value={ghost ? '' : (value ?? '')}
          onChange={ghost ? undefined : (ev) => onChange?.(ev.target.value)}
        >
          <option value=''>선택하세요</option>
          {fallback.map((o, i) => (
            <option key={`${o}-${i}`} value={o}>
              {o}
            </option>
          ))}
        </Select>
      </div>
    );
  }

  if (q.type === 'radio') {
    return (
      <div className='flex flex-col gap-1.5'>
        {!ghost && <QuestionLabel label={label} required={q.required} description={q.description} />}
        <div className='flex flex-col gap-2'>
          {fallback.map((o, i) => (
            <label
              key={`${o}-${i}`}
              className={`inline-flex items-center gap-2 ${locked ? 'cursor-not-allowed' : 'cursor-pointer'}`}
            >
              <input
                // ui-native: 신청 폼 객관식 — 구글 폼 모양을 그대로 따른 설문 라디오
                type='radio'
                name={q.id}
                disabled={locked}
                checked={!ghost && value === o}
                onChange={() => onChange?.(o)}
                className='h-4 w-4 shrink-0 border-border accent-(--color-brand)'
              />
              <span className='type-body-sm text-neutral-800'>{o}</span>
            </label>
          ))}
          {q.allowOther && (
            <label className={`inline-flex items-center gap-2 ${locked ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
              <input
                // ui-native: 신청 폼 「기타」 라디오 — 구글 폼 모양을 그대로 따른 설문 라디오
                type='radio'
                name={q.id}
                disabled={locked}
                className='h-4 w-4 shrink-0 border-border accent-(--color-brand)'
              />
              <span className='type-body-sm text-neutral-800'>기타</span>
              <input
                // ui-native: 신청 폼 「기타」 답 — 선택지 줄 안의 밑줄 칸
                disabled={locked}
                maxLength={OTHER_ANSWER_MAX}
                className='h-8 min-w-0 flex-1 border-0 border-b border-border bg-transparent px-1 type-body-sm'
              />
            </label>
          )}
        </div>
      </div>
    );
  }

  if (q.type === 'checkbox') {
    return (
      <div className='flex flex-col gap-1.5'>
        {!ghost && <QuestionLabel label={label} required={q.required} description={q.description} />}
        <div className='flex flex-col gap-2'>
          {fallback.map((o, i) => (
            <Checkbox
              key={`${o}-${i}`}
              label={o}
              disabled={locked}
              checked={!ghost && (values ?? []).includes(o)}
              onChange={() => onToggle?.(o)}
            />
          ))}
          {q.allowOther && <Checkbox label='기타' disabled={locked} />}
        </div>
      </div>
    );
  }

  return (
    <div className='flex flex-col gap-1.5'>
      {!ghost && <QuestionLabel label={label} required={q.required} description={q.description} />}
      <Input
        required={!ghost && q.required}
        disabled={locked}
        maxLength={TEXT_ANSWER_MAX}
        value={ghost ? '' : (value ?? '')}
        onChange={ghost ? undefined : (ev) => onChange?.(ev.target.value)}
        placeholder={ghost ? '단답형 텍스트' : (q.placeholder ?? '내 답변')}
      />
    </div>
  );
}
