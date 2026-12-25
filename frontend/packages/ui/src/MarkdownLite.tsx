import type { ReactNode } from 'react';

const HEADER_CLASS: Record<number, string> = {
  1: 'type-title-md',
  2: 'type-title-md',
  3: 'type-label-lg',
  4: 'type-label-lg',
  5: 'type-label-lg',
  6: 'type-label-sm',
};

const LINK_CLASS = 'text-brand underline underline-offset-2 [overflow-wrap:anywhere]';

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

function link(href: string, label: string, key: string) {
  return (
    <a key={key} href={href} target='_blank' rel='noreferrer noopener' className={LINK_CLASS}>
      {label}
    </a>
  );
}

/**
 * 인라인 마크다운을 치환한다.
 * 지원: 이미지 · 링크 · 주소만 적은 URL · 인라인 코드 · 굵게 · 취소선 · 기울임.
 */
function formatInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const regex =
    /!\[([^\]]*)\]\(([^)]+)\)|\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|__([^_]+)__|~~([^~]+)~~|\*([^*]+)\*|_([^_]+)_|(https?:\/\/[^\s<>"'`]+)/g;
  let last = 0;
  let i = 0;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text))) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    const key = `${keyPrefix}-${i++}`;
    if (m[1] !== undefined) {
      nodes.push(<img key={key} src={m[2]} alt={m[1]} className='my-1 max-w-full rounded-control' />);
    } else if (m[3] !== undefined) {
      const href = m[4].trim();
      const isSafe = /^https?:\/\//i.test(href) || href.startsWith('/');
      if (isSafe) {
        nodes.push(link(href, m[3], key));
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
      nodes.push(<strong key={key}>{m[6] ?? m[7]}</strong>);
    } else if (m[8] !== undefined) {
      nodes.push(<del key={key}>{m[8]}</del>);
    } else if (m[11] !== undefined) {
      const url = trimUrl(m[11]);
      nodes.push(link(url, url, key), m[11].slice(url.length));
    } else {
      nodes.push(<em key={key}>{m[9] ?? m[10]}</em>);
    }
    last = regex.lastIndex;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

/**
 * 설문·공지 설명용 경량 마크다운 렌더러.
 * 지원: 제목(`#`~`######`) · 굵게/기울임/취소선 · 순서·비순서 목록 · 링크·이미지 · 인라인·펜스 코드.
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
  flushList('list-end');
  return <div className={className}>{blocks}</div>;
}
