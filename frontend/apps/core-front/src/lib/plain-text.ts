// 운영자가 쓰는 마크다운(MarkdownLite 가 그리는 문법)을 검색 결과·공유 카드·JSON-LD 에 실을 평문으로 바꾼다.

export function markdownToPlainText(markdown: string): string {
  let inCode = false;
  const lines: string[] = [];
  for (const line of markdown.split('\n')) {
    if (/^```/.test(line)) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    lines.push(
      line
        .replace(/^#{1,6}\s+/, '')
        .replace(/^\s*(?:[-*+]|\d+\.)\s+/, '')
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, '$1$2')
        .replace(/~~([^~]+)~~/g, '$1')
        .replace(/\*([^*]+)\*|_([^_]+)_/g, '$1$2'),
    );
  }
  return lines.join(' ').replace(/\s+/g, ' ').trim();
}

/** 검색 결과에 다 보이는 길이(155자)로 자른 설명. 잘랐으면 말줄임표로 끝낸다 */
export function metaDescription(markdown: string, max = 155): string {
  const text = markdownToPlainText(markdown);
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}
