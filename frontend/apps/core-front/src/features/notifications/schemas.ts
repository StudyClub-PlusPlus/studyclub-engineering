import { z } from 'zod';

/**
 * 회원 웹 알림 응답 (specs/web-notification/spec.md). 서버가 판정한 값(`action` · `availableCategories` ·
 * `canMarkAllRead` · `unreadCount`)을 그대로 쓰고, 화면이 역할이나 유형으로 다시 계산하지 않는다.
 *
 * 알림 한 줄은 `type` 별 payload 를 가진다. 서버가 새 유형을 먼저 배포해도 화면이 깨지지 않도록 모르는 `type`
 * 이나 모양이 틀린 줄은 목록에서 건너뛰고 콘솔에 남긴다 (plan 「FE 담당」).
 */

export const NOTIFICATION_CATEGORIES = ['STUDY', 'EVENT', 'FEEDBACK', 'ACCOUNT', 'MANAGEMENT'] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];
const categorySchema = z.enum(NOTIFICATION_CATEGORIES);

const meetingRefSchema = z.object({
  meetingId: z.number(),
  meetingKind: z.enum(['KICKOFF', 'REGULAR']),
  meetingNumber: z.number(),
});
export type MeetingRef = z.infer<typeof meetingRefSchema>;

export const ATTENDANCE_STATUSES = ['PRESENT', 'LATE', 'ABSENT', 'EXCUSED'] as const;
export const EVENT_DETAIL_FIELDS = ['TIME', 'VENUE', 'ONLINE_URL'] as const;

const meetingsPayload = z.object({ count: z.number().int().min(1), meetings: z.array(meetingRefSchema) });
const meetingPayload = z.object({ meeting: meetingRefSchema });

/** 유형마다 payload 모양 (spec 「유형별 payload」). 키가 없는 유형은 빈 객체. */
export const PAYLOAD_SCHEMAS = {
  STUDY_NOTICE: z.object({ noticeId: z.number() }),
  STUDY_JOINED: z.object({ applicationId: z.number() }),
  STUDY_GROUP_ASSIGNED: z.object({}),
  STUDY_GROUP_CHANGED: z.object({ previousGroupName: z.string().nullable().optional() }),
  NAVIGATOR_ASSIGNED: z.object({}),
  STUDY_COMPLETED: z.object({
    participantId: z.number(),
    cohortMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).nullish(),
  }),
  MEETINGS_ADDED: meetingsPayload,
  MEETINGS_RESCHEDULED: meetingsPayload,
  MEETINGS_CANCELLED: meetingsPayload,
  PRESENTER_ASSIGNED: meetingPayload,
  PRESENTER_UNASSIGNED: meetingPayload,
  ATTENDANCE_CHANGED: meetingPayload.extend({
    status: z.enum(ATTENDANCE_STATUSES),
    previousStatus: z.enum(ATTENDANCE_STATUSES).nullable().optional(),
  }),
  RETRO_OPENED: meetingPayload.extend({ deadline: z.string().optional() }),
  EVENT_REGISTRATION_PENDING: z.object({ registrationId: z.number() }),
  EVENT_REGISTRATION_CONFIRMED: z.object({ registrationId: z.number(), channel: z.enum(['ONLINE', 'OFFLINE']) }),
  EVENT_REGISTRATION_DECLINED: z.object({ registrationId: z.number(), cause: z.enum(['ADMIN', 'EVENT_ENDED']) }),
  EVENT_REGISTRATION_CANCELLED: z.object({ registrationId: z.number(), cause: z.enum(['SELF', 'ADMIN']) }),
  EVENT_ANNOUNCEMENT: z.object({ eventMailId: z.number() }),
  EVENT_DETAILS_CHANGED: z.object({ changedFields: z.array(z.enum(EVENT_DETAIL_FIELDS)).min(1) }),
  EVENT_CANCELLED: z.object({}),
  FEEDBACK_REPLIED: z.object({ feedbackType: z.enum(['QUESTION', 'IDEA', 'BUG']) }),
  WELCOME: z.object({}),
  STUDY_APPLICATION_RECEIVED: z.object({ applicationId: z.number() }),
} as const;

// `STUDY_GROUP_ASSIGNED`(N03)는 서버에 생성 경로가 없는 예약 유형이지만, 오면 그릴 수 있게 받아 둔다 (spec 「유형 표」).
export type NotificationType = keyof typeof PAYLOAD_SCHEMAS;
export const NOTIFICATION_TYPES = Object.keys(PAYLOAD_SCHEMAS) as NotificationType[];
export type NotificationPayload<T extends NotificationType> = z.infer<(typeof PAYLOAD_SCHEMAS)[T]>;

export const subjectSchema = z.object({
  kind: z.enum(['STUDY', 'EVENT', 'FEEDBACK', 'SERVICE']),
  studyId: z.number().nullable(),
  studyKind: z.enum(['STUDY', 'CLUB']).nullable(),
  studyTitle: z.string().nullable(),
  studyGroupId: z.number().nullable(),
  groupName: z.string().nullable(),
  eventId: z.number().nullable(),
  eventTitle: z.string().nullable(),
  feedbackId: z.number().nullable(),
  feedbackTitle: z.string().nullable(),
});
export type NotificationSubject = z.infer<typeof subjectSchema>;

export const DESTINATIONS = [
  'STUDY_SCHEDULE',
  'STUDY_ATTENDANCE',
  'STUDY_RETRO',
  'MY_STUDY_HISTORY',
  'EVENT_DETAIL',
  'FEEDBACK_DETAIL',
  'MY_PAGE',
  'ADMIN_STUDY_APPLICANTS',
] as const;
export type NotificationDestination = (typeof DESTINATIONS)[number];

export const actionSchema = z.object({
  type: z.enum(['POPUP_NOTICE', 'POPUP_EVENT_MAIL', 'NAVIGATE', 'ADMIN_TAB']),
  destination: z.enum(DESTINATIONS).nullable(),
  target: z.object({
    studyId: z.number().nullable(),
    studyGroupId: z.number().nullable(),
    meetingId: z.number().nullable(),
    eventId: z.number().nullable(),
    feedbackId: z.number().nullable(),
  }),
});
export type NotificationAction = z.infer<typeof actionSchema>;

const baseItemSchema = z.object({
  id: z.number(),
  type: z.string(),
  category: categorySchema,
  createdAt: z.string(),
  readAt: z.string().nullable(),
  subject: subjectSchema,
  payload: z.unknown(),
  action: actionSchema,
});

type ItemOf<T extends NotificationType> = Omit<z.infer<typeof baseItemSchema>, 'type' | 'payload'> & {
  type: T;
  payload: NotificationPayload<T>;
};
/** 유형과 payload 가 짝지어진 알림 한 줄. `switch (item.type)` 로 payload 가 좁혀진다. */
export type NotificationItem = { [T in NotificationType]: ItemOf<T> }[NotificationType];

function isKnownType(type: string): type is NotificationType {
  return Object.prototype.hasOwnProperty.call(PAYLOAD_SCHEMAS, type);
}

/** 한 줄을 검사한다. 모르는 유형 · 틀린 payload 면 null (호출자가 건너뛴다). */
export function parseNotificationItem(raw: unknown): NotificationItem | null {
  const base = baseItemSchema.safeParse(raw);
  if (!base.success) {
    console.warn('[notifications] 알림 모양이 맞지 않아 건너뜁니다', base.error.issues);
    return null;
  }
  const { type } = base.data;
  if (!isKnownType(type)) {
    console.warn(`[notifications] 모르는 알림 유형 ${type} 을 건너뜁니다`);
    return null;
  }
  const payload = PAYLOAD_SCHEMAS[type].safeParse(base.data.payload ?? {});
  if (!payload.success) {
    console.warn(`[notifications] ${type} payload 모양이 맞지 않아 건너뜁니다`, payload.error.issues);
    return null;
  }
  return { ...base.data, type, payload: payload.data } as NotificationItem;
}

const itemsSchema = z
  .array(z.unknown())
  .transform((rows) => rows.map(parseNotificationItem).filter((row): row is NotificationItem => row !== null));

export const notificationPageSchema = z.object({
  items: itemsSchema,
  totalCount: z.number(),
  unreadCount: z.number(),
  hasNext: z.boolean(),
  nextCursor: z.string().nullable(),
  availableCategories: z.array(categorySchema),
  canMarkAllRead: z.boolean(),
});
export type NotificationPage = z.infer<typeof notificationPageSchema>;

export const unreadCountSchema = z.object({
  unreadCount: z.number(),
  canMarkAllRead: z.boolean(),
  availableCategories: z.array(categorySchema),
});
export type UnreadCount = z.infer<typeof unreadCountSchema>;

export const notificationContentSchema = z.object({
  notificationId: z.number(),
  contentType: z.enum(['STUDY_NOTICE', 'EVENT_MAIL']),
  sourceId: z.number(),
  title: z.string(),
  body: z.string(),
  contentFormat: z.enum(['TEXT', 'HTML']),
  senderName: z.string(),
  senderWithdrawn: z.boolean(),
  sentAt: z.string(),
  subject: subjectSchema,
  detailAction: actionSchema,
});
export type NotificationContent = z.infer<typeof notificationContentSchema>;

export const markReadSchema = z.object({
  notificationId: z.number(),
  readAt: z.string(),
  unreadCount: z.number(),
});

export const markAllReadSchema = z.object({
  asOf: z.string(),
  updatedCount: z.number(),
  unreadCount: z.number(),
});

/** 이 스펙이 더한 오류 코드 (spec 「에러 코드」). 화면이 다르게 행동하는 경우만 있다. */
export const NOTIFICATION_ERROR_CODES = [
  'NOTIFICATION_NOT_FOUND',
  'NOTIFICATION_CONTENT_UNAVAILABLE',
  'NOTIFICATION_CATEGORY_NOT_ALLOWED',
  'NOTIFICATION_SNAPSHOT_EXPIRED',
  'NOTIFICATION_READ_ALL_SCOPE_CHANGED',
] as const;
export type NotificationErrorCode = (typeof NOTIFICATION_ERROR_CODES)[number];
