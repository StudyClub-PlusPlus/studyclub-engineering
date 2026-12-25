import { createElement } from 'react';

import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { MarkdownLite } from '../../../../../../packages/ui/src/MarkdownLite';

const render = (text: string) => renderToStaticMarkup(createElement(MarkdownLite, { text }));
const hrefs = (text: string) => [...render(text).matchAll(/href="([^"]*)"/g)].map((m) => m[1]);

test('주소만 적어도 링크가 된다. 문장 부호와 뒤의 조사는 뺀다', () => {
  assert.deepEqual(hrefs('목록: https://example.com/a_b_c.'), ['https://example.com/a_b_c']);
  assert.deepEqual(hrefs('https://example.com에서 확인 (https://example.com/x)'), [
    'https://example.com',
    'https://example.com/x',
  ]);
});

test('마크다운 링크는 한 번만 걸고, 위험한 주소는 링크로 만들지 않는다', () => {
  assert.deepEqual(hrefs('[안내](https://example.com)'), ['https://example.com']);
  assert.deepEqual(hrefs('[누르기](javascript:alert)'), []);
});

test('주소의 한글 경로는 남기고 뒤에 붙은 조사는 뺀다', () => {
  assert.deepEqual(hrefs('https://ko.wikipedia.org/wiki/GPT모델 https://ko.wikipedia.org/wiki/스터디'), [
    'https://ko.wikipedia.org/wiki/GPT모델',
    'https://ko.wikipedia.org/wiki/스터디',
  ]);
  assert.deepEqual(hrefs('https://example.com/a에서 https://example.com/GPT모델에서'), [
    'https://example.com/a',
    'https://example.com/GPT모델',
  ]);
});

test('빈 줄은 줄바꿈 하나로 남긴다', () => {
  assert.match(render('첫 문단\n\n- 목록'), /<\/p><br\/><ul/);
});
