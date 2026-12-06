/** 콜백 라우트(`/api/calendar/callback`)가 opener 로 보내는 메시지 표식. 로그인 · 디스코드 콜백과 섞이지 않게 따로 둔다 */
export const CALENDAR_OAUTH_SOURCE = 'studyclub-calendar-oauth';

export type CalendarCallback = { code: string; state: string; error: string };

export class CalendarPopupClosedError extends Error {
  constructor() {
    super('calendar oauth popup closed');
  }
}

/**
 * 빈 팝업을 연다. 팝업 차단을 피하려면 클릭 핸들러 안에서 **await 전에** 불러야 한다.
 * 동의 화면 주소는 서버에서 받아 온 뒤 `popup.location` 으로 넣는다.
 */
export function openCalendarPopup(): Window | null {
  const w = 480;
  const h = 720;
  const left = window.screenX + (window.outerWidth - w) / 2;
  const top = window.screenY + (window.outerHeight - h) / 2;
  return window.open('about:blank', 'studyclub-calendar-connect', `width=${w},height=${h},left=${left},top=${top}`);
}

/**
 * 콜백 메시지를 기다린다. 같은 출처이고 **우리가 연 그 창**이 보낸 메시지만 받는다. 다른 창이 code 를 끼워 넣지 못하게.
 * 메시지 없이 창이 닫히면 CalendarPopupClosedError 로 끝난다. 반환한 cancel 로 기다림을 그만둔다.
 */
export function waitForCalendarCallback(popup: Window): { result: Promise<CalendarCallback>; cancel: () => void } {
  let cancel = () => {};
  const result = new Promise<CalendarCallback>((resolve, reject) => {
    function done() {
      window.removeEventListener('message', onMessage);
      clearInterval(closedTimer);
    }
    function onMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== popup) return;
      const data: unknown = event.data;
      if (!data || typeof data !== 'object' || (data as { source?: unknown }).source !== CALENDAR_OAUTH_SOURCE) return;
      const { code, state, error } = data as Partial<Record<keyof CalendarCallback, unknown>>;
      done();
      popup.close();
      resolve({ code: String(code ?? ''), state: String(state ?? ''), error: String(error ?? '') });
    }
    const closedTimer = setInterval(() => {
      if (!popup.closed) return;
      done();
      reject(new CalendarPopupClosedError());
    }, 500);
    window.addEventListener('message', onMessage);
    cancel = done;
  });
  return { result, cancel };
}
