import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { MarkdownLite } from './ApplicationFormUi';

describe('MarkdownLite', () => {
  it('빈 줄은 줄바꿈 하나로 남겨 문단이 붙지 않는다 — 제목 · 굵게는 마크다운으로', () => {
    const { container } = render(<MarkdownLite text={'첫 문단\n\n## 소제목\n**중요**\n일반'} />);
    const tags = [...container.firstElementChild!.children].map((el) => el.tagName);
    expect(tags).toEqual(['P', 'BR', 'H2', 'P', 'P']);
    expect(container.querySelector('h2')?.textContent).toBe('소제목');
    expect(container.querySelector('strong')?.textContent).toBe('중요');
  });
});

describe('MarkdownLite 문단과 목록', () => {
  const tags = (text: string) => {
    const { container } = render(<MarkdownLite text={text} />);
    return [...container.firstElementChild!.children].map((el) => el.tagName);
  };

  it('문단과 목록 사이의 빈 줄은 남기지 않는다', () => {
    expect(tags('소개\n\n- 목표\n- 대상\n\n\n마무리')).toEqual(['P', 'UL', 'P']);
    expect(tags('소개\n\n1. 첫째\n\n마무리')).toEqual(['P', 'OL', 'P']);
  });

  it('문단끼리 · 제목 앞의 빈 줄은 남긴다', () => {
    expect(tags('첫 문단\n\n둘째 문단')).toEqual(['P', 'BR', 'P']);
    expect(tags('- 목표\n\n## 소제목')).toEqual(['UL', 'BR', 'H2']);
  });
});

describe('MarkdownLite 링크', () => {
  const hrefs = (text: string) => {
    const { container } = render(<MarkdownLite text={text} />);
    return [...container.querySelectorAll('a')].map((a) => a.getAttribute('href'));
  };

  it('맨 URL 은 링크가 되고 새 탭으로 연다', () => {
    const { container } = render(<MarkdownLite text='자료: https://example.com/a_b_c?x=1&y=2 참고' />);
    const link = container.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('https://example.com/a_b_c?x=1&y=2');
    expect(link.textContent).toBe('https://example.com/a_b_c?x=1&y=2');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noreferrer noopener');
    expect(container.textContent).toBe('자료: https://example.com/a_b_c?x=1&y=2 참고');
  });

  it('문장 부호 · 닫는 괄호 · 붙은 조사는 링크에 넣지 않는다', () => {
    expect(hrefs('(https://example.com/a). https://example.com에서, https://example.com/b!')).toEqual([
      'https://example.com/a',
      'https://example.com',
      'https://example.com/b',
    ]);
  });

  it('주소 안의 괄호와 한글 경로는 남긴다', () => {
    expect(hrefs('https://en.wikipedia.org/wiki/A_(b) https://ko.wikipedia.org/wiki/스터디')).toEqual([
      'https://en.wikipedia.org/wiki/A_(b)',
      'https://ko.wikipedia.org/wiki/스터디',
    ]);
  });

  it('굵게 안의 주소 · 마크다운 링크도 링크가 된다', () => {
    expect(hrefs('**https://example.com** **[문서](https://example.com/doc)**')).toEqual([
      'https://example.com',
      'https://example.com/doc',
    ]);
  });

  it('앞 단어의 밑줄이 뒤 주소를 끊지 않는다', () => {
    expect(hrefs('snake_case 자료 https://example.com/a_b')).toEqual(['https://example.com/a_b']);
  });

  it('코드 안의 주소와 http(s) 가 아닌 스킴은 링크로 만들지 않는다', () => {
    expect(
      hrefs('`https://example.com` javascript:alert(1) data:text/html,x [x](javascript:alert(1)) ftp://example.com'),
    ).toEqual([]);
  });

  it('영문 뒤에 한글 낱말이 이어지는 경로는 그대로 링크다', () => {
    expect(
      hrefs('https://ko.wikipedia.org/wiki/GPT모델 https://ko.wikipedia.org/wiki/AI평가 https://example.com/v2안내'),
    ).toEqual([
      'https://ko.wikipedia.org/wiki/GPT모델',
      'https://ko.wikipedia.org/wiki/AI평가',
      'https://example.com/v2안내',
    ]);
  });

  it('경로 뒤에 붙은 조사는 뺀다', () => {
    expect(
      hrefs(
        'https://example.com/a에서 https://example.com/b를 https://example.com/c으로 https://example.com/d에서는 ' +
          'https://example.com/e입니다 https://example.com/GPT모델에서 https://example.com/f에 https://example.com/g에도',
      ),
    ).toEqual([
      'https://example.com/a',
      'https://example.com/b',
      'https://example.com/c',
      'https://example.com/d',
      'https://example.com/e',
      'https://example.com/GPT모델',
      'https://example.com/f',
      'https://example.com/g',
    ]);
  });

  it.each(['에서만', '에서의', '이라는', '인데', '참고하세요'])(
    '경로 뒤에 붙은 「%s」 는 링크에 넣지 않는다',
    (tail) => {
      expect(hrefs(`https://example.com/a${tail} https://example.com/GPT모델${tail}`)).toEqual([
        'https://example.com/a',
        'https://example.com/GPT모델',
      ]);
    },
  );

  it('조사 글자로 시작하는 낱말은 경로로 남긴다', () => {
    expect(hrefs('https://example.com/AI가이드 https://example.com/AI도구')).toEqual([
      'https://example.com/AI가이드',
      'https://example.com/AI도구',
    ]);
  });
});
