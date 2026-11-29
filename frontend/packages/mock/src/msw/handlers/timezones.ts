import { isNamedTimeZone } from '@studyclub/utils';
import { HttpResponse } from 'msw';
import { mockClient, type MockResolveContext } from '../utils';

const saved = new Map<string, string>();
function actor() {
  try {
    return JSON.parse(localStorage.getItem('bo_user') ?? '{}') as { id?: number; timeZone?: string };
  } catch {
    return {};
  }
}
function setting() {
  const user = actor();
  const timeZone = saved.get(String(user.id)) ?? null;
  return {
    timeZone,
    profileTimeZone: user.timeZone ?? null,
    effectiveDisplayTimeZone: timeZone ?? user.timeZone ?? 'Asia/Seoul',
  };
}
export const timeZoneHandlers = mockClient.createHandlerGroup('/api/admin', [
  {
    method: 'GET',
    path: '/member-time-zones',
    presets: [
      {
        label: '정상',
        status: 200,
        response: () => ({
          asOf: new Date().toISOString(),
          items: [
            'Asia/Seoul',
            'America/New_York',
            'America/Los_Angeles',
            'America/Toronto',
            'America/Vancouver',
            'Australia/Sydney',
          ].map((timeZone, i) => ({ timeZone, memberCount: 12 - i })),
        }),
      },
    ],
  },
  { method: 'GET', path: '/me/display-time-zone', presets: [{ label: '정상', status: 200, response: setting }] },
  {
    method: 'PATCH',
    path: '/me/display-time-zone',
    presets: [
      {
        label: '정상',
        status: 200,
        response: async ({ request }: MockResolveContext) => {
          const { timeZone } = await request.json();
          if (!isNamedTimeZone(timeZone))
            return HttpResponse.json({ errorMessage: '유효한 시간대를 선택해 주세요.' }, { status: 400 });
          saved.set(String(actor().id), timeZone);
          return setting();
        },
      },
    ],
  },
]);
