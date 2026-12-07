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

function trackConnectFailed(reason: 'cancelled' | 'denied' | 'error', error?: unknown) {
  track({
    name: 'Calendar Connect Failed',
    props: error instanceof ApiError ? { reason, http_status: error.status } : { reason },
  });
}

export function useCalendarSubscription() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const query = useCalendarConnection(open);
  const connection = query.data;
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [reconnectedDone, setReconnectedDone] = useState(false);
  const [denied, setDenied] = useState(false);
  const [authorizing, setAuthorizing] = useState(false);

  const openRef = useRef(open);
  openRef.current = open;
  const statusRef = useRef<CalendarStatus | undefined>(connection?.status);
  statusRef.current = connection?.status;
  const openedAt = useRef(0);
  const seenStatus = useRef<CalendarStatus | null>(null);
  const deleting = useRef(false);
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

  function refresh() {
    return queryClient.invalidateQueries({ queryKey: calendarKeys.connection() });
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
        queryClient.setQueryData<CalendarConnection>(calendarKeys.connection(), (prev) =>
          prev ? { ...prev, status: accepted.status, reconnected: accepted.reconnected, actions: NO_ACTIONS } : prev,
        );
        setOverlay(null);
        if (!queryClient.getQueryData(calendarKeys.connection())) await refresh();
      } catch (error) {
        await failConnect(error);
      }
    } finally {
      setAuthorizing(false);
    }
  }

  /** 다시 읽은 상태가 연동 중이 아니면 방금 띄운 해제 오류 안내를 걷고 서버 상태를 보인다 */
  async function reloadAfterDisconnect() {
    const queryKey = calendarKeys.connection();
    try {
      // 해제가 끝나기 전에 보낸 조회의 응답을 받아 쓰지 않는다
      await queryClient.cancelQueries({ queryKey });
      const latest = await queryClient.fetchQuery({ queryKey, queryFn: getCalendarConnection, staleTime: 0 });
      if (latest.status === 'CONNECTED') return;
      setOverlay((prev) => (prev === 'disconnectError' || prev === 'disconnectUnconfirmed' ? null : prev));
    } catch {
      // 다시 읽지 못하면 안내를 그대로 둔다
    }
  }

  async function disconnect() {
    deleting.current = true;
    setOverlay('disconnecting');
    try {
      const result = await disconnectCalendar();
      queryClient.setQueryData<CalendarConnection>(calendarKeys.connection(), (prev) =>
        prev ? { ...prev, status: result.status } : prev,
      );
      setOverlay(result.status === 'NOT_CONNECTED' && openRef.current ? 'disconnectedDone' : null);
    } catch (error) {
      const code = calendarErrorCode(error);
      // 응답을 못 받았으면 서버에서는 해제가 끝났을 수 있다
      if (code === 'CALENDAR_DISCONNECT_UNCONFIRMED' || !(error instanceof ApiError)) setOverlay('disconnectUnconfirmed');
      else if (code === 'CALENDAR_OPERATION_IN_PROGRESS') setOverlay(null);
      else setOverlay('disconnectError');
    } finally {
      deleting.current = false;
      await reloadAfterDisconnect();
    }
  }

  /** 연동 실패 안내의 「다시 시도」: 서버를 부르지 않고 연동 전 화면으로 돌아간다 */
  function retryConnect() {
    setOverlay(statusRef.current === 'FAILED' ? 'retryConnect' : null);
  }

  let screen: CalendarScreen;
  if (overlay === 'retryConnect') screen = 'review';
  else if (overlay) screen = overlay;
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
    reload: () => void query.refetch(),
  };
}
