import { HttpResponse } from 'msw';

import {
  mockCancelRegistration,
  mockEventDetail,
  mockEventList,
  mockMyEvents,
  mockRegistrationMe,
  mockSubmitRegistration,
} from '../data/events';
import { mockClient, readSessionUser, type MockResolveContext } from '../utils';

function mockViewerZone(request: Request) {
  const deviceZone = new URL(request.url).searchParams.get('timeZone') ?? 'Asia/Seoul';
  try {
    const profileZone = readSessionUser()?.timeZone;
    if (typeof profileZone === 'string') {
      return new Intl.DateTimeFormat('en', { timeZone: profileZone }).resolvedOptions().timeZone;
    }
  } catch {
    // 저장된 프로필 값이 유효하지 않으면 기기 시간대로 표시한다.
  }
  return deviceZone;
}

export const eventsHandlers = mockClient.createHandlerGroup('/api/events', [
  {
    method: 'GET',
    path: '',
    presets: [
      {
        label: '목록',
        status: 200,
        response: ({ request }: MockResolveContext) => mockEventList(mockViewerZone(request)),
      },
    ],
  },
  {
    method: 'GET',
    path: '/:eventId',
    presets: [
      {
        label: '상세',
        status: 200,
        response: ({ params, request }: MockResolveContext) => {
          const id = Number(params.eventId);
          const detail = mockEventDetail(id, mockViewerZone(request));
          if (!detail) return HttpResponse.json({ errorCode: 'NOT_FOUND', errorMessage: 'Not found' }, { status: 404 });
          return detail;
        },
      },
    ],
  },
  {
    method: 'POST',
    path: '/:eventId/registrations',
    presets: [
      {
        label: '신청',
        status: 201,
        response: async ({ params, request }: MockResolveContext) => {
          const eventId = Number(params.eventId);
          const body = (await request.json()) as {
            channel: 'ONLINE' | 'OFFLINE';
            answers: Record<string, string[]>;
          };
          const id = mockSubmitRegistration(eventId, body.channel, body.answers);
          if (!id) return HttpResponse.json({ errorCode: 'NOT_FOUND', errorMessage: 'Not found' }, { status: 404 });
          const detail = mockRegistrationMe(eventId, id);
          return HttpResponse.json(detail, { status: 201, headers: { Location: `/api/events/${eventId}/registrations/me` } });
        },
      },
    ],
  },
  {
    method: 'GET',
    path: '/:eventId/registrations/me',
    presets: [
      {
        label: '내 신청서',
        status: 200,
        response: ({ params }: MockResolveContext) => {
          const eventId = Number(params.eventId);
          const detail = mockEventDetail(eventId);
          const reg = detail?.myRegistration;
          if (!reg) return HttpResponse.json({ errorCode: 'NOT_FOUND', errorMessage: 'Not found' }, { status: 404 });
          return mockRegistrationMe(eventId, reg.registrationId);
        },
      },
    ],
  },
  {
    method: 'DELETE',
    path: '/:eventId/registrations/me',
    presets: [
      {
        label: '본인 취소',
        status: 200,
        response: ({ params, request }: MockResolveContext) => {
          const eventId = Number(params.eventId);
          const url = new URL(request.url);
          const registrationId = Number(url.searchParams.get('registrationId'));
          if (!mockCancelRegistration(registrationId)) {
            return HttpResponse.json({ errorCode: 'NOT_FOUND', errorMessage: 'Not found' }, { status: 404 });
          }
          return mockRegistrationMe(eventId, registrationId);
        },
      },
    ],
  },
]);

export const myEventsHandlers = mockClient.createHandlerGroup('/api/me', [
  {
    method: 'GET',
    path: '/events',
    presets: [{ label: '내 행사', status: 200, response: () => mockMyEvents() }],
  },
]);