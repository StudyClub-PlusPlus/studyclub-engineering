'use client';

import { useEffect, useRef, useState } from 'react';

import { useQueryClient } from '@tanstack/react-query';

import { CalendarPopupClosedError, openCalendarPopup, waitForCalendarCallback } from './oauth-popup';
import { calendarKeys, useCalendarConnection } from './queries';
import {
  calendarErrorCode,
  connectCalendar,
  disconnectCalendar,
  getCalendarConnection,
  startCalendarAuthorization,
} from './repository';
import type { CalendarConnection, CalendarStatus } from './response-schema';
import { clearSession } from '@/features/auth/auth';
import { track } from '@/lib/analytics';
import { ApiError } from '@/lib/http';

/** 서버 상태가 아니라 이 팝업에서 방금 일어난 일이라 화면이 덮어 보이는 것 */
type Overlay =
  | 'retryConnect'
  | 'connectError'
  | 'disconnecting'
  | 'disconnectUnconfirmed'
  | 'disconnectError'
  | 'connectedDone'
  | 'disconnectedDone';

export type CalendarScreen =
  | 'loading'
  | 'loadError'
  | 'review'
  | 'pending'
  | 'connected'
  | 'revoked'
  | 'failed'
  | 'connectError'
  | 'disconnecting'
  | 'disconnectUnconfirmed'
  | 'disconnectError'
  | 'connectedDone'
  | 'disconnectedDone';

const SCREEN_OF_STATUS: Record<CalendarStatus, CalendarScreen> = {
  NOT_CONNECTED: 'review',
  PENDING: 'pending',
  CONNECTED: 'connected',
  REVOKED: 'revoked',
  FAILED: 'failed',
  DISCONNECTING: 'disconnecting',
  DISCONNECT_UNCONFIRMED: 'disconnectUnconfirmed',
};

const NO_ACTIONS = { connect: false, retry: false, disconnect: false };

/** 응답을 받았는지 알 수 없는 실패 — 서버에서는 요청이 끝났을 수 있다 */
function isUnconfirmed(error: unknown) {
  return !(error instanceof ApiError) || [502, 503, 504].includes(error.status);
}

/** 401 은 세션이 끊긴 것. QueryCache 를 거치지 않는 요청이라 여기서 직접 비운다 */
function endSessionIfExpired(error: unknown) {
  if (!(error instanceof ApiError) || error.status !== 401) return false;
  clearSession();
  return true;
}

function trackConnectFailed(reason: 'cancelled' | 'denied' | 'error', error?: unknown) {
  track({
    name: 'Calendar Connect Failed',
    props: error instanceof ApiError ? { reason, http_status: error.status } : { reason },
  });
}

export function useCalendarSubscription(accountId: number | undefined) {
  const queryClient = useQueryClient();
  const connectionKey = calendarKeys.connection(accountId ?? 0);
  const [open, setOpen] = useState(false);
  const query = useCalendarConnection(open, accountId);
  const connection = query.data;
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [reconnectedDone, setReconnectedDone] = useState(false);
  const [denied, setDenied] = useState(false);
  const [authorizing, setAuthorizing] = useState(false);
  // 해제 응답이 status 만 줘서 이전 actions 를 쓸 수 없을 때, 전체 상태를 다시 읽을 때까지의 화면
  const [stale, setStale] = useState<false | 'loading' | 'failed'>(false);

  const openRef = useRef(open);
  openRef.current = open;
  const statusRef = useRef<CalendarStatus | undefined>(connection?.status);
  statusRef.current = connection?.status;
  const openedAt = useRef(0);
  const seenStatus = useRef<CalendarStatus | null>(null);
  const deleting = useRef(false);
  const disconnectSettledAt = useRef(0);
  const authorizingRef = useRef(false);
  const stopWaiting = useRef<() => void>(() => {});

  useEffect(() => () => stopWaiting.current(), []);

  // 팝업을 연 뒤에 서버에서 새로 받은 상태끼리만 비교한다. 닫혀 있는 동안 끝난 작업으로 완료 안내를 띄우지 않는다
  useEffect(() => {
    if (!open || !connection || query.dataUpdatedAt < openedAt.current) return;
    const previous = seenStatus.current;
    seenStatus.current = connection.status;
    if (previous === 'PENDING' && connection.status === 'CONNECTED') {
      setReconnectedDone(connection.reconnected);
      setOverlay('connectedDone');
    } else if (previous === 'PENDING' && connection.status === 'FAILED') {
      trackConnectFailed('error');
    } else if (previous === 'DISCONNECTING' && connection.status === 'NOT_CONNECTED') {
      setOverlay('disconnectedDone');
    }
  }, [open, connection, query.dataUpdatedAt]);

  // 해제 요청이 끝난 뒤 새로 받은 상태가 연동 중이 아니면 해제 오류 안내와 이전 상태 가림을 걷는다.
  // 첫 재조회가 실패해도 나중의 재조회·복구 조회 어느 쪽이든 같다
  useEffect(() => {
    if (!connection || !disconnectSettledAt.current || query.dataUpdatedAt < disconnectSettledAt.current) return;
    setStale(false);
    if (connection.status !== 'CONNECTED') {
      setOverlay((prev) => (prev === 'disconnectError' || prev === 'disconnectUnconfirmed' ? null : prev));
    }
  }, [connection, query.dataUpdatedAt]);

  function refresh() {
    return queryClient.invalidateQueries({ queryKey: connectionKey });
  }

  /** 진행 중인 조회를 버리고 서버 상태를 새로 읽는다. 읽지 못하면 null */
  async function readLatest() {
    try {
      await queryClient.cancelQueries({ queryKey: connectionKey });
      return await queryClient.fetchQuery({ queryKey: connectionKey, queryFn: getCalendarConnection, staleTime: 0 });
    } catch {
      return null;
    }
  }

  function show() {
    openedAt.current = Date.now();
    seenStatus.current = null;
    setOverlay(deleting.current ? 'disconnecting' : null);
    setDenied(false);
    setOpen(true);
  }

  function close() {
    setOpen(false);
  }

  /** 접수 전에 실패했다. 연결 끊김 상태였으면 그 화면과 「다시 연동하기」를 그대로 둔다 */
  async function failConnect(error: unknown) {
    const code = calendarErrorCode(error);
    if (code === 'CALENDAR_SCOPE_MISSING') {
      setDenied(true);
      trackConnectFailed('denied', error);
      return;
    }
    if (code === 'CALENDAR_ALREADY_CONNECTED' || code === 'CALENDAR_OPERATION_IN_PROGRESS') {
      setOverlay(null);
      await refresh();
      return;
    }
    trackConnectFailed('error', error);
    if (statusRef.current !== 'REVOKED') setOverlay('connectError');
  }

  async function connect() {
    // authorizing 상태는 다시 그려지기 전의 재호출을 막지 못한다
    if (authorizingRef.current) return;
    authorizingRef.current = true;
    try {
      await authorize();
    } finally {
      authorizingRef.current = false;
    }
  }

  async function authorize() {
    track({ name: 'Calendar Connect Clicked', props: { surface: 'my_joined' } });
    setDenied(false);
    const popup = openCalendarPopup();
    if (!popup) {
      await failConnect(null);
      return;
    }
    setAuthorizing(true);
    try {
      let authorizationUrl: string;
      try {
        ({ authorizationUrl } = await startCalendarAuthorization());
      } catch (error) {
        popup.close();
        if (endSessionIfExpired(error)) return;
        await failConnect(error);
        return;
      }
      stopWaiting.current();
      const waiting = waitForCalendarCallback(popup);
      stopWaiting.current = waiting.cancel;
      popup.location.href = authorizationUrl;
      let callback;
      try {
        callback = await waiting.result;
      } catch (error) {
        if (error instanceof CalendarPopupClosedError) trackConnectFailed('cancelled');
        return;
      }
      if (callback.error === 'access_denied') {
        setDenied(true);
        trackConnectFailed('denied');
        return;
      }
      if (callback.error || !callback.code) {
        await failConnect(null);
        return;
      }

      try {
        const accepted = await connectCalendar({ code: callback.code, state: callback.state });
        queryClient.setQueryData<CalendarConnection>(connectionKey, (prev) =>
          prev ? { ...prev, status: accepted.status, reconnected: accepted.reconnected, actions: NO_ACTIONS } : prev,
        );
        setOverlay(null);
        if (!queryClient.getQueryData(connectionKey)) await refresh();
      } catch (error) {
        if (endSessionIfExpired(error)) return;
        // 응답만 유실됐다면 서버에서는 이미 접수됐을 수 있다. 서버 상태가 말해 주면 실패로 치지 않는다
        if (isUnconfirmed(error)) {
          const latest = await readLatest();
          if (latest?.status === 'PENDING' || latest?.status === 'CONNECTED') {
            setOverlay(null);
            return;
          }
        }
        await failConnect(error);
      }
    } finally {
      setAuthorizing(false);
    }
  }

  async function disconnect() {
    if (deleting.current) return;
    deleting.current = true;
    setOverlay('disconnecting');
    try {
      const result = await disconnectCalendar();
      if (result.status === 'NOT_CONNECTED') {
        queryClient.setQueryData<CalendarConnection>(connectionKey, (prev) =>
          prev ? { ...prev, status: result.status } : prev,
        );
        setOverlay(openRef.current ? 'disconnectedDone' : null);
      } else {
        // 응답은 status 만 준다. 이전 CONNECTED 의 actions 와 섞지 않고 전체 상태를 다시 읽을 때까지 가린다
        setStale('loading');
        setOverlay(null);
      }
    } catch (error) {
      if (endSessionIfExpired(error)) {
        setOverlay(null);
      } else if (calendarErrorCode(error) === 'CALENDAR_OPERATION_IN_PROGRESS') {
        setOverlay(null);
      } else if (calendarErrorCode(error) === 'CALENDAR_DISCONNECT_UNCONFIRMED' || isUnconfirmed(error)) {
        // 응답을 못 받았으면 서버에서는 해제가 끝났을 수 있다
        setOverlay('disconnectUnconfirmed');
      } else {
        setOverlay('disconnectError');
      }
    } finally {
      deleting.current = false;
      disconnectSettledAt.current = Date.now();
      if (!(await readLatest())) setStale((prev) => (prev ? 'failed' : prev));
    }
  }

  async function reload() {
    if (stale) setStale('loading');
    const result = await query.refetch();
    if (result.isError) setStale((prev) => (prev ? 'failed' : prev));
  }

  /** 연동 실패 안내의 「다시 시도」: 서버를 부르지 않고 연동 전 화면으로 돌아간다 */
  function retryConnect() {
    setOverlay(statusRef.current === 'FAILED' ? 'retryConnect' : null);
  }

  let screen: CalendarScreen;
  if (overlay === 'retryConnect') screen = 'review';
  else if (overlay) screen = overlay;
  else if (stale) screen = stale === 'failed' ? 'loadError' : 'loading';
  else if (connection) screen = SCREEN_OF_STATUS[connection.status];
  else screen = query.isError ? 'loadError' : 'loading';

  return {
    open,
    show,
    close,
    screen,
    connection,
    actions: connection?.actions ?? NO_ACTIONS,
    /** 연동 실패 뒤 「다시 시도」로 돌아온 연동 전 화면. 서버 actions 가 아직 retry 라 연동 버튼을 따로 연다 */
    retryingConnect: overlay === 'retryConnect',
    denied,
    authorizing,
    reconnectedDone,
    connect,
    disconnect,
    retryConnect,
    reload: () => void reload(),
  };
}
