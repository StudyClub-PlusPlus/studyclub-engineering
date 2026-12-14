import { authScreenStates } from './features/auth/login.meta';
import { prdClubAttendanceStates } from './features/prd/club-attendance.meta';
import { prdDashboardStates } from './features/prd/dashboard.meta';
import { prdOperationStates } from './features/prd/operations.meta';
import { prdRetroStates } from './features/prd/retros.meta';
import { prdStudyStates } from './features/prd/studies.meta';
import { studyScreenStates } from './features/studies/studies.meta';
import { pages } from './pages';
import type { ScreenCatalog, ScreenStateDef } from './types';

const screenStates: ScreenStateDef[] = [
  ...authScreenStates,
  ...studyScreenStates,
  ...prdStudyStates,
  ...prdClubAttendanceStates,
  ...prdOperationStates,
  ...prdDashboardStates,
  ...prdRetroStates,
];

export const backOfficeScreenCatalog: ScreenCatalog = { pages, screenStates };

export function getRunnableScreenStates(): ScreenStateDef[] {
  return backOfficeScreenCatalog.screenStates.filter(
    (s) => !s.tags?.includes('excluded') && !s.deprecation,
  );
}
