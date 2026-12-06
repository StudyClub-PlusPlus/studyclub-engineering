import { useQuery } from '@tanstack/react-query';

import { getCalendarConnection } from './repository';
import type { CalendarStatus } from './response-schema';

export const CALENDAR_POLL_MS = 3000;

const IN_PROGRESS: CalendarStatus[] = ['PENDING', 'DISCONNECTING'];

export const calendarKeys = {
  connection: () => ['calendar-connection'] as const,
};

/**
 * 연동 팝업이 열려 있을 때만 읽는다. 처리 중이면 3초마다 다시 읽고, 팝업이 닫히면 멈춘다.
 * 닫는다고 서버 작업을 취소하지 않는다. 다시 열면 그때의 상태를 새로 읽는다.
 */
export function useCalendarConnection(open: boolean) {
  return useQuery({
    queryKey: calendarKeys.connection(),
    queryFn: getCalendarConnection,
    enabled: open,
    staleTime: 0,
    refetchInterval: (query) =>
      open && query.state.data && IN_PROGRESS.includes(query.state.data.status) ? CALENDAR_POLL_MS : false,
  });
}
