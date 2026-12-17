// @vitest-environment node
import { NextRequest } from 'next/server';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let middleware: typeof import('./middleware').middleware;

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv('AUTH_COOKIE_ENV', 'stage');
  vi.stubEnv('BO_DEV_BYPASS_AUTH', '0');
  ({ middleware } = await import('./middleware'));
});

afterEach(() => vi.unstubAllEnvs());

it.each([undefined, 'server-rejected-token'])('로그인은 쿠키(%s)가 남아 있어도 대시보드로 보내지 않는다', (token) => {
  const request = new NextRequest('https://back-office-stage.studyclub.life/login?next=%2Ffeedbacks', {
    headers: token ? { cookie: `bo_stage_access_token=${token}` } : {},
  });
  const response = middleware(request);
  expect(response.headers.get('location')).toBeNull();
  expect(response.headers.get('x-middleware-next')).toBe('1');
});

it('액세스 쿠키가 만료된 보호 화면은 로그인 대신 갱신 라우트로 보낸다 (refresh 쿠키는 미들웨어에 안 보인다)', () => {
  const response = middleware(new NextRequest('https://back-office-stage.studyclub.life/feedbacks?page=2'));
  expect(response.status).toBe(307);
  expect(response.headers.get('location')).toBe(
    'https://back-office-stage.studyclub.life/api/auth/refresh?next=%2Ffeedbacks%3Fpage%3D2',
  );
});

it('보호 화면의 쿠키는 해당 환경 이름으로만 확인한다', () => {
  const request = new NextRequest('https://back-office-stage.studyclub.life/feedbacks', {
    headers: { cookie: 'bo_access_token=production-token' },
  });
  expect(middleware(request).status).toBe(307);
  request.cookies.set('bo_stage_access_token', 'stage-token');
  expect(middleware(request).headers.get('x-middleware-next')).toBe('1');
});

it('비로그인 사용자가 신청 알림으로 오면 갱신과 로그인을 거쳐도 탭과 알림 번호가 next에 남는다', async () => {
  const { GET } = await import('./app/api/auth/refresh/route');
  const { safeNext } = await import('./lib/safe-next');
  const path = '/studies/7?tab=crew&notification=31';
  const request = new NextRequest(new URL(path, 'https://back-office-stage.studyclub.life'));
  const refreshUrl = new URL(middleware(request).headers.get('location')!);
  expect(refreshUrl.pathname).toBe('/api/auth/refresh');
  const response = await GET(new NextRequest(refreshUrl));
  const loginUrl = new URL(response.headers.get('location')!, request.url);
  expect(loginUrl.pathname).toBe('/login');
  expect(safeNext(loginUrl.searchParams.get('next'))).toBe(path);
});
