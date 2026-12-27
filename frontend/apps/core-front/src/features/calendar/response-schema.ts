import { z } from 'zod';

export const calendarStatusSchema = z.enum([
  'NOT_CONNECTED',
  'PENDING',
  'CONNECTED',
  'REVOKED',
  'FAILED',
  'DISCONNECTING',
  'DISCONNECT_UNCONFIRMED',
]);

export const calendarConnectionSchema = z.object({
  status: calendarStatusSchema,
  previouslyConnected: z.boolean(),
  reconnected: z.boolean(),
  googleEmail: z.string().nullable(),
  studyCount: z.number(),
  meetingCount: z.number(),
  studies: z.array(z.object({ studyId: z.number(), title: z.string() })),
  actions: z.object({ connect: z.boolean(), retry: z.boolean(), disconnect: z.boolean() }),
});

export const calendarAuthorizationSchema = z.object({ authorizationUrl: z.string() });

export const calendarConnectAcceptedSchema = z.object({ status: z.literal('PENDING'), reconnected: z.boolean() });

export const calendarDisconnectSchema = z.object({ status: calendarStatusSchema });

export const calendarErrorCodeSchema = z.enum([
  'CALENDAR_AUTHORIZATION_INVALID',
  'CALENDAR_SCOPE_MISSING',
  'CALENDAR_ALREADY_CONNECTED',
  'CALENDAR_OPERATION_IN_PROGRESS',
  'CALENDAR_DISCONNECT_UNCONFIRMED',
  'EXTERNAL_SERVICE_ERROR',
  'INVALID_INPUT',
]);

export type CalendarStatus = z.infer<typeof calendarStatusSchema>;
export type CalendarConnection = z.infer<typeof calendarConnectionSchema>;
export type CalendarErrorCode = z.infer<typeof calendarErrorCodeSchema>;
