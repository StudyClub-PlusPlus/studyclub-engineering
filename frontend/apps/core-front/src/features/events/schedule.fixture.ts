const london = {
  displayTimeZone: 'Europe/London', localDate: '2027-01-15', localTime: '19:00',
  abbreviation: 'GMT', offsetLabel: 'UTC+00:00',
};
const seoul = {
  displayTimeZone: 'Asia/Seoul', localDate: '2027-01-16', localTime: '04:00',
  abbreviation: 'KST', offsetLabel: 'UTC+09:00',
};
export const viewerSchedule = { startsAt: seoul, endsAt: null, deadlineAt: { ...seoul, localDate: '2027-01-15' } };
export const eventSchedule = { startsAt: london, endsAt: null, deadlineAt: { ...london, localDate: '2027-01-14' } };
