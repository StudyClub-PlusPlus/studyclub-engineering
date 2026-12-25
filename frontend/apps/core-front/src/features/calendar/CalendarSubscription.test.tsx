import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CalendarSubscription } from './CalendarSubscription';
import { CALENDAR_OAUTH_SOURCE } from './oauth-popup';
import { connectCalendar, disconnectCalendar, getCalendarConnection, startCalendarAuthorization } from './repository';
import type { CalendarConnection, CalendarStatus } from './response-schema';
import { clearSession } from '@/features/auth/auth';
import { track } from '@/lib/analytics';
import { ApiError } from '@/lib/http';

vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));
vi.mock('@/features/auth/auth', () => ({ clearSession: vi.fn() }));
vi.mock('./repository', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./repository')>()),
  getCalendarConnection: vi.fn(),
  startCalendarAuthorization: vi.fn(),
  connectCalendar: vi.fn(),
  disconnectCalendar: vi.fn(),
}));

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth?state=s';

function connection(status: CalendarStatus, overrides: Partial<CalendarConnection> = {}): CalendarConnection {
  return {
    status,
    previouslyConnected: status !== 'NOT_CONNECTED',
    reconnected: false,
    googleEmail: status === 'CONNECTED' ? 'study@example.com' : null,
    studyCount: 3,
    meetingCount: 18,
    studies: [
      { studyId: 12, title: 'DDIA 2판 수요일반' },
      { studyId: 15, title: '알고리즘 토요일반' },
      { studyId: 21, title: 'CS 스터디' },
    ],
    actions: {
      connect: status === 'NOT_CONNECTED' || status === 'REVOKED',
      retry: status === 'FAILED',
      disconnect: status === 'CONNECTED' || status === 'DISCONNECT_UNCONFIRMED',
    },
    ...overrides,
  };
}

function apiError(status: number, errorCode: string) {
  return new ApiError(status, errorCode, { errorCode, errorMessage: errorCode });
}

type FakePopup = { closed: boolean; close: () => void; location: { href: string } };
let popup: FakePopup;

function renderCalendar(locale: 'ko' | 'en' = 'ko', accountId = 1) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (id: number) => (
    <QueryClientProvider client={client}>
      <CalendarSubscription locale={locale} accountId={id} />
    </QueryClientProvider>
  );
  const view = render(tree(accountId));
  return { client, switchAccount: (id: number) => view.rerender(tree(id)) };
}

async function openDialog(name = '구글 캘린더 연동') {
  fireEvent.click(screen.getByRole('button', { name }));
  await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
}

function postFromPopup(data: unknown, { origin = window.location.origin, source = popup as unknown } = {}) {
  const event = new MessageEvent('message', { data, origin });
  Object.defineProperty(event, 'source', { value: source });
  act(() => {
    window.dispatchEvent(event);
  });
}

/** 「연동하기」를 누르고 동의 팝업이 구글 주소로 넘어갈 때까지 기다린다 */
async function startConnect(name = '연동하기') {
  fireEvent.click(await screen.findByRole('button', { name }));
  await waitFor(() => expect(popup.location.href).toBe(AUTH_URL));
}

beforeEach(() => {
  vi.clearAllMocks();
  popup = {
    closed: false,
    close() {
      this.closed = true;
    },
    location: { href: '' },
  };
  vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
  vi.mocked(startCalendarAuthorization).mockResolvedValue({ authorizationUrl: AUTH_URL });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('상태별 화면 문구', () => {
  it('연동 전: 연동할 스터디 · 일정 수를 서버 응답으로 보이고 「연동하기」를 둔다', async () => {
    vi.mocked(getCalendarConnection).mockResolvedValue(connection('NOT_CONNECTED'));
    renderCalendar();
    await openDialog();
    expect(await screen.findByText('연동할 스터디 3개')).toBeInTheDocument();
    expect(screen.getByText('캘린더에 표시될 일정 18개')).toBeInTheDocument();
    expect(
      screen.getByText('연동하면 구글 캘린더의 ‘StudyClub’에서 참여 중인 모든 스터디의 내 분반 일정을 볼 수 있어요.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '연동하기' })).toBeInTheDocument();
  });

  it('연동 전 (영문)', async () => {
    vi.mocked(getCalendarConnection).mockResolvedValue(connection('NOT_CONNECTED', { studyCount: 1, meetingCount: 1 }));
    renderCalendar('en');
    await openDialog('Connect Google Calendar');
    expect(await screen.findByText('1 study to connect')).toBeInTheDocument();
    expect(screen.getByText('1 event will appear on your calendar')).toBeInTheDocument();
    expect(
      screen.getByText('You’ll find sessions from all your study groups in the “StudyClub” calendar in Google Calendar.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Connect' })).toBeInTheDocument();
  });

  it('연동 중: 스터디 이름 두 개와 「외 K개」, 연동 계정, 해제 안내를 보인다', async () => {
    vi.mocked(getCalendarConnection).mockResolvedValue(connection('CONNECTED'));
    renderCalendar();
    await openDialog();
    expect(await screen.findByText('스터디 3개 연동 중')).toBeInTheDocument();
    expect(screen.getByText('DDIA 2판 수요일반, 알고리즘 토요일반 외 1개')).toBeInTheDocument();
    expect(screen.getByText('study@example.com')).toHaveAttribute('data-clarity-mask', 'true');
    expect(
      screen.getByText('이미 추가된 일정은 구글 캘린더에 남아요. 앞으로 추가되는 회차나 시간 변경은 반영되지 않아요.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '연동 해제' })).toBeInTheDocument();
  });

  it('연동 중 (영문)', async () => {
    vi.mocked(getCalendarConnection).mockResolvedValue(connection('CONNECTED'));
    renderCalendar('en');
    await openDialog('Connect Google Calendar');
    expect(await screen.findByText('3 studies connected')).toBeInTheDocument();
    expect(screen.getByText('DDIA 2판 수요일반, 알고리즘 토요일반 and 1 more')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeInTheDocument();
  });

  it.each([
    ['ko', 'Google 캘린더 연결이 끊어졌어요.', '스터디 일정을 계속 반영하려면 다시 연동해 주세요.', '다시 연동하기'],
    ['en', 'Your Google Calendar connection was lost.', 'Reconnect to keep your study schedule up to date.', 'Reconnect'],
  ] as const)('권한 취소 (%s)', async (locale, heading, body, button) => {
    vi.mocked(getCalendarConnection).mockResolvedValue(connection('REVOKED'));
    renderCalendar(locale);
    await openDialog(locale === 'ko' ? '구글 캘린더 연동' : 'Connect Google Calendar');
    expect(await screen.findByText(heading)).toBeInTheDocument();
    expect(screen.getByText(body)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: button })).toBeInTheDocument();
    expect(screen.queryByText(/연동 중$/)).not.toBeInTheDocument();
  });

  it.each([
    ['ko', '캘린더를 연동하고 있어요', '스터디 일정을 구글 캘린더에 등록하고 있어요. 창을 닫아도 계속 진행돼요.', '닫기'],
    [
      'en',
      'Connecting your calendar',
      'We’re adding your study sessions to Google Calendar. This will continue even if you close this window.',
      'Close',
    ],
  ] as const)('연동 처리 중 (%s): 「닫기」만 있다', async (locale, heading, body, close) => {
    vi.mocked(getCalendarConnection).mockResolvedValue(connection('PENDING'));
    renderCalendar(locale);
    await openDialog(locale === 'ko' ? '구글 캘린더 연동' : 'Connect Google Calendar');
    expect(await screen.findByText(heading)).toBeInTheDocument();
    expect(screen.getByText(body)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: close }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /연동하기|다시 시도|연동 해제|Connect$|Try again|Disconnect/ })).toBeNull();
  });

  it.each([
    ['ko', '캘린더 연동을 해제하고 있어요', '잠시만 기다려 주세요.', '해제 중…'],
    ['en', 'Disconnecting your calendar', 'Please wait a moment.', 'Disconnecting…'],
  ] as const)('해제 처리 중 (%s): 비활성 「해제 중…」', async (locale, heading, body, button) => {
    vi.mocked(getCalendarConnection).mockResolvedValue(connection('DISCONNECTING'));
    renderCalendar(locale);
    await openDialog(locale === 'ko' ? '구글 캘린더 연동' : 'Connect Google Calendar');
    expect(await screen.findByText(heading)).toBeInTheDocument();
    expect(screen.getByText(body)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: button })).toBeDisabled();
  });

  it.each([
    ['ko', '캘린더를 연동하지 못했어요', '잠시 후 다시 시도해 주세요.', '다시 시도'],
    ['en', 'Couldn’t connect your calendar', 'Please try again in a moment.', 'Try again'],
  ] as const)('최종 실패 (%s): 「다시 시도」는 서버를 부르지 않고 연동 전 화면으로 돌아간다', async (locale, heading, body, retry) => {
    vi.mocked(getCalendarConnection).mockResolvedValue(connection('FAILED'));
    renderCalendar(locale);
    await openDialog(locale === 'ko' ? '구글 캘린더 연동' : 'Connect Google Calendar');
    expect(await screen.findByText(heading)).toBeInTheDocument();
    expect(screen.getByText(body)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: retry }));
    expect(screen.getByRole('button', { name: locale === 'ko' ? '연동하기' : 'Connect' })).toBeInTheDocument();
    expect(startCalendarAuthorization).not.toHaveBeenCalled();
  });

  it.each([
    [
      'ko',
      '캘린더 연동을 해제하지 못했어요',
      '연동 해제를 완료했는지 확인하지 못했어요. 잠시 후 다시 시도해 주세요.',
      '다시 시도',
    ],
    [
      'en',
      'Couldn’t disconnect your calendar',
      'We couldn’t confirm whether disconnection finished. Try again in a moment.',
      'Try again',
    ],
  ] as const)('해제 결과 미확인 (%s)', async (locale, heading, body, retry) => {
    vi.mocked(getCalendarConnection).mockResolvedValue(connection('DISCONNECT_UNCONFIRMED'));
    renderCalendar(locale);
    await openDialog(locale === 'ko' ? '구글 캘린더 연동' : 'Connect Google Calendar');
    expect(await screen.findByText(heading)).toBeInTheDocument();
    expect(screen.getByText(body)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: retry })).toHaveAttribute('data-variant', 'destructive');
  });
});

describe('버튼은 서버 actions 로 그린다', () => {
  it('actions.connect 가 false 면 연동 전이어도 「연동하기」가 없다', async () => {
    vi.mocked(getCalendarConnection).mockResolvedValue(
      connection('NOT_CONNECTED', { actions: { connect: false, retry: false, disconnect: false } }),
    );
    renderCalendar();
    await openDialog();
    await screen.findByText('연동할 스터디 3개');
    expect(screen.queryByRole('button', { name: '연동하기' })).not.toBeInTheDocument();
  });

  it('actions.disconnect 가 false 면 연동 중이어도 「연동 해제」가 없다', async () => {
    vi.mocked(getCalendarConnection).mockResolvedValue(
      connection('CONNECTED', { actions: { connect: false, retry: false, disconnect: false } }),
    );
    renderCalendar();
    await openDialog();
    await screen.findByText('스터디 3개 연동 중');
    expect(screen.queryByRole('button', { name: '연동 해제' })).not.toBeInTheDocument();
  });

  it('actions.retry 가 false 면 실패 안내에 「다시 시도」가 없다', async () => {
    vi.mocked(getCalendarConnection).mockResolvedValue(
      connection('FAILED', { actions: { connect: false, retry: false, disconnect: false } }),
    );
    renderCalendar();
    await openDialog();
    await screen.findByText('캘린더를 연동하지 못했어요');
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument();
  });
});

// 폴링은 진짜 시계로 본다. 가짜 타이머는 React 의 작업 예약까지 멈춰 화면이 갱신되지 않는다
describe('처리 중 폴링', { timeout: 15_000 }, () => {
  const POLL_WAIT = { timeout: 4500 };
  /** 조회마다 부른 시각을 남긴다 */
  function respondWith(...responses: CalendarConnection[]) {
    const calledAt: number[] = [];
    vi.mocked(getCalendarConnection).mockImplementation(async () => {
      calledAt.push(Date.now());
      return responses[Math.min(calledAt.length, responses.length) - 1]!;
    });
    return calledAt;
  }

  it.each([
    [false, '‘StudyClub’ 캘린더를 추가했어요'],
    [true, '‘StudyClub’ 캘린더를 다시 연동했어요'],
  ])('열려 있는 동안 3초마다 다시 읽고, 완료되면 reconnected=%s 에 맞는 안내를 보인다', async (reconnected, message) => {
    const calledAt = respondWith(connection('PENDING'), connection('CONNECTED', { reconnected }));
    renderCalendar();
    await openDialog();
    expect(await screen.findByText('캘린더를 연동하고 있어요')).toBeInTheDocument();
    expect(await screen.findByText(message, undefined, POLL_WAIT)).toBeInTheDocument();
    expect(calledAt).toHaveLength(2);
    expect(calledAt[1]! - calledAt[0]!).toBeGreaterThanOrEqual(2900);
    expect(screen.getByText('구글 캘린더에서 ‘StudyClub’을 선택하면 내 분반 일정을 볼 수 있어요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '확인' })).toBeInTheDocument();
  });

  it('완료 안내 (영문)', async () => {
    respondWith(connection('PENDING'), connection('CONNECTED'));
    renderCalendar('en');
    await openDialog('Connect Google Calendar');
    expect(await screen.findByText('Your “StudyClub” calendar has been added', undefined, POLL_WAIT)).toBeInTheDocument();
    expect(screen.getByText('Find your study sessions in “StudyClub” in Google Calendar.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
  });

  it('팝업을 닫으면 폴링을 멈추고, 닫혀 있는 동안 끝난 작업으로 완료 안내를 띄우지 않는다', async () => {
    const calledAt = respondWith(connection('PENDING'), connection('CONNECTED'));
    renderCalendar();
    await openDialog();
    await screen.findByText('캘린더를 연동하고 있어요');
    fireEvent.click(screen.getAllByRole('button', { name: '닫기' }).at(-1)!);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 3500));
    expect(calledAt).toHaveLength(1);
    expect(disconnectCalendar).not.toHaveBeenCalled();

    await openDialog();
    expect(await screen.findByText('스터디 3개 연동 중')).toBeInTheDocument();
    expect(calledAt).toHaveLength(2);
    expect(screen.queryByText('‘StudyClub’ 캘린더를 추가했어요')).not.toBeInTheDocument();
  });

  it('처리 중에서 최종 실패가 되면 실패 안내를 보이고 error 로 계측한다', async () => {
    respondWith(connection('PENDING'), connection('FAILED'));
    renderCalendar();
    await openDialog();
    expect(await screen.findByText('캘린더를 연동하지 못했어요', undefined, POLL_WAIT)).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith({ name: 'Calendar Connect Failed', props: { reason: 'error' } });
  });

  it('해제 처리 중에서 연동 전이 되면 해제 완료 안내를 보인다', async () => {
    respondWith(connection('DISCONNECTING'), connection('NOT_CONNECTED'));
    renderCalendar();
    await openDialog();
    expect(await screen.findByText('캘린더 연동을 해제했어요', undefined, POLL_WAIT)).toBeInTheDocument();
    expect(screen.getByText('이미 추가된 일정은 구글 캘린더에 남아 있어요.')).toBeInTheDocument();
  });

  it('연동 중이면 폴링하지 않는다', async () => {
    const calledAt = respondWith(connection('CONNECTED'));
    renderCalendar();
    await openDialog();
    await screen.findByText('스터디 3개 연동 중');
    await new Promise((resolve) => setTimeout(resolve, 3500));
    expect(calledAt).toHaveLength(1);
  });
});

describe('연동하기', () => {
  beforeEach(() => {
    vi.mocked(getCalendarConnection).mockResolvedValue(connection('NOT_CONNECTED'));
  });

  it('누르면 계측하고, 우리가 연 팝업이 같은 출처에서 보낸 code 만 서버로 보낸 뒤 처리 중 화면으로 바꾼다', async () => {
    vi.mocked(connectCalendar).mockResolvedValue({ status: 'PENDING', reconnected: false });
    renderCalendar();
    await openDialog();
    await startConnect();
    expect(track).toHaveBeenCalledWith({ name: 'Calendar Connect Clicked', props: { surface: 'my_joined' } });

    const message = { source: CALENDAR_OAUTH_SOURCE, code: 'c-1', state: 's-1', error: '' };
    postFromPopup(message, { origin: 'https://evil.example' });
    postFromPopup(message, { source: window });
    postFromPopup({ ...message, source: 'studyclub-oauth' });
    expect(connectCalendar).not.toHaveBeenCalled();

    postFromPopup(message);
    await waitFor(() => expect(connectCalendar).toHaveBeenCalledWith({ code: 'c-1', state: 's-1' }));
    expect(await screen.findByText('캘린더를 연동하고 있어요')).toBeInTheDocument();
    expect(popup.closed).toBe(true);
  });

  it('동의 전에 팝업을 닫으면 서버를 부르지 않고 연동 전 화면에 남아 cancelled 로 계측한다', async () => {
    renderCalendar();
    await openDialog();
    await startConnect();
    popup.closed = true;
    await waitFor(() =>
      expect(track).toHaveBeenCalledWith({ name: 'Calendar Connect Failed', props: { reason: 'cancelled' } }),
    );
    expect(connectCalendar).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '연동하기' })).toBeInTheDocument();
    expect(screen.queryByText('캘린더를 연동하려면 Google에서 권한을 허용해 주세요.')).not.toBeInTheDocument();
  });

  it('권한을 거절하면 거절 안내를 보이고 denied 로 계측한다', async () => {
    renderCalendar();
    await openDialog();
    await startConnect();
    postFromPopup({ source: CALENDAR_OAUTH_SOURCE, code: '', state: 's', error: 'access_denied' });
    expect(await screen.findByText('캘린더를 연동하려면 Google에서 권한을 허용해 주세요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '연동하기' })).toBeInTheDocument();
    expect(connectCalendar).not.toHaveBeenCalled();
    expect(track).toHaveBeenCalledWith({ name: 'Calendar Connect Failed', props: { reason: 'denied' } });
  });

  it('권한 거절 안내 (영문)', async () => {
    renderCalendar('en');
    await openDialog('Connect Google Calendar');
    await startConnect('Connect');
    postFromPopup({ source: CALENDAR_OAUTH_SOURCE, code: '', state: 's', error: 'access_denied' });
    expect(await screen.findByText('To connect your calendar, allow access when Google asks.')).toBeInTheDocument();
  });

  it('서버가 캘린더 권한 누락(400)을 주면 거절과 같이 안내한다', async () => {
    vi.mocked(connectCalendar).mockRejectedValue(apiError(400, 'CALENDAR_SCOPE_MISSING'));
    renderCalendar();
    await openDialog();
    await startConnect();
    postFromPopup({ source: CALENDAR_OAUTH_SOURCE, code: 'c', state: 's', error: '' });
    expect(await screen.findByText('캘린더를 연동하려면 Google에서 권한을 허용해 주세요.')).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith({ name: 'Calendar Connect Failed', props: { reason: 'denied', http_status: 400 } });
  });

  it('접수 전 즉시 실패(503)는 실패 안내와 「다시 시도」를 보이고 상태 코드와 함께 계측한다', async () => {
    vi.mocked(connectCalendar).mockRejectedValue(apiError(503, 'EXTERNAL_SERVICE_ERROR'));
    renderCalendar();
    await openDialog();
    await startConnect();
    postFromPopup({ source: CALENDAR_OAUTH_SOURCE, code: 'c', state: 's', error: '' });
    expect(await screen.findByText('캘린더를 연동하지 못했어요')).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith({ name: 'Calendar Connect Failed', props: { reason: 'error', http_status: 503 } });
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(screen.getByRole('button', { name: '연동하기' })).toBeInTheDocument();
  });

  it('동의 화면 주소를 못 받으면(503) 팝업을 닫고 실패 안내를 보인다', async () => {
    vi.mocked(startCalendarAuthorization).mockRejectedValue(apiError(503, 'EXTERNAL_SERVICE_ERROR'));
    renderCalendar();
    await openDialog();
    fireEvent.click(await screen.findByRole('button', { name: '연동하기' }));
    expect(await screen.findByText('캘린더를 연동하지 못했어요')).toBeInTheDocument();
    expect(popup.closed).toBe(true);
    expect(track).toHaveBeenCalledWith({ name: 'Calendar Connect Failed', props: { reason: 'error', http_status: 503 } });
  });

  it.each(['CALENDAR_ALREADY_CONNECTED', 'CALENDAR_OPERATION_IN_PROGRESS'])(
    '409 %s 면 상태를 다시 읽어 그 화면으로 바꾼다',
    async (code) => {
      vi.mocked(connectCalendar).mockRejectedValue(apiError(409, code));
      renderCalendar();
      await openDialog();
      await startConnect();
      vi.mocked(getCalendarConnection).mockResolvedValue(connection('CONNECTED'));
      postFromPopup({ source: CALENDAR_OAUTH_SOURCE, code: 'c', state: 's', error: '' });
      expect(await screen.findByText('스터디 3개 연동 중')).toBeInTheDocument();
      expect(track).not.toHaveBeenCalledWith(expect.objectContaining({ name: 'Calendar Connect Failed' }));
    },
  );

  it.each([
    ['네트워크 오류', () => new TypeError('Failed to fetch')],
    ['504', () => apiError(504, 'GATEWAY_TIMEOUT')],
  ])('연동 요청이 %s 로 끝나도 서버가 처리 중이면 실패 안내와 계측 없이 처리 중 화면을 보인다', async (_name, failure) => {
    vi.mocked(connectCalendar).mockRejectedValue(failure());
    renderCalendar();
    await openDialog();
    await startConnect();
    vi.mocked(getCalendarConnection).mockResolvedValue(connection('PENDING'));
    postFromPopup({ source: CALENDAR_OAUTH_SOURCE, code: 'c', state: 's', error: '' });
    expect(await screen.findByText('캘린더를 연동하고 있어요')).toBeInTheDocument();
    expect(screen.queryByText('캘린더를 연동하지 못했어요')).not.toBeInTheDocument();
    expect(track).not.toHaveBeenCalledWith(expect.objectContaining({ name: 'Calendar Connect Failed' }));
  });

  it('연동 요청이 504 로 끝나도 서버가 이미 연동 중이면 실패 안내와 계측 없이 연동 중 화면을 보인다', async () => {
    vi.mocked(connectCalendar).mockRejectedValue(apiError(504, 'GATEWAY_TIMEOUT'));
    renderCalendar();
    await openDialog();
    await startConnect();
    vi.mocked(getCalendarConnection).mockResolvedValue(connection('CONNECTED'));
    postFromPopup({ source: CALENDAR_OAUTH_SOURCE, code: 'c', state: 's', error: '' });
    expect(await screen.findByText('스터디 3개 연동 중')).toBeInTheDocument();
    expect(track).not.toHaveBeenCalledWith(expect.objectContaining({ name: 'Calendar Connect Failed' }));
  });

  it('네트워크 오류 뒤 서버도 연동 전이면 실패로 안내하고 계측한다', async () => {
    vi.mocked(connectCalendar).mockRejectedValue(new TypeError('Failed to fetch'));
    renderCalendar();
    await openDialog();
    await startConnect();
    postFromPopup({ source: CALENDAR_OAUTH_SOURCE, code: 'c', state: 's', error: '' });
    expect(await screen.findByText('캘린더를 연동하지 못했어요')).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith({ name: 'Calendar Connect Failed', props: { reason: 'error' } });
  });

  it('동의 화면 주소를 받을 때 401 이면 세션을 비우고 연동 실패로 계측하지 않는다', async () => {
    vi.mocked(startCalendarAuthorization).mockRejectedValue(apiError(401, 'UNAUTHORIZED'));
    renderCalendar();
    await openDialog();
    fireEvent.click(await screen.findByRole('button', { name: '연동하기' }));
    await waitFor(() => expect(clearSession).toHaveBeenCalled());
    expect(popup.closed).toBe(true);
    expect(track).not.toHaveBeenCalledWith(expect.objectContaining({ name: 'Calendar Connect Failed' }));
  });

  it('연동 요청이 401 이면 세션을 비우고 연동 실패로 계측하지 않는다', async () => {
    vi.mocked(connectCalendar).mockRejectedValue(apiError(401, 'UNAUTHORIZED'));
    renderCalendar();
    await openDialog();
    await startConnect();
    postFromPopup({ source: CALENDAR_OAUTH_SOURCE, code: 'c', state: 's', error: '' });
    await waitFor(() => expect(clearSession).toHaveBeenCalled());
    expect(screen.queryByText('캘린더를 연동하지 못했어요')).not.toBeInTheDocument();
    expect(track).not.toHaveBeenCalledWith(expect.objectContaining({ name: 'Calendar Connect Failed' }));
  });

  it('계정이 바뀌면 다른 키로 읽어 앞 계정의 이메일과 스터디가 보이지 않는다', async () => {
    vi.mocked(getCalendarConnection).mockResolvedValueOnce(connection('CONNECTED'));
    const { switchAccount } = renderCalendar('ko', 1);
    await openDialog();
    expect(await screen.findByText('study@example.com')).toBeInTheDocument();

    vi.mocked(getCalendarConnection).mockReturnValue(new Promise(() => {}));
    switchAccount(2);
    expect(await screen.findByText('불러오는 중…')).toBeInTheDocument();
    expect(screen.queryByText('study@example.com')).not.toBeInTheDocument();
    expect(screen.queryByText('DDIA 2판 수요일반, 알고리즘 토요일반 외 1개')).not.toBeInTheDocument();
  });

  it('진행 중에 다시 눌려도 한 번만 실행하고, 콜백 대기의 리스너와 타이머를 남기지 않는다', async () => {
    vi.mocked(connectCalendar).mockResolvedValue({ status: 'PENDING', reconnected: false });
    renderCalendar();
    await openDialog();
    const button = await screen.findByRole('button', { name: '연동하기' });
    const added = vi.spyOn(window, 'addEventListener');
    const removed = vi.spyOn(window, 'removeEventListener');
    const started = vi.spyOn(globalThis, 'setInterval');
    const cleared = vi.spyOn(globalThis, 'clearInterval');

    // 한 act 안에서 두 번 눌러 버튼이 비활성으로 다시 그려지기 전의 재호출을 만든다
    act(() => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    await waitFor(() => expect(popup.location.href).toBe(AUTH_URL));
    postFromPopup({ source: CALENDAR_OAUTH_SOURCE, code: 'c', state: 's', error: '' });
    await screen.findByText('캘린더를 연동하고 있어요');

    expect(window.open).toHaveBeenCalledTimes(1);
    expect(startCalendarAuthorization).toHaveBeenCalledTimes(1);
    expect(connectCalendar).toHaveBeenCalledTimes(1);
    const listeners = added.mock.calls.filter(([type]) => type === 'message').map(([, listener]) => listener);
    expect(listeners).toHaveLength(1);
    expect(removed).toHaveBeenCalledWith('message', listeners[0]);
    const timers = started.mock.calls.flatMap(([, delay], i) => (delay === 500 ? [started.mock.results[i]!.value] : []));
    expect(timers).toHaveLength(1);
    expect(cleared).toHaveBeenCalledWith(timers[0]);
  });

  it('동의 화면으로 보내기 전에 콜백을 기다리기 시작한다', async () => {
    vi.mocked(connectCalendar).mockResolvedValue({ status: 'PENDING', reconnected: false });
    let href = '';
    Object.defineProperty(popup.location, 'href', {
      get: () => href,
      set: (url: string) => {
        href = url;
        postFromPopup({ source: CALENDAR_OAUTH_SOURCE, code: 'c', state: 's', error: '' });
      },
    });
    renderCalendar();
    await openDialog();
    fireEvent.click(await screen.findByRole('button', { name: '연동하기' }));
    await waitFor(() => expect(connectCalendar).toHaveBeenCalledTimes(1));
  });
});

describe('권한 취소 뒤 다시 연동하기가 실패하면 연결 끊김 상태를 유지한다', () => {
  beforeEach(() => {
    vi.mocked(getCalendarConnection).mockResolvedValue(connection('REVOKED'));
  });

  it('창을 닫으면', async () => {
    renderCalendar();
    await openDialog();
    await startConnect('다시 연동하기');
    popup.closed = true;
    await waitFor(() =>
      expect(track).toHaveBeenCalledWith({ name: 'Calendar Connect Failed', props: { reason: 'cancelled' } }),
    );
    expect(screen.getByText('Google 캘린더 연결이 끊어졌어요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 연동하기' })).toBeInTheDocument();
  });

  it('거절하면 거절 안내를 함께 보인다', async () => {
    renderCalendar();
    await openDialog();
    await startConnect('다시 연동하기');
    postFromPopup({ source: CALENDAR_OAUTH_SOURCE, code: '', state: 's', error: 'access_denied' });
    expect(await screen.findByText('캘린더를 연동하려면 Google에서 권한을 허용해 주세요.')).toBeInTheDocument();
    expect(screen.getByText('Google 캘린더 연결이 끊어졌어요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 연동하기' })).toBeInTheDocument();
  });

  it('서버 오류가 나면', async () => {
    vi.mocked(connectCalendar).mockRejectedValue(apiError(503, 'EXTERNAL_SERVICE_ERROR'));
    renderCalendar();
    await openDialog();
    await startConnect('다시 연동하기');
    postFromPopup({ source: CALENDAR_OAUTH_SOURCE, code: 'c', state: 's', error: '' });
    await waitFor(() =>
      expect(track).toHaveBeenCalledWith({ name: 'Calendar Connect Failed', props: { reason: 'error', http_status: 503 } }),
    );
    expect(screen.getByText('Google 캘린더 연결이 끊어졌어요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 연동하기' })).toBeInTheDocument();
    expect(screen.queryByText('캘린더를 연동하지 못했어요')).not.toBeInTheDocument();
  });
});

describe('연동 해제', () => {
  beforeEach(() => {
    vi.mocked(getCalendarConnection).mockResolvedValue(connection('CONNECTED'));
  });

  it('누르면 바로 해제 처리 중으로 바꾸고, 200 이면 해제 완료 안내를 보인다', async () => {
    let resolve: (value: { status: 'NOT_CONNECTED' }) => void = () => {};
    vi.mocked(disconnectCalendar).mockReturnValue(new Promise((r) => (resolve = r)));
    renderCalendar();
    await openDialog();
    fireEvent.click(await screen.findByRole('button', { name: '연동 해제' }));
    expect(screen.getByText('캘린더 연동을 해제하고 있어요')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '해제 중…' })).toBeDisabled();

    vi.mocked(getCalendarConnection).mockResolvedValue(connection('NOT_CONNECTED'));
    await act(async () => resolve({ status: 'NOT_CONNECTED' }));
    expect(await screen.findByText('캘린더 연동을 해제했어요')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '확인' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('해제 완료 안내 (영문)', async () => {
    vi.mocked(disconnectCalendar).mockResolvedValue({ status: 'NOT_CONNECTED' });
    renderCalendar('en');
    await openDialog('Connect Google Calendar');
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByText('Calendar disconnected')).toBeInTheDocument();
    expect(screen.getByText('Your existing events are still in Google Calendar.')).toBeInTheDocument();
  });

  it('503 CALENDAR_DISCONNECT_UNCONFIRMED 면 미확인 안내를 보이고 「다시 시도」로 해제를 다시 요청한다', async () => {
    vi.mocked(disconnectCalendar)
      .mockRejectedValueOnce(apiError(503, 'CALENDAR_DISCONNECT_UNCONFIRMED'))
      .mockResolvedValueOnce({ status: 'NOT_CONNECTED' });
    renderCalendar();
    await openDialog();
    fireEvent.click(await screen.findByRole('button', { name: '연동 해제' }));
    expect(
      await screen.findByText('연동 해제를 완료했는지 확인하지 못했어요. 잠시 후 다시 시도해 주세요.'),
    ).toBeInTheDocument();
    const retry = screen.getByRole('button', { name: '다시 시도' });
    expect(retry).toHaveAttribute('data-variant', 'destructive');
    fireEvent.click(retry);
    expect(await screen.findByText('캘린더 연동을 해제했어요')).toBeInTheDocument();
    expect(disconnectCalendar).toHaveBeenCalledTimes(2);
  });

  it('서버가 해제 결과 미확인 상태를 주면 「다시 시도」로 해제를 다시 요청한다', async () => {
    vi.mocked(getCalendarConnection).mockResolvedValue(connection('DISCONNECT_UNCONFIRMED'));
    vi.mocked(disconnectCalendar).mockResolvedValue({ status: 'NOT_CONNECTED' });
    renderCalendar();
    await openDialog();
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('캘린더 연동을 해제했어요')).toBeInTheDocument();
    expect(disconnectCalendar).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['ko', '현재 연동은 유지돼요. 잠시 후 다시 시도해 주세요.'],
    ['en', 'Your calendar is still connected. Try again in a moment.'],
  ] as const)('서버가 오류로 답한 실패 (%s) 는 연동 유지 안내와 「다시 시도」를 보인다', async (locale, body) => {
    vi.mocked(disconnectCalendar)
      .mockRejectedValueOnce(apiError(500, 'INTERNAL_SERVER_ERROR'))
      .mockResolvedValueOnce({ status: 'NOT_CONNECTED' });
    renderCalendar(locale);
    await openDialog(locale === 'ko' ? '구글 캘린더 연동' : 'Connect Google Calendar');
    fireEvent.click(await screen.findByRole('button', { name: locale === 'ko' ? '연동 해제' : 'Disconnect' }));
    expect(await screen.findByText(body)).toBeInTheDocument();
    await waitFor(() => expect(getCalendarConnection).toHaveBeenCalledTimes(2));
    expect(screen.getByText(body)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: locale === 'ko' ? '다시 시도' : 'Try again' }));
    await waitFor(() => expect(disconnectCalendar).toHaveBeenCalledTimes(2));
  });

  const UNCONFIRMED = '연동 해제를 완료했는지 확인하지 못했어요. 잠시 후 다시 시도해 주세요.';
  const STILL_CONNECTED = '현재 연동은 유지돼요. 잠시 후 다시 시도해 주세요.';

  /** 해제 요청은 `failure` 로 끝나고, 그 뒤의 재조회는 `reload` 가 답한다 */
  async function disconnectThenReload(failure: Error, reload: () => Promise<CalendarConnection>) {
    vi.mocked(disconnectCalendar).mockRejectedValue(failure);
    renderCalendar();
    await openDialog();
    const button = await screen.findByRole('button', { name: '연동 해제' });
    vi.mocked(getCalendarConnection).mockImplementation(reload);
    fireEvent.click(button);
    await waitFor(() => expect(getCalendarConnection).toHaveBeenCalledTimes(2));
  }

  it('응답을 받지 못했고 재조회가 연동 중이면 연동 유지 대신 결과 미확인 안내를 보인다', async () => {
    await disconnectThenReload(new TypeError('Failed to fetch'), async () => connection('CONNECTED'));
    expect(await screen.findByText(UNCONFIRMED)).toBeInTheDocument();
    expect(screen.queryByText(STILL_CONNECTED)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
  });

  it('응답을 받지 못했고 재조회도 실패하면 결과 미확인 안내를 그대로 둔다', async () => {
    await disconnectThenReload(new TypeError('Failed to fetch'), () => Promise.reject(new TypeError('Failed to fetch')));
    expect(await screen.findByText(UNCONFIRMED)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
  });

  it('응답을 받지 못했지만 재조회가 연동 전이면 오류 안내 없이 연동 전 화면을 보인다', async () => {
    await disconnectThenReload(new TypeError('Failed to fetch'), async () => connection('NOT_CONNECTED'));
    expect(await screen.findByRole('button', { name: '연동하기' })).toBeInTheDocument();
    expect(screen.queryByText(UNCONFIRMED)).not.toBeInTheDocument();
    expect(screen.queryByText(STILL_CONNECTED)).not.toBeInTheDocument();
  });

  it('응답을 받지 못했지만 재조회가 해제 처리 중이면 처리 중 화면으로 바꾼다', async () => {
    await disconnectThenReload(new TypeError('Failed to fetch'), async () => connection('DISCONNECTING'));
    expect(await screen.findByText('캘린더 연동을 해제하고 있어요')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '해제 중…' })).toBeDisabled();
    expect(screen.queryByText(UNCONFIRMED)).not.toBeInTheDocument();
  });

  it('서버 오류 뒤 재조회가 해제 결과 미확인이면 그 상태의 안내로 바꾼다', async () => {
    await disconnectThenReload(apiError(500, 'INTERNAL_SERVER_ERROR'), async () => connection('DISCONNECT_UNCONFIRMED'));
    expect(await screen.findByText(UNCONFIRMED)).toBeInTheDocument();
    expect(screen.queryByText(STILL_CONNECTED)).not.toBeInTheDocument();
  });

  it('200 이어도 연동 전이 아니면 완료 안내 없이 서버 상태 화면을 보인다', async () => {
    vi.mocked(disconnectCalendar).mockResolvedValue({ status: 'REVOKED' });
    renderCalendar();
    await openDialog();
    const button = await screen.findByRole('button', { name: '연동 해제' });
    vi.mocked(getCalendarConnection).mockResolvedValue(connection('REVOKED'));
    fireEvent.click(button);
    expect(await screen.findByRole('button', { name: '다시 연동하기' })).toBeInTheDocument();
    expect(screen.getByText('Google 캘린더 연결이 끊어졌어요.')).toBeInTheDocument();
    expect(screen.queryByText('캘린더 연동을 해제했어요')).not.toBeInTheDocument();
  });

  it.each([502, 504])('%i 로 끝나고 재조회도 실패하면 연동 유지를 단정하지 않고 결과 미확인 안내를 보인다', async (status) => {
    await disconnectThenReload(apiError(status, 'BAD_GATEWAY'), () => Promise.reject(new TypeError('Failed to fetch')));
    expect(await screen.findByText(UNCONFIRMED)).toBeInTheDocument();
    expect(screen.queryByText(STILL_CONNECTED)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
  });

  it('해제 요청과 첫 재조회가 실패한 뒤 나중의 재조회가 연동 전을 주면 오류 안내를 걷고 「연동하기」를 보인다', async () => {
    vi.mocked(disconnectCalendar).mockRejectedValue(new TypeError('Failed to fetch'));
    const { client } = renderCalendar();
    await openDialog();
    const button = await screen.findByRole('button', { name: '연동 해제' });
    vi.mocked(getCalendarConnection).mockRejectedValue(new TypeError('Failed to fetch'));
    fireEvent.click(button);
    expect(await screen.findByText(UNCONFIRMED)).toBeInTheDocument();
    await waitFor(() => expect(getCalendarConnection).toHaveBeenCalledTimes(2));

    vi.mocked(getCalendarConnection).mockResolvedValue(
      connection('NOT_CONNECTED', { actions: { connect: true, retry: false, disconnect: false } }),
    );
    await act(async () => {
      await client.invalidateQueries();
    });
    expect(await screen.findByRole('button', { name: '연동하기' })).toBeInTheDocument();
    expect(screen.queryByText(UNCONFIRMED)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument();
  });

  it('200 REVOKED 뒤 재조회가 실패하면 버튼 없는 화면 대신 조회 실패 안내와 「다시 시도」를 보이고, 다시 시도로 복구한다', async () => {
    vi.mocked(disconnectCalendar).mockResolvedValue({ status: 'REVOKED' });
    renderCalendar();
    await openDialog();
    const button = await screen.findByRole('button', { name: '연동 해제' });
    vi.mocked(getCalendarConnection).mockRejectedValue(new TypeError('Failed to fetch'));
    fireEvent.click(button);
    expect(await screen.findByText('연동 상태를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.')).toBeInTheDocument();
    expect(screen.queryByText('Google 캘린더 연결이 끊어졌어요.')).not.toBeInTheDocument();

    vi.mocked(getCalendarConnection).mockResolvedValue(connection('REVOKED'));
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByRole('button', { name: '다시 연동하기' })).toBeInTheDocument();
    expect(screen.getByText('Google 캘린더 연결이 끊어졌어요.')).toBeInTheDocument();
  });

  it('연달아 두 번 눌러도 해제 요청은 한 번만 보낸다', async () => {
    vi.mocked(disconnectCalendar).mockReturnValue(new Promise(() => {}));
    renderCalendar();
    await openDialog();
    const button = await screen.findByRole('button', { name: '연동 해제' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(disconnectCalendar).toHaveBeenCalledTimes(1);
  });

  it('401 이면 세션을 비우고 일반 오류 안내는 띄우지 않는다', async () => {
    vi.mocked(disconnectCalendar).mockRejectedValue(apiError(401, 'UNAUTHORIZED'));
    renderCalendar();
    await openDialog();
    fireEvent.click(await screen.findByRole('button', { name: '연동 해제' }));
    await waitFor(() => expect(clearSession).toHaveBeenCalled());
    expect(screen.queryByText(STILL_CONNECTED)).not.toBeInTheDocument();
    expect(screen.queryByText(UNCONFIRMED)).not.toBeInTheDocument();
  });
});
