import { describe, expect, it } from 'vitest';

import { markdownToPlainText, metaDescription } from './plain-text';

describe('markdownToPlainText', () => {
  it('제목·목록 기호와 강조·링크·코드 표시를 지우고 글자만 남긴다', () => {
    const md = ['# 소개', '1. **굵게** 와 __굵게__', '* *기울임* _기울임_ ~~취소~~', '+ [링크](https://a.b) ![그림](/x.png) `코드`'].join('\n');

    expect(markdownToPlainText(md)).toBe('소개 굵게 와 굵게 기울임 기울임 취소 링크 그림 코드');
  });

  it('코드 블록은 통째로 뺀다', () => {
    expect(markdownToPlainText('앞\n```\nconst a = 1;\n```\n뒤')).toBe('앞 뒤');
  });

  it('빈 줄과 겹친 공백을 한 칸으로 줄인다', () => {
    expect(markdownToPlainText('첫 문단\n\n\n둘째   문단  ')).toBe('첫 문단 둘째 문단');
  });

  it('마크다운이 아닌 별표·밑줄 하나는 그대로 둔다', () => {
    expect(markdownToPlainText('5 * 3 과 snake_case')).toBe('5 * 3 과 snake_case');
  });
});

describe('metaDescription', () => {
  it('155자 이하면 자르지 않는다', () => {
    const text = '가'.repeat(155);
    expect(metaDescription(text)).toBe(text);
  });

  it('넘치면 155자 안에서 말줄임표로 끝낸다', () => {
    const result = metaDescription('가'.repeat(200));
    expect(result).toHaveLength(155);
    expect(result.endsWith('…')).toBe(true);
  });

  it('기호를 지운 뒤의 길이로 판단한다', () => {
    const text = `## ${'가'.repeat(154)}`;
    expect(metaDescription(text)).toBe('가'.repeat(154));
  });
});
