'use client';

import { isValidElement, type ReactNode } from 'react';

import type { ApplicationQuestion, Locale } from '@studyclub/types';
import { Checkbox, Input, Select, Textarea, TimePicker } from '@studyclub/ui';

import { OTHER_ANSWER_MAX, TEXT_ANSWER_MAX, TEXTAREA_ANSWER_MAX } from '@/features/applications/schema';

export function formCardClass() {
  return 'rounded-xl border border-border bg-surface px-6 py-5';
}

// 경로 뒤에서는 낱말(`GPT모델` · `AI평가`)과 조사 · 어미를 가려야 한다. 붙은 한글이 조사 · 어미로 시작하면 통째로,
// 낱말 뒤에 붙었으면 그 꼬리만 뗀다. 한 글자 조사는 붙은 한글이 그것뿐일 때만 뗀다. 규칙만으로 다 가를 수는 없다
const PARTICLE_START =
  /^(에서|에게|에는|에도|으로|로는|로도|부터|까지|처럼|입니다|이에요|예요|이라|인데|인지|이며|이고|이랑|참고|참조|확인|보세요|를)/;
const PARTICLE_SUFFIX =
  /(에서|에게|에는|에도|로는|로도|으로|부터|까지|처럼|입니다|이에요|예요|이라는|이라고|인데|인지|참고하세요|참고|를|을)(?:만|의|도|는|요)*$/;
const PARTICLE_ONLY = /^(?:에|로|은|는|이|가|의|와|과|도|만|나|랑|이나|이랑|보다|이고|이며)+$/;

function trimParticle(url: string): string {
  // `/`·`=` 등 바로 뒤에서 시작하는 한글은 경로라 남긴다
  const run = /(?<=[^가-힣/=\-_#?&])[가-힣]+$/.exec(url)?.[0];
  if (!run) return url;
  // 도메인만 있는 주소에는 한글 경로가 올 수 없다
  const hostOnly = /^https?:\/\/[^/?#]+$/i.test(url);
  if (hostOnly || PARTICLE_ONLY.test(run) || PARTICLE_START.test(run)) return url.slice(0, -run.length);
  return url.replace(PARTICLE_SUFFIX, '');
}

/** 맨 URL 뒤에 붙은 문장 부호 · 짝 없는 닫는 괄호 · 조사를 떼어 낸다 */
function trimUrl(raw: string): string {
  let url = raw;
  for (;;) {
    let next = trimParticle(url.replace(/[.,;:!?\]}]+$/, ''));
    if (next.endsWith(')') && next.split(')').length > next.split('(').length) next = next.slice(0, -1);
    if (next === url) return url;
    url = next;
  }
}

function externalLink(key: string, href: string, label: string) {
  return (
    <a
      key={key}
      href={href}
      target='_blank'
      rel='noreferrer noopener'
      className='break-all text-brand underline underline-offset-2'
    >
      {label}
    </a>
  );
}

function formatInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const regex =
    /!\[([^\]]*)\]\(([^)]+)\)|\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|__([^_]+)__|~~([^~]+)~~|\*([^*]+)\*|(?<![A-Za-z0-9])_([^_]+)_(?![A-Za-z0-9])|(https?:\/\/[^\s<>"'`]+)/g;
  let last = 0;
  let i = 0;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text))) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    const key = `${keyPrefix}-${i++}`;
    if (m[1] !== undefined) {
      // eslint-disable-next-line @next/next/no-img-element
      nodes.push(<img key={key} src={m[2]} alt={m[1]} className='my-1 max-w-full rounded-control' />);
    } else if (m[3] !== undefined) {
      const href = m[4].trim();
      const isSafe = /^https?:\/\//i.test(href) || href.startsWith('/');
      if (isSafe) {
        nodes.push(externalLink(key, href, m[3]));
      } else {
        nodes.push(<span key={key}>{m[3]}</span>);
      }
    } else if (m[5] !== undefined) {
      nodes.push(
        <code key={key} className='rounded-xs bg-surface-2 px-1 py-0.5 font-mono type-label-sm'>
          {m[5]}
        </code>,
      );
    } else if (m[6] !== undefined || m[7] !== undefined) {
      nodes.push(<strong key={key}>{formatInline(m[6] ?? m[7], key)}</strong>);
    } else if (m[8] !== undefined) {
      nodes.push(<del key={key}>{formatInline(m[8], key)}</del>);
    } else if (m[9] !== undefined || m[10] !== undefined) {
      nodes.push(<em key={key}>{formatInline(m[9] ?? m[10], key)}</em>);
    } else {
      const url = trimUrl(m[11]);
      nodes.push(externalLink(key, url, url), m[11].slice(url.length));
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
 * 운영자가 쓴 마크다운 — 스터디 소개 · 신청 폼 설명 · 질문 설명. 줄마다 한 덩이로 그린다.
 * 빈 줄은 `<br>` 한 줄로 남긴다(문단과 목록 사이는 빼고) — 빈 줄로 문단을 나눈 글이 붙어 보이지 않게.
 */
export function MarkdownLite({ text, className }: { text: string; className?: string }) {
  const HEADER_CLASS: Record<number, string> = {
    1: 'type-title-md',
    2: 'type-title-md',
    3: 'type-label-lg',
    4: 'type-label-lg',
    5: 'type-label-lg',
    6: 'type-label-sm',
  };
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
  flushList('list-end');
  return <div className={className}>{dropListGaps(blocks)}</div>;
}

export function FormHeaderCard({ title, summary }: { title: string; summary?: string }) {
  return (
    <section className={`relative ${formCardClass()} border-t-4 border-t-brand`}>
      <h2 className='type-title-lg text-fg'>{title}</h2>
      {summary && <MarkdownLite text={summary} className='mt-2 type-body-sm text-fg-secondary' />}
    </section>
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
  value,
  values,
  otherChecked,
  otherValue,
  invalid,
  locale,
  onChange,
  onToggle,
  onOtherToggle,
  onOtherChange,
}: {
  q: ApplicationQuestion;
  value?: string;
  values?: string[];
  otherChecked?: boolean;
  otherValue?: string;
  invalid?: boolean;
  locale?: Locale;
  onChange?: (value: string) => void;
  onToggle?: (option: string) => void;
  onOtherToggle?: (checked: boolean) => void;
  onOtherChange?: (value: string) => void;
}) {
  const label = q.label.trim() || '(질문을 입력하세요)';
  const options = (q.options ?? []).filter(Boolean);

  if (q.type === 'textarea') {
    return (
      <div className='flex flex-col gap-1.5'>
        <QuestionLabel label={label} required={q.required} description={q.description} />
        <Textarea
          required={q.required}
          aria-label={label}
          aria-invalid={invalid ? 'true' : undefined}
          rows={3}
          maxLength={TEXTAREA_ANSWER_MAX}
          value={value}
          onChange={(ev) => onChange?.(ev.target.value)}
          placeholder={q.placeholder ?? '내 답변'}
        />
      </div>
    );
  }

  if (q.type === 'time') {
    return (
      <div className='flex flex-col gap-1.5'>
        <QuestionLabel label={label} required={q.required} description={q.description} />
        <TimePicker
          required={q.required}
          aria-label={label}
          aria-invalid={invalid ? 'true' : undefined}
          locale={locale}
          value={value ?? ''}
          onChange={(next) => onChange?.(next)}
        />
      </div>
    );
  }

  if (q.type === 'select') {
    return (
      <div className='flex flex-col gap-1.5'>
        <QuestionLabel label={label} required={q.required} description={q.description} />
        <Select
          required={q.required}
          aria-label={label}
          aria-invalid={invalid ? 'true' : undefined}
          value={value ?? ''}
          onChange={(ev) => onChange?.(ev.target.value)}
        >
          <option value=''>선택하세요</option>
          {options.map((o, i) => (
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
        <QuestionLabel label={label} required={q.required} description={q.description} />
        <div className='flex flex-col gap-2'>
          {options.map((o, i) => (
            <label key={`${o}-${i}`} className='inline-flex cursor-pointer items-center gap-2'>
              <input
                // ui-native: 신청 폼 객관식 — 구글 폼 모양을 그대로 따른 설문 라디오
                type='radio'
                name={q.id}
                aria-invalid={invalid ? 'true' : undefined}
                checked={!otherChecked && value === o}
                onChange={() => {
                  onOtherToggle?.(false);
                  onChange?.(o);
                }}
                className='h-4 w-4 shrink-0 border-border-strong accent-(--color-brand)'
              />
              <span className='type-body-sm text-neutral-800'>{o}</span>
            </label>
          ))}
          {q.allowOther && (
            <div className='inline-flex items-center gap-2'>
              <label className='inline-flex cursor-pointer items-center gap-2'>
                <input
                  // ui-native: 신청 폼 「기타」 라디오 — 구글 폼 모양을 그대로 따른 설문 라디오
                  type='radio'
                  name={q.id}
                  aria-invalid={invalid ? 'true' : undefined}
                  checked={Boolean(otherChecked)}
                  onChange={() => {
                    onOtherToggle?.(true);
                  }}
                  className='h-4 w-4 shrink-0 border-border-strong accent-(--color-brand)'
                />
                <span className='type-body-sm text-neutral-800'>기타</span>
              </label>
              <input
                // ui-native: 신청 폼 「기타」 답 — 선택지 줄 안의 밑줄 칸
                maxLength={OTHER_ANSWER_MAX}
                value={otherValue ?? ''}
                aria-invalid={invalid && otherChecked ? 'true' : undefined}
                placeholder='내용을 입력해 주세요'
                onChange={(ev) => {
                  onOtherToggle?.(true);
                  onOtherChange?.(ev.target.value);
                }}
                className='h-8 min-w-0 flex-1 border-0 border-b border-border bg-transparent px-1 type-body-md focus:border-brand focus:outline-none'
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  if (q.type === 'checkbox') {
    return (
      <div className='flex flex-col gap-1.5'>
        <QuestionLabel label={label} required={q.required} description={q.description} />
        <div className='flex flex-col gap-2'>
          {options.map((o, i) => (
            <Checkbox key={`${o}-${i}`} label={o} checked={(values ?? []).includes(o)} onChange={() => onToggle?.(o)} />
          ))}
          {q.allowOther && (
            <div className='flex items-center gap-2'>
              <Checkbox
                label='기타'
                checked={Boolean(otherChecked)}
                onChange={(e) => onOtherToggle?.(e.target.checked)}
              />
              <input
                // ui-native: 신청 폼 「기타」 답 — 선택지 줄 안의 밑줄 칸
                maxLength={OTHER_ANSWER_MAX}
                value={otherValue ?? ''}
                aria-invalid={invalid && otherChecked ? 'true' : undefined}
                placeholder='내용을 입력해 주세요'
                disabled={!otherChecked}
                onChange={(ev) => onOtherChange?.(ev.target.value)}
                className={`h-8 min-w-0 flex-1 border-0 border-b border-border bg-transparent px-1 type-body-md focus:border-brand focus:outline-none ${!otherChecked ? 'cursor-not-allowed opacity-40' : ''}`}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className='flex flex-col gap-1.5'>
      <QuestionLabel label={label} required={q.required} description={q.description} />
      <Input
        required={q.required}
        aria-label={label}
        aria-invalid={invalid ? 'true' : undefined}
        maxLength={TEXT_ANSWER_MAX}
        value={value ?? ''}
        onChange={(ev) => onChange?.(ev.target.value)}
        placeholder={q.placeholder ?? '내 답변'}
      />
    </div>
  );
}
