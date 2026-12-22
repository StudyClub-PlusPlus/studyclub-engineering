import assert from 'node:assert/strict';
import test from 'node:test';

import {
  beginUsersListNavigation,
  rememberUsersListSearch,
  replaceUserDetailTab,
  usersListHref,
} from './users-list-return';

const list = '/proto/console/users';

function setup(t: test.TestContext) {
  let actor = 1;
  const history = {
    state: {} as Record<string, unknown>,
    url: '',
    replaceState(state: Record<string, unknown>, _: string, url?: string) {
      this.state = state;
      if (url) this.url = url;
    },
  };
  const browser = Object.assign(new EventTarget(), {
    location: { pathname: list },
    history,
    localStorage: { getItem: () => JSON.stringify({ id: actor }) },
  });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: browser });
  t.after(() => {
    browser.dispatchEvent(new Event('bo:session-change'));
    Reflect.deleteProperty(globalThis, 'window');
  });
  return {
    open(id: string, search: string) {
      beginUsersListNavigation(id);
      browser.location.pathname = list + '/' + id;
      rememberUsersListSearch(search);
    },
    browser,
    history,
    switchActor: () => {
      actor++;
    },
  };
}

test('이름으로 진입하면 목록 조건을 복원하고 탭 이동 후에도 유지한다', (t) => {
  const { open, history } = setup(t);
  const q = 'role=crew&q=test%40example.com&page=2';
  open('alex', q);
  assert.equal(usersListHref('alex'), list + '?' + q);
  assert.doesNotMatch(JSON.stringify(history.state), /test|example/);
  replaceUserDetailTab('alex', 'tab=events');
  assert.equal(history.url, list + '/alex?tab=events');
  assert.equal(usersListHref('alex'), list + '?' + q);
});

test('김해솔 검색 뒤 같은 탭에서 직접 연 상세는 검색 조건을 이어받지 않는다', (t) => {
  const { open, history } = setup(t);
  const q = new URLSearchParams({ q: '김해솔' }).toString();
  open('haesol', q);
  assert.equal(usersListHref('haesol'), list + '?' + q);
  const first = history.state;
  assert.equal(usersListHref('robin'), list);
  history.state = {};
  assert.equal(usersListHref('robin'), list);
  assert.equal(usersListHref('haesol'), list);
  history.state = first;
  assert.equal(usersListHref('haesol'), list + '?' + q);
});

test('로그아웃하거나 운영자가 바뀌면 이전 검색 조건을 복원하지 않는다', (t) => {
  const { open, browser, switchActor } = setup(t);
  open('robin', 'role=captain');
  assert.equal(usersListHref('robin'), list + '?role=captain');
  switchActor();
  assert.equal(usersListHref('robin'), list);
  open('alex', 'page=2');
  assert.equal(usersListHref('alex'), list + '?page=2');
  browser.dispatchEvent(new Event('bo:session-change'));
  assert.equal(usersListHref('alex'), list);
});

test('같은 회원의 두 진입 이력은 따로 복원되고 세션이 끝나면 모두 지워진다', (t) => {
  const { open, browser, history } = setup(t);
  open('alex', 'page=3&next=https://example.com');
  assert.equal(usersListHref('alex'), list + '?page=3');
  const first = history.state;
  history.state = {};
  open('alex', 'q=alex');
  assert.equal(usersListHref('alex'), list + '?q=alex');
  const second = history.state;
  history.state = first;
  assert.equal(usersListHref('alex'), list + '?page=3');
  browser.dispatchEvent(Object.assign(new Event('storage'), { key: 'bo_user' }));
  assert.equal(usersListHref('alex'), list);
  history.state = second;
  assert.equal(usersListHref('alex'), list);
});

test('링크를 선택해도 실제로 해당 상세로 이동하지 않으면 검색어를 넘기지 않는다', (t) => {
  const { browser, history } = setup(t);
  beginUsersListNavigation('alex');
  browser.location.pathname = '/proto/console/studies';
  rememberUsersListSearch('q=private');
  assert.deepEqual(history.state, {});
  assert.equal(usersListHref('alex'), list);
});
