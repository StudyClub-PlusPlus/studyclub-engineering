import { HttpResponse } from 'msw';

import { mockClient } from '../utils';

/**
 * 구글 캘린더 연동: `/api/me/calendar-connection` (specs/calendar). 백엔드에 아직 없어 목이 답한다.
 * 기본 프리셋은 한 흐름을 따라간다: 연동하기 → 처리 중 → 잠시 뒤 연동 완료 → 해제.
 * 동의 화면 대신 core-front 의 캘린더 콜백(`/api/calendar/callback`)으로 바로 돌아가 팝업 흐름 전체를 로컬에서 볼 수 있다.
 * 다른 상태는 MSW 데브툴에서 프리셋을 고른다. 새로고침하면 처음(연동 전)으로 돌아간다.
 */
type Status =
  | 'NOT_CONNECTED'
  | 'PENDING'
  | 'CONNECTED'
  | 'REVOKED'
  | 'FAILED'
  | 'DISCONNECTING'
  | 'DISCONNECT_UNCONFIRMED';

/** 처리 중에서 완료로 넘어가는 데 걸리는 시간. 화면의 3초 폴링이 한두 번 돌게 한다 */
const PENDING_MS = 4000;
const STUDIES = [
  { studyId: 12, title: 'DDIA 2판 수요일반' },
  { studyId: 15, title: '알고리즘 토요일반' },
  { studyId: 21, title: 'CS 스터디' },
];
const GOOGLE_EMAIL = 'study@example.com';

const flow = { status: 'NOT_CONNECTED' as Status, previouslyConnected: false, reconnected: false, pendingSince: 0 };

function connection(status: Status, overrides: { previouslyConnected?: boolean; reconnected?: boolean } = {}) {
  return {
    status,
    previouslyConnected: overrides.previouslyConnected ?? status !== 'NOT_CONNECTED',
    reconnected: overrides.reconnected ?? false,
    googleEmail: status === 'CONNECTED' ? GOOGLE_EMAIL : null,
    studyCount: STUDIES.length,
    meetingCount: 18,
    studies: STUDIES,
    actions: {
      connect: status === 'NOT_CONNECTED' || status === 'REVOKED',
      retry: status === 'FAILED',
      disconnect: status === 'CONNECTED' || status === 'DISCONNECT_UNCONFIRMED',
    },
  };
}

function flowConnection() {
  if (flow.status === 'PENDING' && Date.now() - flow.pendingSince >= PENDING_MS) {
    flow.status = 'CONNECTED';
    flow.previouslyConnected = true;
  }
  return connection(flow.status, { previouslyConnected: flow.previouslyConnected, reconnected: flow.reconnected });
}

/** 동의 화면 대신 앱의 캘린더 콜백으로 돌아가는 주소 */
function callbackUrl(query: string) {
  const origin = typeof window === 'undefined' ? 'http://localhost:4700' : window.location.origin;
  return `${origin}/api/calendar/callback?${query}`;
}

function error(status: number, errorCode: string, errorMessage: string) {
  return HttpResponse.json({ errorCode, errorMessage }, { status });
}

const alreadyConnected = () => error(409, 'CALENDAR_ALREADY_CONNECTED', '이미 캘린더를 연동했습니다.');
const inProgress = () => error(409, 'CALENDAR_OPERATION_IN_PROGRESS', '캘린더 연동 작업이 진행 중입니다.');
const externalError = () => error(503, 'EXTERNAL_SERVICE_ERROR', 'Google 응답에 실패했습니다.');

/** 흐름 프리셋: 서버처럼 지금 상태로 막는다 */
function blockedByFlow() {
  if (flow.status === 'CONNECTED') return alreadyConnected();
  if (flow.status === 'PENDING' || flow.status === 'DISCONNECTING' || flow.status === 'DISCONNECT_UNCONFIRMED') {
    return inProgress();
  }
  return null;
}

export const calendarHandlers = mockClient.createHandlerGroup('/api/me/calendar-connection', [
  {
    method: 'GET',
    path: '/',
    presets: [
      { label: '흐름 따라가기 (연동 전에서 시작)', status: 200, response: () => flowConnection() },
      { label: '연동 전 (NOT_CONNECTED)', status: 200, response: () => connection('NOT_CONNECTED') },
      { label: '연동 처리 중 (PENDING)', status: 200, response: () => connection('PENDING') },
      { label: '연동 중 (CONNECTED)', status: 200, response: () => connection('CONNECTED') },
      { label: '권한 취소됨 (REVOKED)', status: 200, response: () => connection('REVOKED') },
      { label: '연동 최종 실패 (FAILED)', status: 200, response: () => connection('FAILED') },
      { label: '해제 처리 중 (DISCONNECTING)', status: 200, response: () => connection('DISCONNECTING') },
      {
        label: '해제 결과 미확인 (DISCONNECT_UNCONFIRMED)',
        status: 200,
        response: () => connection('DISCONNECT_UNCONFIRMED'),
      },
    ],
  },
  {
    method: 'POST',
    path: '/authorization',
    presets: [
      {
        label: '동의 화면 주소 (바로 허용으로 돌아옴)',
        status: 200,
        response: () =>
          blockedByFlow() ?? { authorizationUrl: callbackUrl('code=mock-calendar-code&state=mock-calendar-state') },
      },
      {
        label: 'Google 에서 권한 거절',
        status: 200,
        response: () => ({ authorizationUrl: callbackUrl('error=access_denied&state=mock-calendar-state') }),
      },
      { label: '이미 연동 (409)', status: 409, response: alreadyConnected },
      { label: '작업 진행 중 (409)', status: 409, response: inProgress },
      {
        label: '캘린더 OAuth 설정 없음 (503)',
        status: 503,
        response: externalError,
      },
    ],
  },
  {
    method: 'POST',
    path: '/',
    presets: [
      {
        label: '접수 (202 PENDING)',
        status: 202,
        response: () => {
          const blocked = blockedByFlow();
          if (blocked) return blocked;
          flow.reconnected = flow.previouslyConnected;
          flow.status = 'PENDING';
          flow.pendingSince = Date.now();
          return { status: 'PENDING', reconnected: flow.reconnected };
        },
      },
      {
        label: '캘린더 권한 빠짐 (400 CALENDAR_SCOPE_MISSING)',
        status: 400,
        response: () => error(400, 'CALENDAR_SCOPE_MISSING', '캘린더 권한이 허용되지 않았습니다.'),
      },
      { label: '이미 연동 (409)', status: 409, response: alreadyConnected },
      { label: '작업 진행 중 (409)', status: 409, response: inProgress },
      { label: 'Google 오류 (503)', status: 503, response: externalError },
    ],
  },
  {
    method: 'DELETE',
    path: '/',
    presets: [
      {
        label: '해제 완료 (200)',
        status: 200,
        response: () => {
          if (flow.status === 'PENDING' || flow.status === 'DISCONNECTING') return inProgress();
          if (flow.status === 'CONNECTED' || flow.status === 'DISCONNECT_UNCONFIRMED') flow.status = 'NOT_CONNECTED';
          return { status: flow.status };
        },
      },
      {
        label: '해제 결과 미확인 (503 CALENDAR_DISCONNECT_UNCONFIRMED)',
        status: 503,
        response: () => {
          flow.status = 'DISCONNECT_UNCONFIRMED';
          return error(503, 'CALENDAR_DISCONNECT_UNCONFIRMED', '연동 해제 결과를 확인하지 못했습니다.');
        },
      },
      { label: '작업 진행 중 (409)', status: 409, response: inProgress },
      {
        label: '서버 오류 (500)',
        status: 500,
        response: () => error(500, 'INTERNAL_SERVER_ERROR', '서버 오류가 발생했습니다.'),
      },
    ],
  },
]);
