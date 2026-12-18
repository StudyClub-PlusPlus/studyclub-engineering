import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';

const root = path.resolve(import.meta.dirname, '../../../..');
const base = process.env.NOTIFICATION_PREVIEW_BASE ?? 'http://localhost:4704';
const inbox = `${base}/proto/core/ko/my/notifications`;
const key = 'sc_notifications_v8_-1001';
const eventKey = 'studyclub-event-preview-v1';
const screens = path.join(root, '01-planning/stories/crew-read-notifications/screens');
const manifest = JSON.parse(await readFile(path.join(screens, 'shots.json'), 'utf8'));
const browser = await chromium.launch({ headless: true, executablePath: process.env.CAPTURE_CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
await context.addInitScript(() => {
  if (!localStorage.getItem('sc_user')) localStorage.setItem('sc_user', JSON.stringify({ id: -1001, email: 'crew@example.com', nickname: '예시 크루', role: 'MEMBER', picture: null, realName: '서준호', jobTitle: 'SWE', countryCode: 'KR', city: 'Seoul', onboardingCompletedAt: '2026-01-01T00:00:00Z' }));
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const stored = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
const markAll = page.getByRole('button', { name: '모두 읽음', exact: true });
async function ready() {
  await page.getByRole('heading', { name: '내 알림함', exact: true }).waitFor();
  await markAll.waitFor();
}
async function shot(name) {
  assert.ok(manifest.shots.some((item) => item.name === name), `캡처 목록에 ${name} 포함`);
  await page.addStyleTag({ content: 'nextjs-portal,button[title="MSW 설정"],button[title="설명 켜기/끄기 (A)"]{display:none!important}' });
  await page.screenshot({ path: path.join(screens, `${name}.jpg`), type: 'jpeg', quality: 78 });
}
async function setRows(rows) {
  await page.evaluate(({ k, rows }) => {
    localStorage.setItem(k, JSON.stringify(rows));
    sessionStorage.removeItem('sc_notification_inbox_v1_-1001_ko');
  }, { k: key, rows });
  await page.reload({ waitUntil: 'networkidle' });
  await ready();
}
try {
  await mkdir(screens, { recursive: true });
  await page.goto(inbox, { waitUntil: 'networkidle' });
  await ready();
  const initial = await stored();
  assert.equal(initial.length, 39);
  const filters = page.getByRole('combobox', { name: '알림 종류' });
  const management = filters.locator('option[value="management"]');
  assert.deepEqual(await filters.locator('option').allTextContents(), ['전체 종류', '스터디', '행사', '문의', '계정']);
  assert.equal(await page.locator('#mark-all-help').count(), 0, '대상 안내 문장 없음');
  await shot('inbox');
  async function setSession(patch) {
    await page.evaluate((patch) => {
      localStorage.setItem('sc_user', JSON.stringify({ ...JSON.parse(localStorage.getItem('sc_user')), ...patch }));
      window.dispatchEvent(new Event('sc-session-change'));
    }, patch);
  }
  await setSession({ role: 'ADMIN' });
  await management.waitFor({ state: 'attached' });
  assert.deepEqual(await filters.locator('option').allTextContents(), ['전체 종류', '스터디', '행사', '문의', '계정', '스터디 운영']);
  await filters.selectOption('management');
  await page.getByRole('link').filter({ hasText: '담당 스터디에 새 신청이 도착했어요.' }).waitFor();
  await shot('captain-filter');
  await setSession({ role: 'MEMBER' });
  await management.waitFor({ state: 'detached' });
  assert.equal(await filters.inputValue(), 'all', '캡틴 권한 해제 시 전체 종류로 복귀');
  assert.equal(await page.getByRole('link').filter({ hasText: '담당 스터디에 새 신청이 도착했어요.' }).count(), 0);
  assert.deepEqual(await stored(), initial, '권한 변경 시 저장 이력 유지');

  // 다른 탭의 변경 이벤트보다 저장 직전 검사가 먼저 실행되는 순서를 재현한다.
  async function changeSessionDuringSave(patch) {
    await markAll.evaluate((button, patch) => {
      button.click();
      localStorage.setItem('sc_user', JSON.stringify({ ...JSON.parse(localStorage.getItem('sc_user')), ...patch }));
    }, patch);
  }
  const unreadManagement = initial.map((row) => row.kind === 'management' ? { ...row, readAt: null } : row);
  await setRows(unreadManagement);
  await setSession({ role: 'ADMIN' });
  await management.waitFor({ state: 'attached' });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForFunction(() => window.scrollY > 0 && document.querySelectorAll('[data-anno="inbox:4"] [data-notification-id]').length === 39);
  await changeSessionDuringSave({ role: 'MEMBER' });
  await management.waitFor({ state: 'detached' });
  await page.waitForFunction(() => window.scrollY === 0 && document.querySelectorAll('[data-anno="inbox:4"] [data-notification-id]').length === 20);
  assert.deepEqual(await stored(), unreadManagement, '저장 직전 권한 해제 시 기존 요청 취소');
  await markAll.click();
  await page.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).filter((row) => row.kind !== 'management').every((row) => row.readAt), key);
  assert.equal((await stored()).find((row) => row.kind === 'management').readAt, null, '일반 회원으로 다시 누르면 운영 알림은 읽지 않음');

  await setRows(initial);
  await changeSessionDuringSave({ id: -1002 });
  await page.getByText('0개의 알림', { exact: true }).waitFor();
  assert.deepEqual(await stored(), initial, '저장 직전 계정 전환 시 이전 계정의 읽음 상태 보존');
  await setSession({ id: -1001 });
  await page.getByText('38개의 알림', { exact: true }).waitFor();
  await filters.selectOption('study');
  const studyCount = initial.filter((row) => ['notice', 'participation', 'schedule'].includes(row.kind)).length;
  assert.ok((await page.locator('[aria-live="polite"]').allTextContents()).some((text) => text.includes(`${studyCount}개의 알림`)));
  await shot('study-filter');
  for (const id of ['kickoff-added', 'kickoff-rescheduled', 'kickoff-attendance', 'club-completed']) {
    await page.locator(`[data-notification-id="notification-scenario-${id}"]`).waitFor();
  }
  await page.getByRole('link', { name: /WeeklyX 2026년 8월 기수를 완주했어요. 내 스터디룸에서 참여 기록을 확인해 주세요\./ }).waitFor();
  async function tryOffline() {
    const before = await stored();
    await context.setOffline(true);
    try {
      await page.waitForFunction(() => !navigator.onLine);
      await markAll.click();
      await page.getByRole('alert').filter({ hasText: '인터넷 연결을 확인한 후 다시 시도해 주세요.' }).waitFor();
      assert.deepEqual(await stored(), before, '오프라인이면 읽음 상태 그대로');
    } finally {
      await context.setOffline(false);
    }
    await page.waitForFunction(() => navigator.onLine);
    assert.deepEqual(await stored(), before, '재연결해도 모두 읽음을 자동 실행하지 않는다');
  }
  await tryOffline();
  await shot('offline');

  await page.evaluate(() => {
    window.originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(k, value) { if (k.startsWith('sc_notifications_')) throw new Error('테스트 저장 실패'); return window.originalSetItem.call(this, k, value); };
  });
  await markAll.click();
  await page.getByRole('alert').filter({ hasText: '읽음 상태를 저장하지 못했어요' }).waitFor();
  assert.deepEqual(await stored(), initial, '저장 실패 시 읽음 상태 유지');
  await shot('bulk-error');
  await page.evaluate(({ k }) => {
    Storage.prototype.setItem = window.originalSetItem;
    const rows = JSON.parse(localStorage.getItem(k));
    rows.push({ ...rows[0], id: 'ui-test-new-arrival', createdAt: new Date().toISOString(), readAt: null });
    localStorage.setItem(k, JSON.stringify(rows));
    window.dispatchEvent(new StorageEvent('storage', { key: k }));
  }, { k: key });
  await tryOffline();
  await markAll.click();
  await page.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).filter((row) => !row.readAt).length === 1, key);
  assert.equal((await stored()).find((row) => row.id === 'ui-test-new-arrival').readAt, null, '저장 실패 후 오프라인 재시도를 거쳐도 새 알림 제외');
  assert.ok((await stored()).filter((row) => row.id !== 'ui-test-new-arrival').every((row) => row.readAt), '스터디 필터에서도 모든 종류를 읽음 처리');
  await markAll.click();
  await page.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).every((row) => row.readAt), key);
  assert.equal(await markAll.isDisabled(), true);
  await filters.selectOption('all');
  await shot('all-read');
  assert.equal((await stored()).length, 40, '모두 읽음은 삭제하지 않음');
  await page.reload({ waitUntil: 'networkidle' });
  await ready();
  assert.ok((await stored()).every((row) => row.readAt), '새로고침 후 모두 읽음 유지');

  await setRows(initial);
  await filters.selectOption('event');
  await page.getByRole('link').filter({ hasText: '주말 공원 산책' }).click();
  await page.waitForURL('**/events/preview-event-notification-cancelled-no-mail?notification=notification-scenario-event-cancelled-no-mail');
  await page.getByText('행사 취소', { exact: true }).first().waitFor();
  await shot('cancellation-before-mail');
  assert.equal((await stored()).find((row) => row.id === 'notification-scenario-event-cancelled-no-mail').eventMailId, undefined);
  await page.goto(inbox, { waitUntil: 'networkidle' });
  await ready();
  const workspace = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), eventKey);
  await page.evaluate(({ k, e }) => {
    const workspace = JSON.parse(localStorage.getItem(e));
    workspace.mails = workspace.mails.filter((mail) => mail.audience !== 'CANCELLED_ACTIVE');
    localStorage.setItem(e, JSON.stringify(workspace));
    const rows = JSON.parse(localStorage.getItem(k)).map((row) => {
      if (!row.eventCancellation) return row;
      const rest = { ...row };
      delete rest.eventMail;
      delete rest.eventMailId;
      return { ...rest, readAt: null };
    });
    localStorage.setItem(k, JSON.stringify(rows));
  }, { k: key, e: eventKey });
  await page.reload({ waitUntil: 'networkidle' });
  await ready();
  await filters.selectOption('event');
  const cancelLink = page.getByRole('link').filter({ hasText: '베이 지역 피크닉' });
  await cancelLink.click();
  await page.waitForURL('**/events/preview-event-cancelled?notification=notification-example-18');
  await page.getByText('행사 취소', { exact: true }).first().waitFor();
  const before = (await stored()).find((row) => row.id === 'notification-example-18');
  assert.ok(before.readAt, '메일 전 정상 행사 상세를 열면 읽음');
  await page.evaluate(({ k, workspace }) => localStorage.setItem(k, JSON.stringify(workspace)), { k: eventKey, workspace });
  await page.goto(inbox, { waitUntil: 'networkidle' });
  await ready();
  await filters.selectOption('event');
  const after = (await stored()).find((row) => row.id === 'notification-example-18');
  assert.equal(after.createdAt, before.createdAt);
  assert.equal(after.readAt, before.readAt);
  assert.equal((await stored()).length, 39);
  await page.getByRole('button').filter({ hasText: '행사가 취소되었어요. 취소 안내를 확인해 주세요.' }).click();
  await page.getByRole('dialog').waitFor();
  await page.frameLocator('iframe[title="안내 메일 본문"]').getByText(/우천 예보로 행사를 취소/).waitFor();
  assert.equal(page.url(), inbox, '취소메일 연결 후에는 목록에서 팝업');
  await shot('cancellation-mail');
  await page.keyboard.press('Escape');
  assert.equal(await filters.inputValue(), 'event');

  await setRows(initial);
  await filters.selectOption('event');
  await page.getByRole('button').filter({ hasText: '행사 안내가 도착했어요.' }).click();
  await page.frameLocator('iframe[title="안내 메일 본문"]').getByText('https://example.com/?event=pytorch-workshop', { exact: true }).waitFor();
  await shot('event-mail-own-recipient');
  await page.keyboard.press('Escape');
  await page.evaluate(({ e }) => {
    const workspace = JSON.parse(localStorage.getItem(e));
    workspace.mails = workspace.mails.map((mail) => ({ ...mail, deliveries: [] }));
    localStorage.setItem(e, JSON.stringify(workspace));
  }, { e: eventKey });
  await setRows(initial.map((row) => {
    if (row.id !== 'notification-example-2') return row;
    const rest = { ...row, readAt: null };
    delete rest.eventMail;
    return rest;
  }));
  await filters.selectOption('event');
  await page.getByRole('button').filter({ hasText: '행사 안내가 도착했어요.' }).click();
  await page.getByRole('status').filter({ hasText: '안내 메일을 불러올 수 없어요.' }).waitFor();
  assert.equal((await stored()).find((row) => row.id === 'notification-example-2').readAt, null, '본인 원문 조회 실패는 미읽음 유지');
  await shot('event-mail-own-missing');
  await page.keyboard.press('Escape');
  await page.evaluate(({ e, workspace }) => localStorage.setItem(e, JSON.stringify(workspace)), { e: eventKey, workspace });

  const now = Date.now();
  const expired = { ...initial[0], id: 'ui-test-expired', createdAt: new Date(now - 90 * 86400000).toISOString(), readAt: null };
  await setRows([...initial, expired]);
  assert.ok((await stored()).some((row) => row.id === expired.id), '90일 경과 데이터는 저장 유지');
  assert.ok((await page.locator('[aria-live="polite"]').allTextContents()).some((text) => text.includes('38개의 알림')), '90일 경과·운영 알림은 일반 회원 목록 개수에서 제외');
  await markAll.click();
  await page.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).filter((row) => !row.readAt).length === 1, key);
  assert.equal((await stored()).find((row) => row.id === expired.id).readAt, null);
  assert.equal(await markAll.isDisabled(), true, '만료 미읽음은 버튼·배지에서 제외');

  await setRows(initial);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await markAll.isVisible());
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, '모바일 가로 넘침 없음');
  await shot('mobile');
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const [name, target, heading] of [
    ['event-unavailable', '/events/preview-event-removed?notification=notification-scenario-event-unavailable', '행사 정보를 열 수 없어요'],
    ['study-unavailable', '/my/joined/999999/schedule?notification=notification-scenario-study-unavailable', '스터디 일정을 열 수 없어요'],
  ]) {
    await page.goto(`${base}/proto/core/ko${target}`, { waitUntil: 'networkidle' });
    await page.getByText(heading, { exact: true }).waitFor();
    assert.equal(await page.getByText('알림함으로 돌아가 다른 소식을 확인해 보세요.').count(), 0);
    await shot(name);
  }
  const pagingRows = Array.from({ length: 45 }, (_, index) => ({
    ...initial.find((row) => row.id === 'notification-scenario-event-cancelled-no-mail'),
    id: `ui-pagination-${index}`, createdAt: new Date(Date.now() - (index + 1) * 60000).toISOString(), readAt: null,
  }));
  await page.goto(inbox, { waitUntil: 'networkidle' });
  await setRows([...pagingRows, ...initial]);
  const rendered = page.locator('[data-anno="inbox:4"] [data-notification-id]');
  assert.equal(await rendered.count(), 20, '첫 페이지는 20개');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForFunction(() => document.querySelectorAll('[data-anno="inbox:4"] [data-notification-id]').length === 40);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForFunction(() => document.querySelectorAll('[data-anno="inbox:4"] [data-notification-id]').length === 60);
  await filters.selectOption('event');
  await page.waitForFunction(() => window.scrollY === 0 && document.querySelectorAll('[data-anno="inbox:4"] [data-notification-id]').length === 20);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForFunction(() => document.querySelectorAll('[data-anno="inbox:4"] [data-notification-id]').length === 40);
  await filters.selectOption('all');
  assert.equal(await rendered.count(), 60, '전체 필터로 복귀하면 이전 범위 재사용');
  await filters.selectOption('event');
  assert.equal(await rendered.count(), 40, '행사 필터도 따로 기억');
  await page.locator('[data-notification-id="ui-pagination-30"] a').click();
  await page.getByRole('heading', { name: '주말 공원 산책', exact: true }).waitFor();
  const savedView = await page.evaluate(() => JSON.parse(sessionStorage.getItem('sc_notification_inbox_v1_-1001_ko')));
  await page.goBack({ waitUntil: 'networkidle' });
  await ready();
  await page.waitForFunction((saved) => {
    const row = [...document.querySelectorAll('[data-notification-id]')].find((row) => row.dataset.notificationId === saved.anchor.id);
    return row && Math.abs(row.getBoundingClientRect().top - saved.anchor.top) < 2;
  }, savedView);
  assert.equal(await filters.inputValue(), 'event', '돌아와도 종류 필터 유지');
  assert.equal(await rendered.count(), 40, '돌아와도 불러온 개수 유지');
  await page.getByRole('tab', { name: /^안 읽음/ }).click();
  assert.equal(await rendered.count(), 20, '처음 보는 읽음 필터 조합은 20개부터 시작');
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  await setRows(initial);
  assert.deepEqual(errors, [], '화면 실행 오류 없음');
  const output = process.env.NOTIFICATION_REVIEW_DIR;
  if (output) {
    await mkdir(output, { recursive: true });
    await writeFile(path.join(output, 'notification-current-cases.json'), JSON.stringify({ rows: initial }, null, 2));
  }
  console.log('✓ 화면: 캡틴 전용 운영·권한 해제·계정 전환·스터디 통합·모두 읽음·오프라인 재시도·새 알림 제외·취소메일 전후·90일·모바일·조회 불가');
} finally { await browser.close(); }
