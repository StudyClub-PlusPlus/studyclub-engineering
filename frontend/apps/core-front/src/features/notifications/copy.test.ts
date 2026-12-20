import { describe, expect, it } from 'vitest';

import {
  directionParticle,
  meetingLabel,
  notificationMessage,
  objectParticle,
  senderLabel,
  subjectLine,
  subjectParticle,
} from './copy';
import { NOTIFICATION_TYPES, type NotificationItem } from './schemas';
import { EVENT_SUBJECT, item, STUDY_SUBJECT } from './test-fixtures';

const regular = (n: number) => ({ meetingId: n, meetingKind: 'REGULAR', meetingNumber: n });
const kickoff = { meetingId: 1, meetingKind: 'KICKOFF', meetingNumber: 0 };

/** 유형마다 대표 payload 하나 — 모든 유형이 두 언어 모두 빈 문장 없이 그려지는지 본다. */
const SAMPLE_PAYLOAD: Record<string, unknown> = {
  STUDY_NOTICE: { noticeId: 1 },
  STUDY_JOINED: { applicationId: 1 },
  STUDY_GROUP_ASSIGNED: {},
  STUDY_GROUP_CHANGED: { previousGroupName: '기본반' },
  NAVIGATOR_ASSIGNED: {},
  STUDY_COMPLETED: { participantId: 1, cohortMonth: null },
  MEETINGS_ADDED: { count: 1, meetings: [regular(3)] },
  MEETINGS_RESCHEDULED: { count: 1, meetings: [regular(3)] },
  MEETINGS_CANCELLED: { count: 1, meetings: [regular(2)] },
  PRESENTER_ASSIGNED: { meeting: regular(3) },
  PRESENTER_UNASSIGNED: { meeting: regular(2) },
  ATTENDANCE_CHANGED: { meeting: regular(3), status: 'PRESENT', previousStatus: null },
  RETRO_OPENED: { meeting: regular(3) },
  EVENT_REGISTRATION_PENDING: { registrationId: 1 },
  EVENT_REGISTRATION_CONFIRMED: { registrationId: 1, channel: 'ONLINE' },
  EVENT_REGISTRATION_DECLINED: { registrationId: 1, cause: 'ADMIN' },
  EVENT_REGISTRATION_CANCELLED: { registrationId: 1, cause: 'SELF' },
  EVENT_ANNOUNCEMENT: { eventMailId: 1 },
  EVENT_DETAILS_CHANGED: { changedFields: ['TIME'] },
  EVENT_CANCELLED: {},
  FEEDBACK_REPLIED: { feedbackType: 'QUESTION' },
  WELCOME: {},
  STUDY_APPLICATION_RECEIVED: { applicationId: 1 },
};

const of = (type: string, payload: unknown, subject = STUDY_SUBJECT): NotificationItem => item({ type, payload, subject });

describe('조사', () => {
  it.each([
    ['3회차', '3회차가', '3회차를', '3회차로'],
    ['킥오프', '킥오프가', '킥오프를', '킥오프로'],
    ['목요일반', '목요일반이', '목요일반을', '목요일반으로'],
    ['2026년 12월', '2026년 12월이', '2026년 12월을', '2026년 12월로'],
    ['출석', '출석이', '출석을', '출석으로'],
    ['휴가', '휴가가', '휴가를', '휴가로'],
    ['Group A', 'Group A가', 'Group A를', 'Group A로'],
    ['반 1', '반 1이', '반 1을', '반 1로'],
  ])('%s', (word, subject, object, direction) => {
    expect(subjectParticle(word)).toBe(subject);
    expect(objectParticle(word)).toBe(object);
    expect(directionParticle(word)).toBe(direction);
  });
});

describe('대상 줄 · 회차', () => {
  it('스터디는 「스터디명 · 분반」, 분반이 없으면 스터디명만, 서비스 알림은 스터디클럽', () => {
    expect(subjectLine(STUDY_SUBJECT, 'ko')).toBe('파이썬 판다스 머신러닝 코딩 · 목요일반');
    expect(subjectLine({ ...STUDY_SUBJECT, groupName: null }, 'ko')).toBe('파이썬 판다스 머신러닝 코딩');
    expect(subjectLine(EVENT_SUBJECT, 'en')).toBe('연말 네트워킹 밋업');
    expect(subjectLine({ ...STUDY_SUBJECT, kind: 'SERVICE' }, 'en')).toBe('StudyClub');
  });

  it('킥오프는 「0회차」가 아니다', () => {
    expect(meetingLabel(kickoff as never, 'ko')).toBe('킥오프');
    expect(meetingLabel(kickoff as never, 'en')).toBe('the kickoff');
    expect(meetingLabel(regular(3) as never, 'en')).toBe('session 3');
  });
});

describe('모든 유형 문장', () => {
  it('23개 유형 × ko/en 이 모두 표에 있다', () => {
    expect(NOTIFICATION_TYPES).toHaveLength(23);
    for (const type of NOTIFICATION_TYPES) {
      for (const locale of ['ko', 'en'] as const) {
        const message = notificationMessage(of(type, SAMPLE_PAYLOAD[type]), locale);
        expect(message, `${type} ${locale}`).toMatch(/\S/);
        // 화면 문구에 줄표를 쓰지 않는다 (ui-copy)
        expect(message, `${type} ${locale}`).not.toMatch(/[—–]/);
      }
    }
  });
});

describe('출결 변경 — playground mock 문장과 글자 단위로 같다', () => {
  it.each([
    [3, 'PRESENT', '3회차 출결 기록이 출석으로 변경되었어요.', 'Your attendance record for session 3 was changed to present.'],
    [4, 'LATE', '4회차 출결 기록이 지각으로 변경되었어요.', 'Your attendance record for session 4 was changed to late.'],
    [2, 'ABSENT', '2회차 출결 기록이 결석으로 변경되었어요.', 'Your attendance record for session 2 was changed to absent.'],
    [1, 'EXCUSED', '1회차 출결 기록이 휴가로 변경되었어요.', 'Your attendance record for session 1 was changed to excused.'],
  ])('%i회차 %s', (n, status, ko, en) => {
    const row = of('ATTENDANCE_CHANGED', { meeting: regular(n), status, previousStatus: 'ABSENT' });
    expect(notificationMessage(row, 'ko')).toBe(ko);
    expect(notificationMessage(row, 'en')).toBe(en);
  });

  it('킥오프와 이전 값 무관한 단문 1종', () => {
    const row = of('ATTENDANCE_CHANGED', { meeting: kickoff, status: 'PRESENT', previousStatus: null });
    expect(notificationMessage(row, 'ko')).toBe('킥오프 출결 기록이 출석으로 변경되었어요.');
  });
});

describe('회차 수 · 킥오프 분기', () => {
  it('추가: 1개 · 킥오프 · 여러 개', () => {
    expect(notificationMessage(of('MEETINGS_ADDED', { count: 1, meetings: [regular(4)] }), 'ko')).toBe(
      '4회차가 새로 등록되었어요. 일정표를 확인해 주세요.',
    );
    expect(notificationMessage(of('MEETINGS_ADDED', { count: 1, meetings: [kickoff] }), 'ko')).toBe(
      '킥오프 일정이 새로 등록되었어요. 일정표를 확인해 주세요.',
    );
    expect(notificationMessage(of('MEETINGS_ADDED', { count: 3, meetings: [regular(4), regular(5), regular(6)] }), 'ko')).toBe(
      '새 회차 3개가 등록되었어요.',
    );
    expect(notificationMessage(of('MEETINGS_ADDED', { count: 3, meetings: [regular(4)] }), 'en')).toBe('3 new sessions were added.');
  });

  it('공통 킥오프 등록·변경의 영문 안내는 플레이그라운드와 같다', () => {
    expect(notificationMessage(of('MEETINGS_ADDED', { count: 1, meetings: [kickoff] }), 'en')).toBe(
      'The kickoff was scheduled. Check the schedule.',
    );
    expect(notificationMessage(of('MEETINGS_RESCHEDULED', { count: 1, meetings: [kickoff] }), 'en')).toBe(
      'The kickoff schedule changed. Check the new date and time.',
    );
  });

  it('변경 · 취소', () => {
    expect(notificationMessage(of('MEETINGS_RESCHEDULED', { count: 1, meetings: [kickoff] }), 'ko')).toBe(
      '킥오프 일정이 변경되었어요. 변경된 일시를 확인해 주세요.',
    );
    expect(notificationMessage(of('MEETINGS_RESCHEDULED', { count: 2, meetings: [regular(1)] }), 'ko')).toBe(
      '예정된 회차 2개의 일정이 변경되었어요. 변경된 일시를 확인해 주세요.',
    );
    expect(notificationMessage(of('MEETINGS_CANCELLED', { count: 1, meetings: [regular(2)] }), 'ko')).toBe(
      '2회차가 취소되었어요. 남은 일정을 확인해 주세요.',
    );
    expect(notificationMessage(of('MEETINGS_CANCELLED', { count: 1, meetings: [kickoff] }), 'en')).toBe(
      'The kickoff was cancelled. Check the remaining schedule.',
    );
  });
});

describe('분반 · 완주 · 행사 · 문의', () => {
  it('분반 배정 · 변경은 (으)로를 분반명에 맞춘다', () => {
    expect(notificationMessage(of('STUDY_GROUP_CHANGED', {}, { ...STUDY_SUBJECT, groupName: '수요일반' }), 'ko')).toBe(
      '참여 분반이 수요일반으로 변경되었어요. 일정을 확인해 주세요.',
    );
    expect(notificationMessage(of('STUDY_GROUP_ASSIGNED', {}, { ...STUDY_SUBJECT, groupName: 'A반 2' }), 'ko')).toBe(
      '참여 분반이 A반 2로 배정되었어요.',
    );
  });

  it('클럽 완주 기수는 언어를 바꿔도 같은 연월을 표시한다', () => {
    const club = { ...STUDY_SUBJECT, studyKind: 'CLUB' as const, groupName: null };
    const result = of('STUDY_COMPLETED', { participantId: 1, cohortMonth: '2026-08' }, club);
    expect(notificationMessage(result, 'ko')).toBe(
      '2026년 8월 기수를 완주했어요. 내 스터디룸에서 참여 기록을 확인해 주세요.',
    );
    expect(notificationMessage(result, 'en')).toBe(
      'You completed the August 2026 cohort. View your history in My study room.',
    );
    expect(notificationMessage(of('STUDY_COMPLETED', { participantId: 1 }, club), 'ko')).toBe(
      '클럽을 완주했어요. 내 스터디룸에서 참여 기록을 확인해 주세요.',
    );
    expect(notificationMessage(of('STUDY_COMPLETED', { participantId: 1, cohortMonth: null }), 'en')).toBe(
      'You completed the study! View your participation history.',
    );
  });

  it('행사 변경 항목이 둘 이상이면 「·」 로 잇는다', () => {
    const row = of('EVENT_DETAILS_CHANGED', { changedFields: ['TIME', 'ONLINE_URL'] }, EVENT_SUBJECT);
    expect(notificationMessage(row, 'ko')).toBe('행사 일시·온라인 참여 링크가 변경되었어요. 변경된 안내를 확인해 주세요.');
    expect(notificationMessage(row, 'en')).toBe('The event time and online joining link changed. Check the updated details.');
    const venue = of('EVENT_DETAILS_CHANGED', { changedFields: ['VENUE'] }, EVENT_SUBJECT);
    expect(notificationMessage(venue, 'ko')).toBe('행사 장소 안내가 변경되었어요. 방문 전 위치를 확인해 주세요.');
  });

  it('참가 확정은 방식마다, 문의 답변은 종류마다', () => {
    expect(notificationMessage(of('EVENT_REGISTRATION_CONFIRMED', { registrationId: 1, channel: 'OFFLINE' }, EVENT_SUBJECT), 'ko')).toBe(
      '오프라인 참가가 확정되었어요. 장소와 일정을 확인해 주세요.',
    );
    expect(notificationMessage(of('FEEDBACK_REPLIED', { feedbackType: 'BUG' }), 'ko')).toBe('오류 신고에 답변이 도착했어요.');
    expect(notificationMessage(of('FEEDBACK_REPLIED', { feedbackType: 'IDEA' }), 'en')).toBe('You have a reply to your suggestion.');
  });

  it('탈퇴한 작성자는 화면 언어로 「탈퇴한 회원」', () => {
    expect(senderLabel('탈퇴한 회원', true, 'ko')).toBe('탈퇴한 회원');
    expect(senderLabel('탈퇴한 회원', true, 'en')).toBe('Withdrawn member');
  });

  it('행사 메일 보낸 사람은 운영진으로 번역한다', () => {
    expect(senderLabel('STUDYCLUB_TEAM', false, 'ko')).toBe('스터디클럽 운영진');
    expect(senderLabel('STUDYCLUB_TEAM', false, 'en')).toBe('StudyClub team');
    expect(senderLabel('목요일반 네비게이터', false, 'en')).toBe('목요일반 네비게이터');
  });
});
