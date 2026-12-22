import { describe, expect, it } from 'vitest';

import { studyQuery, toStudy, toStudyFromDetail } from './model';

const apiStudy = {
  studyId: 7,
  title: '데일리 리트코드',
  oneLineSummary: '매일 알고리즘 문제 풀이',
  category: 'ALGORITHM',
  studyKind: 'STUDY' as const,
  thumbnailUrl: null,
  schedule: '매주 화 21:00 KST',
  recruitmentTimeZones: { mode: 'selected' as const, zones: ['Asia/Seoul'] },
  recruitmentTimeZoneLabel: '한국',
  canApply: true,
  recruitDeadlineFormatted: {
    localDate: '2026-09-30',
    localTime: '23:59',
    displayTimeZone: 'Asia/Seoul',
    abbreviation: 'KST',
    offsetLabel: 'UTC+09:00',
  },
  startAtFormatted: null,
  status: 'OPEN' as const,
  phase: 'RECRUITING' as const,
  recruitStatus: 'RECRUITING' as const,
  capacity: 30,
  currentApplicants: 12,
  // 백오피스가 저장하는 값 — 서울 9월 30일 23:59:59. 화면은 서울 날짜로 읽는다 (@studyclub/utils)
  recruitDeadlineAt: '2026-09-30T14:59:59Z',
  startAt: '2026-10-01T00:00:00Z',
  endAt: null,
  closingSoon: false,
};

describe('studyQuery', () => {
  it('화면 조건을 백엔드 enum 쿼리로 올리고, 빈 조건은 보내지 않는다', () => {
    const q = studyQuery({
      keyword: '  리트코드 ',
      status: 'recruiting',
      recruitmentZone: 'America/Toronto',
      category: 'ALGORITHM',
    });
    expect(Object.fromEntries(q)).toEqual({
      limit: '100',
      keyword: '리트코드',
      status: 'RECRUITING',
      recruitmentZone: 'America/Toronto',
      category: 'ALGORITHM',
    });
    expect(Object.fromEntries(studyQuery({ keyword: ' ' }))).toEqual({ limit: '100' });
  });
});

describe('toStudy', () => {
  it('카테고리는 표시 이름으로, 단계는 화면 상태로 바꾼다', () => {
    const s = toStudy(apiStudy);
    expect(s.category).toBe('알고리즘');
    expect(s.status).toBe('recruiting');
    expect(s.summary.ko).toBe('매일 알고리즘 문제 풀이');
    expect(s.recruitment).toEqual({ status: 'open', deadline: '2026-09-30' });
  });

  it('목록의 킥오프 날짜를 표시 시간대의 날짜로 싣는다', () => {
    const formatted = { ...apiStudy, kickoffAtFormatted: { localDate: '2026-12-28' } } as typeof apiStudy;
    expect(toStudy(formatted).kickoffLocalDate).toBe('2026-12-28');
    expect(toStudy(apiStudy).kickoffLocalDate).toBeUndefined();
  });

  it('마감 없이 모집 중이면 always, 모집이 닫혔으면 closed', () => {
    expect(toStudy({ ...apiStudy, recruitDeadlineAt: null }).recruitment?.status).toBe('always');
    expect(toStudy({ ...apiStudy, recruitStatus: 'RECRUIT_CLOSED' }).recruitment?.status).toBe('closed');
  });
});

describe('시간대', () => {
  it('모집 정보와 입력한 일정을 독립적으로 유지한다', () => {
    expect(toStudy(apiStudy).recruitmentTimeZones).toEqual(apiStudy.recruitmentTimeZones);
    expect(toStudy(apiStudy).schedule?.ko).toBe(apiStudy.schedule);
  });

  it('상세도 같은 값을 싣는다', () => {
    const detail = {
      id: 7,
      programId: 3,
      title: '데일리 리트코드',
      oneLineSummary: '매일 알고리즘 문제 풀이',
      description: null,
      category: 'ALGORITHM',
      studyKind: 'STUDY' as const,
      thumbnailUrl: null,
      status: 'OPEN' as const,
      recruitStatus: 'RECRUITING' as const,
      curriculum: null,
      capacity: 30,
      recruitDeadlineAt: null,
      schedule: null,
      recruitmentTimeZones: { mode: 'selected' as const, zones: ['America/Los_Angeles'] },
      recruitmentTimeZoneLabel: '미국 · LA',
      canApply: false,
      recruitDeadlineFormatted: null,
      startAtFormatted: null,
      startAt: null,
      endAt: null,
      discordChannelUrl: null,
      driveUrl: null,
      programTitle: '테스트 프로그램',
      discordLinked: false,
      kickoffAt: null,
      kickoffAtFormatted: null,
    };
    expect(toStudyFromDetail(detail).recruitmentTimeZoneLabel).toBe('미국 · LA');
    expect(toStudyFromDetail(detail).kickoffLabel).toBeUndefined();
  });

  it('킥오프는 서버가 포맷한 값을 그대로 라벨로 싣는다', () => {
    const detail = {
      id: 7,
      programId: 3,
      title: '데일리 리트코드',
      oneLineSummary: '매일 알고리즘 문제 풀이',
      description: null,
      category: 'ALGORITHM',
      studyKind: 'STUDY' as const,
      thumbnailUrl: null,
      status: 'OPEN' as const,
      recruitStatus: 'RECRUITING' as const,
      curriculum: null,
      capacity: 30,
      recruitDeadlineAt: null,
      schedule: null,
      recruitmentTimeZones: { mode: 'unset' as const, zones: [] },
      recruitmentTimeZoneLabel: '',
      canApply: false,
      recruitDeadlineFormatted: null,
      startAtFormatted: null,
      startAt: null,
      endAt: null,
      discordChannelUrl: null,
      driveUrl: null,
      programTitle: '테스트 프로그램',
      discordLinked: false,
      kickoffAt: '2026-12-20T11:00:00Z',
      kickoffAtFormatted: {
        displayTimeZone: 'Asia/Seoul',
        localDate: '2026-12-20',
        localTime: '20:00',
        abbreviation: 'KST',
        offsetLabel: 'UTC+09:00',
      },
    };
    expect(toStudyFromDetail(detail).kickoffLabel).toBe('2026-12-20 20:00 KST');
  });
});
