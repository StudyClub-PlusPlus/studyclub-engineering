import { HttpResponse } from 'msw';

import {
  mockMarkAllRead,
  mockMarkRead,
  mockNotificationContent,
  mockNotificationPage,
  mockUnreadCount,
  type MockNotificationScenario,
} from '../data/me-notifications';
import { mockClient, type MockPreset, type MockResolveContext } from '../utils';

/**
 * 회원 웹 알림 (`/api/me/notifications`). 개발 도구에서 고르는 프리셋이 알림함 시나리오다 — 목록 · 개수 · 읽음 핸들러의
 * 프리셋을 같은 시나리오로 맞춰 쓴다. 기존 `notifications.ts` 는 운영 메일 이력이라 별개다.
 */

const SCENARIOS: { label: string; scenario: MockNotificationScenario }[] = [
  { label: '크루', scenario: 'crew' },
  { label: '캡틴 (운영 알림 포함)', scenario: 'captain' },
  { label: '캡틴 해제 (운영 알림 숨김 · 운영 필터 403)', scenario: 'revoked' },
  { label: '빈 알림함', scenario: 'empty' },
  { label: '알림 120건 (99+ · 이어보기)', scenario: 'many' },
];

const error = (status: number, errorCode: string, errorMessage: string) =>
  HttpResponse.json({ errorCode, errorMessage }, { status });

function byScenario(build: (scenario: MockNotificationScenario, ctx: MockResolveContext) => unknown): MockPreset[] {
  return SCENARIOS.map(({ label, scenario }) => ({ label, status: 200, response: (ctx: MockResolveContext) => build(scenario, ctx) as never }));
}

const [listFirst, ...listRest] = byScenario((scenario, { request }) => {
  const result = mockNotificationPage(scenario, new URL(request.url));
  if (result.error) return error(result.error.status, result.error.errorCode, result.error.errorMessage);
  return result.body;
});

const [countFirst, ...countRest] = byScenario((scenario) => mockUnreadCount(scenario));

const [contentFirst, ...contentRest] = byScenario((scenario, { params }) => {
  const result = mockNotificationContent(scenario, Number(params.id));
  return HttpResponse.json(result.body, { status: result.status });
});

const [readFirst, ...readRest] = byScenario((scenario, { params }) => {
  const result = mockMarkRead(scenario, Number(params.id));
  return result ?? error(404, 'NOTIFICATION_NOT_FOUND', '알림을 찾을 수 없습니다.');
});

const [readAllFirst, ...readAllRest] = byScenario((scenario, { request }) => {
  if (!request.headers.get('Idempotency-Key')) return error(400, 'INVALID_INPUT', 'Idempotency-Key 가 필요합니다.');
  return mockMarkAllRead(scenario);
});

export const meNotificationsHandlers = mockClient.createHandlerGroup('/api/me/notifications', [
  {
    method: 'GET',
    path: '',
    presets: [listFirst, ...listRest, { label: '목록 실패 (500)', status: 500, response: () => error(500, 'INTERNAL_ERROR', '서버 오류') }],
  },
  {
    method: 'GET',
    path: '/unread-count',
    presets: [countFirst, ...countRest, { label: '개수 실패 (500)', status: 500, response: () => error(500, 'INTERNAL_ERROR', '서버 오류') }],
  },
  {
    method: 'GET',
    path: '/:id/content',
    presets: [
      contentFirst,
      ...contentRest,
      {
        label: '원문 없음 (404 CONTENT_UNAVAILABLE)',
        status: 404,
        response: () => error(404, 'NOTIFICATION_CONTENT_UNAVAILABLE', '원문을 불러올 수 없습니다.'),
      },
    ],
  },
  {
    method: 'PUT',
    path: '/:id/read',
    presets: [readFirst, ...readRest, { label: '읽음 실패 (500)', status: 500, response: () => error(500, 'INTERNAL_ERROR', '서버 오류') }],
  },
  {
    method: 'POST',
    path: '/read-all',
    presets: [
      readAllFirst,
      ...readAllRest,
      { label: '모두 읽음 실패 (500)', status: 500, response: () => error(500, 'INTERNAL_ERROR', '서버 오류') },
      {
        label: '권한 범위 바뀜 (409)',
        status: 409,
        response: () => error(409, 'NOTIFICATION_READ_ALL_SCOPE_CHANGED', '알림 범위가 바뀌었습니다.'),
      },
    ],
  },
]);
