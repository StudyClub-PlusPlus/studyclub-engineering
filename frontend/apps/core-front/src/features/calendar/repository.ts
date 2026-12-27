import { z } from 'zod';

import {
  calendarAuthorizationSchema,
  calendarConnectAcceptedSchema,
  calendarConnectionSchema,
  calendarDisconnectSchema,
  calendarErrorCodeSchema,
  type CalendarErrorCode,
} from './response-schema';
import { ApiError, http } from '@/lib/http';

const PATH = '/api/me/calendar-connection';

export function getCalendarConnection() {
  return http(PATH, calendarConnectionSchema);
}

export function startCalendarAuthorization() {
  return http(`${PATH}/authorization`, calendarAuthorizationSchema, { method: 'POST' });
}

export function connectCalendar(body: { code: string; state: string }) {
  return http(PATH, calendarConnectAcceptedSchema, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function disconnectCalendar() {
  return http(PATH, calendarDisconnectSchema, { method: 'DELETE' });
}

/** 캘린더 API 가 준 오류 코드. 모르는 코드이거나 ApiError 가 아니면 null */
export function calendarErrorCode(error: unknown): CalendarErrorCode | null {
  if (!(error instanceof ApiError)) return null;
  const parsed = z.object({ errorCode: calendarErrorCodeSchema }).safeParse(error.body);
  return parsed.success ? parsed.data.errorCode : null;
}
