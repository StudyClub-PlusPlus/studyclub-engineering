import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { EventListView } from './EventListView';
import { viewerSchedule } from './schedule.fixture';

vi.mock('./queries', () => ({ useEventList: (initial: unknown) => ({ data: initial }) }));

it('지역 날짜가 바뀐 행사의 배지와 시각은 같은 서버 일정에서 표시한다', () => {
  const event = {
    eventId: 1, title: '런던 밋업', summary: '', startsAt: '2027-01-15T19:00:00Z', endsAt: null,
    effectiveEndsAt: '2027-01-16T00:00:00Z', timeZone: 'Europe/London', format: 'ONLINE',
    displayStatus: 'RECRUITING', listGroup: 'UPCOMING', myRegistration: null, viewerSchedule,
  } as const;
  render(<EventListView initial={[event]} archiveEvents={[]} archiveDetailIds={[]} locale='ko' />);
  expect(screen.getByText('04:00 KST')).toBeInTheDocument();
  expect(screen.getByText(/^16일?$/)).toBeInTheDocument();
});
