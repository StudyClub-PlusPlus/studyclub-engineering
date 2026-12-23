import { beforeEach, describe, expect, it } from 'vitest';

import { getVisitorId } from './visitor';

describe('getVisitorId', () => {
  beforeEach(() => {
    document.cookie = 'sc_visitor=; Max-Age=0; path=/';
  });

  it('처음이면 무작위 ID 를 만들어 쿠키에 남기고, 다음부터 같은 값을 쓴다', () => {
    const first = getVisitorId();

    expect(document.cookie).toContain(`sc_visitor=${first}`);
    expect(getVisitorId()).toBe(first);
  });

  it('쿠키 값이 UUID 가 아니면 새로 만든다', () => {
    document.cookie = 'sc_visitor=someone@example.com; path=/';

    expect(getVisitorId()).toMatch(/^[0-9a-f-]{36}$/);
  });
});
