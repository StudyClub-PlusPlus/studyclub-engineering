import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  usePathname: () => '/ko/studies',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const member = {
  id: 1,
  email: 'crew@example.com',
  nickname: '크루',
  picture: null,
  role: 'MEMBER',
  timeZone: 'Asia/Seoul',
  onboardingCompletedAt: '2026-01-01T00:00:00Z',
};
const account = (over: Record<string, unknown> = {}) => ({
  ...member,
  role: 'ADMIN',
  realName: null,
  jobTitle: null,
  countryCode: null,
  city: null,
  profileCompleted: true,
  ...over,
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const fetchMock = vi.fn<typeof fetch>();

const store = (user: object) => localStorage.setItem('sc_user', JSON.stringify(user));
const stored = () => JSON.parse(localStorage.getItem('sc_user') ?? 'null');
const meCalls = () => fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/api/me')).length;
const backoffice = () => screen.queryByRole('link', { name: '백오피스' });

/** 모듈을 새로 읽는 것이 새로고침에 해당한다 */
async function open() {
  vi.resetModules();
  const { RoleSync } = await import('./RoleSync');
  const { NavAuth } = await import('./NavAuth');
  const view = render(
    <>
      <NavAuth locale='ko' />
      <RoleSync />
    </>,
  );
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  return { view, RoleSync };
}
const openMenu = () => fireEvent.click(screen.getByRole('button', { name: /크루/ }));

beforeEach(() => {
  localStorage.clear();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => json(account()));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// 모듈을 새로 읽는 첫 import 가 느려 기본 5초를 넘는다
describe('화면을 열 때의 권한 확인', { timeout: 60_000 }, () => {
  it('로그인해 둔 사람이 캡틴이 됐으면 새로고침 때 백오피스가 보이고 저장한 권한이 바뀐다', async () => {
    store(member);
    await open();
    openMenu();

    await waitFor(() => expect(backoffice()).toBeInTheDocument());
    expect(stored()).toEqual({ ...member, role: 'ADMIN' });
  });

  it('캡틴 권한이 해제됐으면 백오피스가 사라진다', async () => {
    store({ ...member, role: 'ADMIN' });
    fetchMock.mockImplementation(async () => json(account({ role: 'MEMBER' })));
    await open();
    openMenu();

    expect(backoffice()).not.toBeInTheDocument();
    expect(stored().role).toBe('MEMBER');
  });

  it('결과가 오기 전에는 저장된 권한대로 보이고, 열어 둔 메뉴가 결과를 따라간다', async () => {
    store(member);
    let respond: (res: Response) => void = () => {};
    fetchMock.mockImplementation(() => new Promise<Response>((resolve) => (respond = resolve)));
    await open();
    openMenu();
    expect(backoffice()).not.toBeInTheDocument();

    await act(async () => respond(json(account())));

    await waitFor(() => expect(backoffice()).toBeInTheDocument());
  });

  it('다시 마운트하거나 메뉴를 열어도 한 번만 부른다', async () => {
    store(member);
    const { view, RoleSync } = await open();
    view.unmount();
    render(<RoleSync />);

    expect(meCalls()).toBe(1);
  });

  it.each([
    ['비로그인', null],
    ['온보딩 미완료', { ...member, onboardingCompletedAt: null }],
    ['로컬 미리보기', { ...member, id: 0 }],
  ])('%s 상태에서는 부르지 않는다', async (_, user) => {
    if (user) store(user);
    await open();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('로그인하지 않고 연 화면에서 로그인해도 부르지 않는다', async () => {
    const { view, RoleSync } = await open();
    store(member);
    view.unmount();
    render(<RoleSync />);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['네트워크 오류', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['서버 오류', async () => json({ errorMessage: '서버 오류' }, 500)],
    ['로그인 만료 401', async () => json({ errorMessage: '만료' }, 401)],
  ])('%s 면 저장된 권한대로 보이고 로그인 상태가 유지된다', async (_, respond) => {
    store({ ...member, role: 'ADMIN' });
    fetchMock.mockImplementation(respond);
    await open();
    openMenu();

    expect(backoffice()).toBeInTheDocument();
    expect(stored()).toEqual({ ...member, role: 'ADMIN' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/auth/logout'))).toBe(false);
  });

  it('응답이 저장된 계정과 다른 계정이면 저장하지 않는다', async () => {
    store(member);
    fetchMock.mockImplementation(async () => json(account({ id: 2 })));
    await open();

    expect(stored()).toEqual(member);
  });

  it('기다리는 동안 로그아웃했으면 계정을 되살리지 않는다', async () => {
    store(member);
    let respond: (res: Response) => void = () => {};
    fetchMock.mockImplementation(() => new Promise<Response>((resolve) => (respond = resolve)));
    await open();
    localStorage.removeItem('sc_user');

    await act(async () => respond(json(account())));

    expect(stored()).toBeNull();
  });

  it('권한이 같으면 다시 저장하지 않는다', async () => {
    store({ ...member, role: 'ADMIN' });
    const changed = vi.fn();
    window.addEventListener('sc:user-changed', changed);
    await open();
    window.removeEventListener('sc:user-changed', changed);

    expect(meCalls()).toBe(1);
    expect(changed).not.toHaveBeenCalled();
  });
});
