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

// 표 맨 위 작업 바의 저장 — 고친 게 있으면 「변경 N명 저장」, 없으면 「저장」(#464)
const SAVE = /^(변경 \d+명 )?저장$/;

function participants() {
  return {
    studyId: 20,
    participantCount: 3,
    recruitmentCapacity: 10,
    // 담당 캡틴(44faf092 에서 응답에 더해짐) — 이 시험은 반 편성만 보므로 지정 전으로 둔다
    ownerCaptain: null,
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
    await route.fulfill({ json: study });
  });
  return writes;
}

test('참여자 반 편성: 반 생성·수정·삭제와 일괄 이동을 저장한다', async ({ page, context }) => {
  const writes = await mockParticipants(context);
  await page.goto('/studies/20?tab=crew');
  await expect(page.getByRole('heading', { name: '반 3개' })).toBeVisible();
  await expect(page.getByText('기본', { exact: true })).toBeVisible();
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
  await page.getByRole('button', { name: '삭제하기' }).click();
  await expect(page.getByRole('button', { name: '주말반 삭제' })).toHaveCount(0);

  await page.getByRole('checkbox', { name: '김크루 선택' }).check();
  await page.getByRole('checkbox', { name: '박캡틴 선택' }).check();
  await page.getByRole('combobox', { name: '바꿀 반' }).selectOption('3');
  await expect(page.getByRole('button', { name: SAVE })).toBeEnabled();
  await page.screenshot({ path: 'test-results/participants-assignment.png', fullPage: true });
  await page.getByRole('button', { name: SAVE }).click();
  await expect(page.getByRole('status')).toHaveText('저장했습니다.');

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
  await expect(page.getByRole('status')).toHaveText('저장했습니다.');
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
  const writes = await mockParticipants(context, undefined, roster);
  await page.goto('/studies/20?tab=crew');

  await page.getByRole('button', { name: '반 편성안 만들기' }).click();
  const dialog = page.getByRole('dialog', { name: '반 편성안' });
  // 월요일 크루 둘(서울 · 뉴욕)까지 맞는 3개 · 4개가 있어 편성안부터 고른다 — 자동 그대로 고친다
  await expect(dialog.getByText('편성 대상 12명 · 편성안 고르기')).toBeVisible();
  await expect(dialog.getByRole('radio', { name: /^자동 \(2개\) 12명 중 10명 시간 맞음/ })).toBeChecked();
  await page.screenshot({ path: 'test-results/participants-suggest-pick.png' });
  await dialog.getByRole('button', { name: '이 안으로 고치기' }).click();
  await expect(dialog.getByText('편성 대상 12명', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('table', { name: '반 개수 비교' })).toBeVisible();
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
  await expect(page.getByRole('heading', { name: '반 4개' })).toBeVisible();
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
  await expect(page.getByRole('dialog', { name: '변경을 취소하고 이동' })).toBeVisible();
  await expect(page.getByRole('button', { name: '변경 취소 후 이동' })).toBeDisabled();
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
  await expect(page.getByRole('status').filter({ hasText: '저장했습니다.' })).toBeVisible();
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
    await expect(page.getByRole('dialog', { name: '변경을 취소하고 이동' })).toBeVisible();
    await expect(page).toHaveURL(/tab=crew/);
    await page.getByRole('button', { name: '계속 편집' }).click();
    await expect(page.getByRole('combobox', { name: '김크루 반' })).toHaveValue('3');
    await page.evaluate((direction) => history[direction](), direction);
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page).toHaveURL(/tab=crew/);
    await page.getByRole('button', { name: '변경 취소 후 이동' }).click();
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
