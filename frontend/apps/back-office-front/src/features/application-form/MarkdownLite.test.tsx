import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { MarkdownLite } from '@/features/application-form/ApplicationFormUi';

describe('MarkdownLite (신청 폼 미리보기)', () => {
  it('빈 줄은 줄바꿈 하나로 남겨 문단이 붙지 않는다 — 사이트와 같은 규칙', () => {
    const { container } = render(<MarkdownLite text={'# 제목\n\n**중요**\n일반텍스트'} />);
    const tags = [...container.firstElementChild!.children].map((el) => el.tagName);
    expect(tags).toEqual(['H1', 'BR', 'P', 'P']);
    expect(container.querySelector('strong')?.textContent).toBe('중요');
  });

  it('문단과 목록 사이의 빈 줄은 남기지 않는다 — 사이트와 같은 규칙', () => {
    const { container } = render(<MarkdownLite text={'소개\n\n- 목표\n\n마무리\n\n끝'} />);
    const tags = [...container.firstElementChild!.children].map((el) => el.tagName);
    expect(tags).toEqual(['P', 'UL', 'P', 'BR', 'P']);
  });

  it('HTML 태그와 javascript 주소는 실행되는 요소가 되지 않는다', () => {
    const { container } = render(
      <MarkdownLite text={'<img src=x onerror=alert(1)><script>alert(1)</script>\n[링크](javascript:alert(1))\n![그림](javascript:alert(1))'} />,
    );
    expect(container.querySelector('script, img')).toBeNull();
    expect(container.querySelector('a')?.getAttribute('href')).toBeNull();
    expect(container.textContent).toContain('<script>');
  });
});
