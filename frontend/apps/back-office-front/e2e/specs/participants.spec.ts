import { expect, test, type BrowserContext, type Route } from '@playwright/test';

import { studyDetailFixture } from '../fixtures/study-detail';
// PRD 부분 연결: BO-ST-025-S01/S02, BO-ST-026-S02 (반 편성·저장·이탈 일부)
// 전체 대응표: docs/frontend-development-guide/admin-e2e-prd-map.md

const study = studyDetailFixture({
  id: 20,
  programId: 1,
  programTitle: '백오피스 테스트',
  title: '백엔드 스터디',
  oneLineSummary: '참여자 반 편성',
  description: null,
  category: 'AI_ML',
  studyKind: 'STUDY',
  thumbnailUrl: null,
  status: 'OPEN',
  recruitStatus: 'RECRUITING',
  curriculum: null,
  capacity: 10,
  schedule: null,
  recruitDeadlineAt: null,
  startAt: null,
  endAt: null,
  discordChannelUrl: null,
  driveUrl: null,
});

// 표 맨 위 작업 바의 저장 — 고친 것이 있든 없든 「저장」(POL-0008 「표 맨 위 작업 바」)
const SAVE = /^저장$/;

function participants() {
  return {
    studyId: 20,
    participantCount: 3,
    recruitmentCapacity: 10,
    // 담당 캡틴(44faf092 에서 응답에 더해짐) — 이 시험은 반 편성만 보므로 지정 전으로 둔다
    ownerCaptain: null,
    captainCandidates: [],
    groups: [
      { groupId: 1, name: '기본반', isDefault: true, canDelete: false },
      { groupId: 2, name: '목요일반', isDefault: false, canDelete: false },
      { groupId: 3, name: '금요일반', isDefault: false, canDelete: true },
    ],
    participants: [
      {
        participantId: 41,
        accountId: 1,
        nickname: '김크루',
        discordNickname: 'crew/서울',
        email: 'crew@example.com',
        timeZone: 'Asia/Seoul',
        availableDays: ['mon', 'thu'],
        groupId: 1,
        participantRole: 'MEMBER',
        status: 'ACTIVE',
        captain: false,
        joinedAt: '2026-10-01T00:00:00Z',
      },
      {
        participantId: 42,
        accountId: 2,
        nickname: '이네비',
        discordNickname: 'navigator/미국',
        email: 'navigator@example.com',
        timeZone: 'America/New_York',
        availableDays: ['mon'],
        groupId: 1,
        participantRole: 'LEADER',
        status: 'ACTIVE',
        captain: false,
        joinedAt: '2026-10-01T00:00:00Z',
      },
      {
        participantId: 43,
        accountId: 3,
        nickname: '박캡틴',
        discordNickname: null,
        email: 'captain@example.com',
        timeZone: 'Asia/Seoul',
        availableDays: [] as string[],
        groupId: 2,
        participantRole: 'MEMBER',
        status: 'ACTIVE',
        captain: true,
        joinedAt: '2026-10-01T00:00:00Z',
      },
    ],
  };
}

test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: 'bo_access_token', value: 'test-only', url: baseURL! }]);
  await context.addInitScript(() =>
    localStorage.setItem(
      'msw-handler-config',
      JSON.stringify({
        'GET:/api/admin/studies/:id': { enabled: false, presetLabel: '정상' },
        'GET:http://localhost:8080/api/admin/studies/:id': { enabled: false, presetLabel: '정상' },
      }),
    ),
  );
});

async function mockParticipants(
  context: BrowserContext,
  onSave?: (route: Route, response: ReturnType<typeof participants>) => Promise<void>,
  detail = study,
  response = participants(),
) {
  const writes: unknown[] = [];
  await context.route('**/api/admin/studies/20**', async (route) => {
    const request = route.request();
    const url = new URL(request.url()).pathname;
    const method = request.method();
    if (method === 'OPTIONS') {
      await route.fulfill({
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': request.headers().origin ?? '*',
          'Access-Control-Allow-Credentials': 'true',
          'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        },
      });
      return;
    }
    if (url.endsWith('/application-form')) {
      await route.fulfill({ json: { studyId: 20, title: '신청 폼', description: null, questions: [] } });
      return;
    }
    if (url.endsWith('/participants')) {
      if (method === 'GET') {
        await route.fulfill({ json: response });
        return;
      }
      if (onSave) {
        await onSave(route, response);
        return;
      }
      const body = request.postDataJSON() as {
        changes: { participantId: number; groupId?: number; participantRole?: 'LEADER' | 'MEMBER' }[];
      };
      writes.push({ method, body });
      for (const change of body.changes) {
        const participant = response.participants.find((p) => p.participantId === change.participantId)!;
        participant.groupId = change.groupId ?? participant.groupId;
        participant.participantRole = change.participantRole ?? participant.participantRole;
      }
      await route.fulfill({ json: { participants: response.participants } });
      return;
    }
    if (url.endsWith('/groups') && method === 'POST') {
      const group = { groupId: 4, name: request.postDataJSON().name as string, isDefault: false, canDelete: true };
      response.groups.push(group);
      writes.push({ method, url, body: request.postDataJSON() });
      await route.fulfill({ status: 201, json: group });
      return;
    }
    if (/\/groups\/\d+$/.test(url) && method === 'PATCH') {
      const group: Record<string, unknown> = response.groups.find((g) => url.endsWith('/' + g.groupId))!;
      // 반 이름(반 편성) 또는 반별 스터디 시간(일정 탭 · 반 편성안) — 받은 칸만 바꾼다
      const { moveUpcomingMeetings, ...patch } = request.postDataJSON();
      Object.assign(group, patch);
      if (moveUpcomingMeetings !== undefined) writes.push({ method, url, body: request.postDataJSON() });
      await route.fulfill({
        json: { daysOfWeek: null, startTime: null, timezone: null, ...group },
      });
      return;
    }
    if (/\/groups\/\d+\/meetings$/.test(url) && method === 'GET') {
      // 시각 없는 기본반의 회차 — 반 편성안이 적용 확인에서 「옮기지 않는 회차」를 센다
      await route.fulfill({
        json: {
          studyGroup: {
            id: 1,
            name: '기본반',
            timezone: 'Asia/Seoul',
            startTime: null,
            navigatorName: null,
            rules: null,
            daysOfWeek: null,
          },
          me: { participantId: null, canEdit: true },
          participants: [],
          meetings: [],
        },
      });
      return;
    }
    if (/\/groups\/\d+$/.test(url) && method === 'DELETE') {
      response.groups = response.groups.filter((g) => !url.endsWith('/' + g.groupId));
      await route.fulfill({ status: 204 });
      return;
    }
    await route.fulfill({ json: detail });
  });
  return writes;
}

test('참여자 반 편성: 반 생성·수정·삭제와 일괄 이동을 저장한다', async ({ page, context }) => {
  const writes = await mockParticipants(context);
  await page.goto('/studies/20?tab=crew');
  await expect(page.getByRole('heading', { name: '반 3' })).toBeVisible();
  // 이름이 그대로 「기본반」이면 옆 「기본반」 표시는 달지 않는다
  await expect(page.getByRole('region', { name: '반 편성' }).getByText('기본반', { exact: true })).toHaveCount(1);
  await expect(page.getByRole('button', { name: '기본반 삭제' })).toBeDisabled();
  await expect(page.getByText('박캡틴')).toBeVisible();

  await page.getByRole('button', { name: '반 추가' }).click();
  await page.getByRole('textbox', { name: '반 제목' }).fill('토요일반');
  await page.getByRole('region', { name: '반 편성' }).getByRole('button', { name: '저장' }).click();
  await expect(page.getByRole('button', { name: '토요일반 수정' })).toBeVisible();
  await page.getByRole('button', { name: '토요일반 수정' }).click();
  await page.getByRole('textbox', { name: '반 제목' }).fill('주말반');
  await page.getByRole('region', { name: '반 편성' }).getByRole('button', { name: '저장' }).click();
  await page.getByRole('button', { name: '주말반 삭제' }).click();
  await page.getByRole('button', { name: '삭제', exact: true }).click();
  await expect(page.getByRole('button', { name: '주말반 삭제' })).toHaveCount(0);

  await page.getByRole('checkbox', { name: '김크루 선택' }).check();
  await page.getByRole('checkbox', { name: '박캡틴 선택' }).check();
  await page.getByRole('combobox', { name: '바꿀 반' }).selectOption('3');
  await expect(page.getByRole('button', { name: SAVE })).toBeEnabled();
  await page.screenshot({ path: 'test-results/participants-assignment.png', fullPage: true });
  await page.getByRole('button', { name: SAVE }).click();
  await expect(page.getByRole('status')).toHaveText('저장되었습니다.');

  expect(writes).toContainEqual({
    method: 'PATCH',
    body: {
      changes: [
        { participantId: 41, groupId: 3 },
        { participantId: 43, groupId: 3 },
      ],
    },
  });
});

test('참여 가능 시간: 칸을 골라 그 시각에 되는 크루만 남기고 한 번에 반을 옮긴다', async ({ page, context }) => {
  const writes = await mockParticipants(context);
  await page.goto('/studies/20?tab=crew');
  const board = page.getByRole('region', { name: '참여 가능 시간' });
  await expect(board.locator('h2').getByText('2명', { exact: true })).toBeVisible();

  const table = page.getByRole('table');
  const daysCell = (nickname: string) => table.getByRole('row').filter({ hasText: nickname }).getByRole('cell').nth(4);
  await expect(table.getByRole('columnheader', { name: '참여 가능 요일' })).toBeVisible();
  await expect(daysCell('김크루')).toHaveText('월 · 목');
  await expect(daysCell('이네비')).toHaveText('월');
  await expect(daysCell('박캡틴')).toHaveText('-');

  // 표는 처음에 접혀 있다 — 펼쳐서 칸을 고른다
  await board.getByRole('button', { name: '표 펼치기' }).click();
  // 직장인 가정 — 고른 평일은 크루 현지 17 ~ 24시. KST 월 20시 = 뉴욕 월요일 새벽 → 서울의 김크루만.
  // KST 화 12시 = 뉴욕 월요일 밤 → 이네비만
  await expect(board.getByRole('button', { name: '화 12시 KST · 1명' })).toBeVisible();
  await board.getByRole('button', { name: '월 20시 KST · 1명' }).click();
  await expect(page.getByRole('region', { name: '참여 크루' }).getByText('월 20시 KST에 되는 크루 1명')).toBeVisible();
  await expect(table.getByText('이네비')).toHaveCount(0);
  await expect(table.getByText('박캡틴')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/participants-availability.png', fullPage: true });

  await page.getByRole('checkbox', { name: '보이는 크루 전체 선택' }).check();
  await page.getByRole('combobox', { name: '바꿀 반' }).selectOption('2');
  await page.getByRole('button', { name: SAVE }).click();
  await expect(page.getByRole('status')).toHaveText('저장되었습니다.');
  expect(writes).toContainEqual({ method: 'PATCH', body: { changes: [{ participantId: 41, groupId: 2 }] } });

  await page.getByRole('button', { name: '시각 필터 풀기' }).click();
  await expect(table.getByText('이네비')).toBeVisible();
});

test('반 편성안: 기본반 크루를 요일로 나눈 안을 적용하고 일정 탭 링크를 띄운다', async ({ page, context }) => {
  // 기본반(시각 없음)에 화요일 크루 5명 · 토요일 크루 5명을 더한다 — 기본반이 주 첫 반(화)을 맡고 토요일은 새 반이 된다.
  // 뉴욕의 이네비(월)는 KST 토 10시 = 뉴욕 금 20시라 새 반에 든다
  const roster = participants();
  const crew = (id: number, day: string) => ({
    ...roster.participants[0]!,
    participantId: id,
    accountId: id,
    nickname: `크루${id}`,
    discordNickname: null,
    email: `crew${id}@example.com`,
    availableDays: [day],
  });
  roster.participants.push(
    ...[101, 102, 103, 104, 105].map((id) => crew(id, 'tue')),
    ...[106, 107, 108, 109, 110].map((id) => crew(id, 'sat')),
  );
  const writes = await mockParticipants(context, undefined, study, roster);
  await page.goto('/studies/20?tab=crew');

  await page.getByRole('button', { name: '반 편성안 만들기' }).click();
  const dialog = page.getByRole('dialog', { name: '반 편성안' });
  // 추천 안(자동)으로 연다 — 월요일 크루까지 맞는 안은 1명 반이 생겨 표에만 있다.
  // 목요일반(시각 없음)의 박캡틴은 요일을 고르지 않아 목요일반은 시간 없이 남고, 남는 반이라 개수 · 인원에 든다
  await expect(dialog.getByText('편성 대상 12명', { exact: true })).toBeVisible();
  const table = dialog.getByRole('table', { name: '반 개수' });
  await expect(table.getByRole('row').nth(1)).toHaveText('3개추천10 / 12명없음6 · 6 · 1지금 안');
  await expect(table.getByRole('row')).toHaveCount(4);
  await expect(dialog.getByRole('textbox', { name: '새 반 1 제목' })).toHaveValue('A반');
  await page.screenshot({ path: 'test-results/participants-suggest.png', fullPage: true });

  await dialog.getByRole('button', { name: '적용' }).click();
  const confirm = page.getByRole('dialog', { name: '반 편성안 적용' });
  await expect(confirm.getByText('기본반 · 매주 화 20:00 KST · 남는 크루 6명')).toBeVisible();
  await expect(confirm.getByText('A반 · 매주 토 10:00 KST · 6명 · 네비게이터 이네비')).toBeVisible();
  await confirm.getByRole('button', { name: '적용' }).click();

  await expect(page.getByText('반 편성안을 적용했습니다. 회차는 만들지 않았습니다.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const toSchedule = page.getByRole('link', { name: '일정 탭으로' });
  await expect(toSchedule).toHaveAttribute('href', '/studies/20?tab=schedule');

  // 반 만들기 → 반별 스터디 시간(새 반 · 기본반, 회차는 옮기지 않음) → 일괄 배정
  expect(writes.map((w) => (w as { url?: string }).url ?? 'participants')).toEqual([
    '/api/admin/studies/20/groups',
    '/api/admin/studies/20/groups/4',
    '/api/admin/studies/20/groups/1',
    'participants',
  ]);
  expect(writes[1]).toMatchObject({
    body: { daysOfWeek: ['sat'], startTime: '10:00', timezone: 'Asia/Seoul', moveUpcomingMeetings: false },
  });
  expect(writes[2]).toMatchObject({
    body: { daysOfWeek: ['tue'], startTime: '20:00', timezone: 'Asia/Seoul', moveUpcomingMeetings: false },
  });
  const assigned = (writes[3] as { body: { changes: { participantId: number; groupId?: number }[] } }).body.changes;
  expect(assigned.map((c) => c.participantId).sort((a, b) => a - b)).toEqual([42, 106, 107, 108, 109, 110]);
  expect(assigned.every((c) => c.groupId === 4)).toBe(true);
  await expect(page.getByRole('heading', { name: '반 4' })).toBeVisible();
});

test('저장 중 이동을 막고 권한 회수 응답이면 명단을 숨긴다', async ({ page, context }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await mockParticipants(context, async (route) => {
    await gate;
    await route.fulfill({ status: 403, json: { errorMessage: '권한이 없습니다.' } });
  });
  await page.goto('/studies/20?tab=crew');
  await page.getByRole('combobox', { name: '김크루 반' }).selectOption('3');
  await page.getByRole('button', { name: SAVE }).click();
  await expect(page.getByRole('tab', { name: '정보', exact: true })).toBeDisabled();
  await page.getByRole('link', { name: '스터디 관리', exact: true }).click();
  await expect(page).toHaveURL(/tab=crew/);
  await expect(page.getByRole('dialog', { name: '저장하지 않은 변경이 있습니다' })).toBeVisible();
  await expect(page.getByRole('button', { name: '저장하지 않고 나가기' })).toBeDisabled();
  release();
  await expect(page.getByRole('alert').filter({ hasText: '권한' })).toBeVisible();
  await expect(page.getByText('crew@example.com', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('table')).toHaveCount(0);
});

test('저장 응답이 유실되어도 변경을 보존하고 재시도한다', async ({ page, context }) => {
  let attempts = 0;
  await mockParticipants(context, async (route, response) => {
    attempts++;
    const body = route.request().postDataJSON() as { changes: { participantId: number; groupId: number }[] };
    for (const change of body.changes)
      response.participants.find((p) => p.participantId === change.participantId)!.groupId = change.groupId;
    if (attempts === 1) await route.abort('failed');
    else await route.fulfill({ json: { participants: response.participants } });
  });
  await page.goto('/studies/20?tab=crew');
  await page.getByRole('combobox', { name: '김크루 반' }).selectOption('3');
  await page.getByRole('button', { name: SAVE }).click();
  await expect(page.getByRole('alert').filter({ hasText: '저장하지 못했습니다' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: '김크루 반' })).toHaveValue('3');
  await page.getByRole('button', { name: SAVE }).click();
  // 첫 시도의 실패 토스트가 아직 떠 있다 — 성공 토스트만 집는다
  await expect(page.getByRole('status').filter({ hasText: '저장되었습니다.' })).toBeVisible();
  expect(attempts).toBe(2);
});

for (const direction of ['back', 'forward'] as const) {
  test(`브라우저 ${direction} 이동을 취소하면 변경을 유지하고 확인하면 이동한다`, async ({ page, context }) => {
    await mockParticipants(context);
    await page.goto('/studies/20?tab=crew');
    await expect(page.getByRole('combobox', { name: '김크루 반' })).toBeVisible();
    if (direction === 'back') {
      await page.evaluate(() => {
        history.replaceState(history.state, '', '?tab=info');
        history.pushState(history.state, '', '?tab=crew');
      });
    } else {
      await page.evaluate(() => history.pushState(history.state, '', '?tab=info'));
      await expect(page).toHaveURL(/tab=info/);
      await page.goBack();
    }
    await page.getByRole('combobox', { name: '김크루 반' }).selectOption('3');
    await page.evaluate((direction) => history[direction](), direction);
    await expect(page.getByRole('dialog', { name: '저장하지 않은 변경이 있습니다' })).toBeVisible();
    await expect(page).toHaveURL(/tab=crew/);
    await page.getByRole('button', { name: '이 화면에 머물기' }).click();
    await expect(page.getByRole('combobox', { name: '김크루 반' })).toHaveValue('3');
    await page.evaluate((direction) => history[direction](), direction);
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page).toHaveURL(/tab=crew/);
    await page.getByRole('button', { name: '저장하지 않고 나가기' }).click();
    await expect(page).toHaveURL(/tab=info/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
}

test('응답 유실 후 재조회로 저장이 확인되면 불필요한 변경을 정리한다', async ({ page, context }) => {
  await page.clock.install();
  await mockParticipants(context, async (route, response) => {
    response.participants[0]!.groupId = 3;
    await route.abort('failed');
  });
  await page.goto('/studies/20?tab=crew');
  await page.getByRole('combobox', { name: '김크루 반' }).selectOption('3');
  await page.getByRole('button', { name: SAVE }).click();
  await expect(page.getByRole('alert').filter({ hasText: '저장하지 못했습니다' })).toBeVisible();
  await page.clock.fastForward(61_000);
  await context.setOffline(true);
  await context.setOffline(false);
  await expect(page.getByRole('button', { name: SAVE })).toBeDisabled();
  await expect(page.getByRole('combobox', { name: '김크루 반' })).toHaveValue('3');
  await expect(page.getByRole('button', { name: '변경 취소', exact: true })).toHaveCount(0);
});

test('저장 상태가 OPEN이어도 종료일이 지나 복제할 수 있으면 새 종료일을 입력할 수 있다', async ({ page, context }) => {
  await mockParticipants(context, undefined, {
    ...study,
    endAt: '2025-01-31T15:00:00Z',
    endDate: '2025-01-31',
    canChangeEndAt: false,
    canCopy: true,
  });
  await page.goto('/studies/20?tab=info');
  await page.getByRole('button', { name: '스터디 복제' }).click();
  const endAt = page.getByRole('dialog', { name: '스터디 복제' }).getByRole('textbox', { name: /진행 종료일/ });
  await expect(endAt).toHaveValue('');
  await endAt.fill('2030-12-31');
  await expect(endAt).toHaveValue('2030-12-31');
});

test('종료된 일반 스터디 복제는 미저장 반 편성을 보호한다', async ({ page, context }) => {
  const writes = await mockParticipants(context, undefined, {
    ...study,
    status: 'ENDED',
    recruitStatus: 'RECRUIT_CLOSED',
  });
  await page.goto('/studies/20?tab=crew');
  await page.getByRole('checkbox', { name: '김크루 선택' }).check();
  await page.getByRole('combobox', { name: '바꿀 반' }).selectOption('3');
  const save = page.getByRole('button', { name: SAVE });
  await expect(save).toBeEnabled();

  const copy = page.getByRole('button', { name: '스터디 복제' });
  const confirmation = page.getByRole('dialog', { name: '저장하지 않은 변경이 있습니다' });
  await copy.click();
  await confirmation.getByRole('button', { name: '이 화면에 머물기' }).click();
  await expect(save).toBeEnabled();
  await expect(page.getByRole('dialog', { name: '스터디 복제' })).toHaveCount(0);

  await copy.click();
  await confirmation.getByRole('button', { name: '저장하지 않고 나가기' }).click();
  const copyDialog = page.getByRole('dialog', { name: '스터디 복제' });
  await expect(copyDialog.getByRole('textbox', { name: '스터디 제목' })).toHaveValue(study.title);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tab', { name: '정보', selected: true })).toBeVisible();
  await page.getByRole('tab', { name: '신청자' }).click();
  await expect(save).toBeDisabled();
  await expect(page.getByRole('button', { name: '변경 취소', exact: true })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: '김크루 선택' })).toBeVisible();
  expect(writes).toEqual([]);
});

for (const tab of ['info', 'form'] as const) {
  test(`종료된 일반 스터디 복제는 ${tab} 탭의 미저장 입력을 보호한다`, async ({ page, context }) => {
    await mockParticipants(context, undefined, { ...study, status: 'ENDED', recruitStatus: 'RECRUIT_CLOSED' });
    await page.goto(`/studies/20?tab=${tab}`);
    if (tab === 'form') await page.getByRole('button', { name: '질문 추가', exact: true }).click();
    const input = page.getByRole('textbox', { name: tab === 'info' ? '상세 설명' : '질문 제목', exact: true });
    await input.fill('저장 전 내용');
    const copy = page.getByRole('button', { name: '스터디 복제' });
    const confirmation = page.getByRole('dialog', { name: '저장하지 않은 변경이 있습니다' });
    const copyDialog = page.getByRole('dialog', { name: '스터디 복제' });
    await copy.click();
    await confirmation.getByRole('button', { name: '이 화면에 머물기' }).click();
    if (tab === 'form') await page.getByRole('button', { name: '질문 1 수정' }).click();
    await expect(input).toHaveValue('저장 전 내용');
    await expect(copyDialog).toHaveCount(0);

    await copy.click();
    await confirmation.getByRole('button', { name: '저장하지 않고 나가기' }).click();
    await expect(copyDialog.getByRole('textbox', { name: '스터디 제목' })).toHaveValue(study.title);
    await page.keyboard.press('Escape');
    if (tab === 'info') await expect(input).toHaveValue('');
    else await expect(page.getByRole('region', { name: '질문 1', exact: true })).toHaveCount(0);
  });
}

test('운영 종료(CLOSED) 원본 재조회 후에도 복제 창의 입력을 유지하고 다시 열면 최신 원본을 사용한다', async ({
  page,
  context,
}) => {
  const detail = { ...study, status: 'CLOSED' as const, recruitStatus: 'RECRUIT_CLOSED' as const };
  await mockParticipants(context, undefined, detail);
  await page.goto('/studies/20?tab=info');
  const copy = page.getByRole('button', { name: '스터디 복제' });
  const dialog = page.getByRole('dialog', { name: '스터디 복제' });
  const title = dialog.getByRole('textbox', { name: '스터디 제목', exact: true });
  await copy.click();
  await title.fill('작성 중인 새 제목');
  detail.title = '다시 조회한 원본 제목';
  await context.setOffline(true);
  await context.setOffline(false);
  await expect(page.locator('h1')).toHaveText(detail.title);
  await expect(title).toHaveValue('작성 중인 새 제목');
  await page.keyboard.press('Escape');
  await copy.click();
  await expect(title).toHaveValue(detail.title);
});

test('정보 탭 복제 확인 중 재조회되어도 머물기를 선택하면 미저장 설명을 유지한다', async ({ page, context }) => {
  const detail = { ...study, status: 'ENDED' as const };
  await mockParticipants(context, undefined, detail);
  await page.goto('/studies/20?tab=info');
  const description = page.getByRole('textbox', { name: '상세 설명', exact: true });
  await description.fill('저장 전 설명');
  await page.getByRole('button', { name: '스터디 복제' }).click();
  const confirmation = page.getByRole('dialog', { name: '저장하지 않은 변경이 있습니다' });
  await expect(confirmation).toBeVisible();
  detail.title = '재조회한 원본 제목';
  await context.setOffline(true);
  await context.setOffline(false);
  await expect(page.locator('h1')).toHaveText(detail.title);
  await confirmation.getByRole('button', { name: '이 화면에 머물기' }).click();
  await expect(description).toHaveValue('저장 전 설명');
  await expect(page.getByRole('textbox', { name: '스터디 제목', exact: true })).toHaveValue(detail.title);
  await expect(page.getByRole('button', { name: '저장', exact: true })).toBeEnabled();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('정보 저장 후 복제 창은 재조회 실패 시 저장한 설명을, 재조회 성공 시 최신 설명을 표시한다', async ({
  page,
  context,
}) => {
  const detail = { ...study, status: 'ENDED' as const, recruitDeadlineAt: '2030-10-01T14:59:59Z' };
  await mockParticipants(context, undefined, detail);
  let patches = 0;
  let available = false;
  await context.route('**/api/admin/studies/20?*', async (route) => {
    if (route.request().method() === 'PATCH') {
      expect(route.request().postDataJSON()).toMatchObject({ description: '저장한 설명' });
      patches++;
      return route.fulfill({ status: 204 });
    }
    if (route.request().method() === 'GET' && patches) {
      return available
        ? route.fulfill({ json: { ...detail, description: '서버의 최신 설명' } })
        : route.fulfill({ status: 503, json: { errorMessage: '일시적 조회 실패' } });
    }
    return route.fallback();
  });
  await page.goto('/studies/20?tab=info');
  const description = page.getByRole('textbox', { name: '상세 설명', exact: true });
  await description.fill('저장한 설명');
  const save = page.getByRole('button', { name: '저장', exact: true });
  await save.click();
  await expect(page.getByText('저장되었습니다.', { exact: true })).toBeVisible();
  const refreshError = page.getByRole('alert').filter({ hasText: '최신 정보를 불러오지 못했습니다.' });
  await expect(refreshError).toBeVisible();
  await expect(description).toHaveValue('저장한 설명');
  await expect(save).toBeDisabled();
  const copy = page.getByRole('button', { name: '스터디 복제' });
  const dialog = page.getByRole('dialog', { name: '스터디 복제' });
  const copiedDescription = dialog.getByRole('textbox', { name: '상세 설명', exact: true });
  await copy.click();
  await expect(copiedDescription).toHaveValue('저장한 설명');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  available = true;
  await page.getByRole('button', { name: '다시 조회', exact: true }).click();
  await expect(description).toHaveValue('서버의 최신 설명');
  await expect(refreshError).toHaveCount(0);
  await copy.click();
  await expect(copiedDescription).toHaveValue('서버의 최신 설명');
  expect(patches).toBe(1);
});

for (const action of ['제거', '교체'] as const) {
  test(`썸네일 ${action} 저장 후 상세 재조회가 실패해도 복제 창에 반영한다`, async ({ page, context }) => {
    const oldUrl = '/test-images/old.png';
    const newUrl = '/test-images/new.png';
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jGZkAAAAASUVORK5CYII=',
      'base64',
    );
    await context.route('**/test-images/*.png', (route) => route.fulfill({ contentType: 'image/png', body: png }));
    await mockParticipants(context, undefined, {
      ...study,
      status: 'ENDED',
      thumbnailUrl: oldUrl,
      recruitDeadlineAt: '2030-10-01T14:59:59Z',
    });
    let saved = false;
    await context.route('**/api/admin/studies/20?*', async (route) => {
      if (route.request().method() === 'PATCH') {
        expect(route.request().postDataJSON()).toEqual({ thumbnailFileId: action === '제거' ? null : 42 });
        saved = true;
        return route.fulfill({ status: 204 });
      }
      if (saved && route.request().method() === 'GET') {
        return route.fulfill({ status: 503, json: { errorMessage: '일시적 조회 실패' } });
      }
      return route.fallback();
    });
    await page.goto('/studies/20?tab=info');
    await expect(page.locator(`img[src="${oldUrl}"]`)).toBeVisible();
    if (action === '제거') {
      await page.getByRole('button', { name: '제거', exact: true }).click();
    } else {
      await context.route('**/api/admin/uploads/images', (route) =>
        route.fulfill({ json: { fileId: 42, url: newUrl } }),
      );
      await page.getByLabel('썸네일 파일').setInputFiles({ name: 'new.png', mimeType: 'image/png', buffer: png });
      await expect(page.locator(`img[src="${newUrl}"]`)).toBeVisible();
    }
    await page.getByRole('button', { name: '저장', exact: true }).click();
    await expect(page.getByText('저장되었습니다.', { exact: true })).toBeVisible();
    await expect(page.getByRole('alert').filter({ hasText: '최신 정보를 불러오지 못했습니다.' })).toBeVisible();
    await page.getByRole('button', { name: '스터디 복제' }).click();
    const dialog = page.getByRole('dialog', { name: '스터디 복제' });
    await expect(dialog.locator(`img[src="${oldUrl}"]`)).toHaveCount(0);
    if (action === '제거') {
      await expect(dialog.getByText(/^카테고리\s*기본값$/)).toBeVisible();
    } else {
      const preview = dialog.locator(`img[src="${newUrl}"]`);
      await expect(preview).toBeVisible();
      await expect.poll(() => preview.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    }
  });
}

test('복제 중 원본 썸네일이 바뀌면 작성한 제목을 유지하고 새 이미지로 다시 등록한다', async ({ page, context }) => {
  const detail = { ...study, status: 'ENDED' as const, thumbnailUrl: '/first.png' };
  await mockParticipants(context, undefined, detail);
  const requests: Record<string, unknown>[] = [];
  await context.route('**/api/admin/studies?*', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fallback();
    if (route.request().method() === 'GET') return route.fulfill({ json: { items: [], total: 0 } });
    requests.push(route.request().postDataJSON());
    if (requests.length === 1) {
      return route.fulfill({
        status: 409,
        json: {
          errorCode: 'STUDY_COPY_THUMBNAIL_CHANGED',
          errorMessage: '원본 썸네일이 변경되었습니다.',
        },
      });
    }
    return route.fulfill({
      status: 201,
      headers: { Location: '/api/admin/studies/92', 'Access-Control-Expose-Headers': 'Location' },
    });
  });
  await page.goto('/studies/20?tab=info');
  await page.getByRole('button', { name: '스터디 복제' }).click();
  const dialog = page.getByRole('dialog', { name: '스터디 복제' });
  const title = dialog.getByRole('textbox', { name: '스터디 제목', exact: true });
  await title.fill('새 모집 제목');
  await expect(dialog.getByRole('combobox', { name: '복제할 스터디' }).locator('option:checked')).toHaveText(
    '백엔드 스터디 · #20',
  );
  await dialog.locator('#deadline').fill('2030-10-01');
  await dialog.locator('#kickoffAt').fill('2030-10-05');
  detail.thumbnailUrl = '/second.png';
  const submit = dialog.getByRole('button', { name: '등록', exact: true });
  await submit.click();
  await expect(dialog.getByText('원본 썸네일이 변경되었습니다.')).toBeVisible();
  await dialog.getByRole('button', { name: '원본 썸네일 다시 선택' }).click();
  await expect(dialog.locator('img[src="/second.png"]')).toBeVisible();
  await expect(title).toHaveValue('새 모집 제목');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await submit.click();
  await expect(page).toHaveURL(/studies\/92/);
  expect(requests.map((body) => body.expectedSourceThumbnailUrl)).toEqual(['/first.png', '/second.png']);
  expect(requests[1]).toMatchObject({
    title: '새 모집 제목',
    recruitDeadline: '2030-10-01',
    kickoffAt: '2030-10-05T00:00:00Z',
    keepSourceThumbnail: true,
  });
});
