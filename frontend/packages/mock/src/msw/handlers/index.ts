import { timeZoneHandlers } from './timezones';
import { analyticsHandlers } from './analytics';
import { registerHandlers, type MockHandlerGroup } from '../utils';
import { accountsHandlers } from './accounts';
import { adminEventsHandlers } from './admin-events';
import { adminStatsHandlers } from './admin-stats';
import { attendanceHandlers, adminAttendanceSummaryHandlers } from './attendance';
import { calendarHandlers } from './calendar';
import { meDiscordHandlers, discordLinkHandlers } from './discord';
import { meStudiesHandlers } from './me';
import { studyMeetingsHandlers } from './meetings';
import { studyNoticesHandlers } from './notices';
import { notificationTemplatesHandlers } from './notification-templates';
import { notificationsHandlers } from './notifications';
import { meNotificationsHandlers } from './me-notifications';
import { adminParticipantsHandlers } from './participants';
import { meetingRetroHandlers, meetingRetroMeHandlers } from './retros';
import { rolePermissionsHandlers } from './role-permissions';
import { studiesHandlers, adminStudiesHandlers, adminStudyProgramsHandlers } from './studies';
import { eventsHandlers, myEventsHandlers } from './events';

export { registerHandlers, type MockHandlerGroup } from '../utils';
export { studiesHandlers, adminStudiesHandlers, adminStudyProgramsHandlers } from './studies';
export { accountsHandlers, mockAdminAccounts } from './accounts';
export { adminStatsHandlers } from './admin-stats';
export { adminEventsHandlers, resetMockEvents } from './admin-events';
export { meDiscordHandlers, discordLinkHandlers, MOCK_DISCORD_LINKED_KEY } from './discord';
export { rolePermissionsHandlers, mockRolePermissions } from './role-permissions';
export { meStudiesHandlers } from './me';
export { studyMeetingsHandlers } from './meetings';
export { attendanceHandlers, adminAttendanceSummaryHandlers } from './attendance';
export { calendarHandlers } from './calendar';
export { adminParticipantsHandlers } from './participants';
export { notificationTemplatesHandlers, mockNotificationTemplates } from './notification-templates';
export { notificationsHandlers, resetMockNotifications } from './notifications';
export { meNotificationsHandlers } from './me-notifications';
export { resetMockMeNotifications } from '../data/me-notifications';
export { studyNoticesHandlers, resetMockNotices } from './notices';
export { meetingRetroHandlers, meetingRetroMeHandlers } from './retros';

export const mockHandlerGroups: MockHandlerGroup[] = [
  timeZoneHandlers,
  analyticsHandlers,
  eventsHandlers,
  myEventsHandlers,
  studiesHandlers,
  adminStudiesHandlers,
  adminStudyProgramsHandlers,
  accountsHandlers,
  meDiscordHandlers,
  discordLinkHandlers,
  rolePermissionsHandlers,
  meStudiesHandlers,
  calendarHandlers,
  studyMeetingsHandlers,
  studyNoticesHandlers,
  meetingRetroMeHandlers,
  meetingRetroHandlers,
  attendanceHandlers,
  adminAttendanceSummaryHandlers,
  adminParticipantsHandlers,
  notificationTemplatesHandlers,
  notificationsHandlers,
  meNotificationsHandlers,
  adminStatsHandlers,
  adminEventsHandlers,
];

export const handlers = mockHandlerGroups.flatMap((group) =>
  registerHandlers(group.handlers.map((h) => ({ ...h, preset: h.presets[0] }))),
);
