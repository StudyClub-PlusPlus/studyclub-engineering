import { afterEach, describe, expect, it, vi } from 'vitest';

import { notificationHref } from './routes';
import { notificationPageSchema, parseNotificationItem } from './schemas';
import { page, rawItem } from './test-fixtures';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('알림 줄 파싱', () => {
  it('유형에 맞는 payload 면 그대로 받는다', () => {
    const parsed = parseNotificationItem(rawItem());
    expect(parsed?.type).toBe('MEETINGS_RESCHEDULED');
  });

  it('완주 응답의 언어 중립 연월을 보존하고 유효하지 않은 달은 거른다', () => {
    const completion = (cohortMonth: string) =>
      parseNotificationItem(rawItem({ type: 'STUDY_COMPLETED', payload: { participantId: 7, cohortMonth } }));
    expect(completion('2026-08')?.payload).toEqual({ participantId: 7, cohortMonth: '2026-08' });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(completion('2026-13')).toBeNull();
    expect(completion('2026년 8월')).toBeNull();
  });

  it('모르는 유형 · 틀린 payload 줄은 건너뛰고 나머지는 남긴다', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = notificationPageSchema.parse(
      page([
        rawItem({ id: 1 }),
        rawItem({ id: 2, type: 'SOMETHING_NEW' }),
        rawItem({ id: 3, type: 'ATTENDANCE_CHANGED', payload: { status: 'PRESENT' } }),
      ]),
    );
    expect(result.items.map((row) => row.id)).toEqual([1]);
    expect(warn).toHaveBeenCalledTimes(2);
  });
});

describe('클릭 목적지', () => {
  const target = { studyId: 42, studyGroupId: 7, meetingId: 311, eventId: 7, feedbackId: 5 };
  const go = (destination: string, type = 'NAVIGATE') => ({ type, destination, target }) as never;

  it.each([
    ['STUDY_SCHEDULE', '/ko/my/joined/42/schedule?notification=9'],
    ['STUDY_ATTENDANCE', '/ko/my/joined/42/schedule/attendance?notification=9'],
    ['STUDY_RETRO', '/ko/my/joined/42/schedule/retro?meeting=311&notification=9'],
    ['MY_STUDY_HISTORY', '/ko/my/joined?status=ended&notification=9'],
    ['EVENT_DETAIL', '/ko/events/7?notification=9'],
    ['FEEDBACK_DETAIL', '/ko/my/feedbacks/5?notification=9'],
    ['MY_PAGE', '/ko/my?notification=9'],
  ])('%s → %s', (destination, href) => {
    expect(notificationHref(go(destination), 9, 'ko')).toBe(href);
  });

  it('필요한 ID 가 없으면 누를 수 없다(null)', () => {
    expect(notificationHref({ type: 'NAVIGATE', destination: 'EVENT_DETAIL', target: { ...target, eventId: null } } as never, 9, 'ko')).toBeNull();
  });
});
