import type { Study } from '@studyclub/types';
import { describe, expect, it } from 'vitest';

import { recruitBadge, recruitState, studyDateLine, studyStartValue, studyTimezoneLabel } from './recruit';

const base: Study = {
  id: '1',
  study_id: 1,
  title: { ko: '스터디', en: 'Study' },
  summary: { ko: '소개', en: 'Summary' },
  status: 'recruiting',
  format: 'online',
};

describe('모집 시간대', () => {
  it('일정에 KST가 있어도 모집 지역을 추정하지 않는다', () => {
    expect(studyTimezoneLabel({ ...base, schedule: { ko: '목 20:00 KST', en: '' } }, 'ko')).toBe('미정');
  });
  it('동일한 순간에 어느 지역에서도 신청이 닫힌다', () => {
    const study = { ...base, canApply: true, recruitDeadlineAt: '2026-11-10T07:59:59Z' };
    expect(recruitState(study, new Date('2026-11-10T07:59:58.999Z'))).toBe('apply');
    expect(recruitState(study, new Date('2026-11-10T07:59:59Z'))).toBe('closed');
  });
});

// 백오피스는 시작일을 서울 00:00, 마감일을 서울 23:59:59 로 저장한다
describe('서울 날짜로 읽는다', () => {
  it('시작 예정일 — 서울 10월 15일 00:00(UTC 10월 14일 15:00)은 10월 15일이다', () => {
    expect(studyStartValue({ ...base, startAt: '2026-10-14T15:00:00Z' }, 'ko')).toBe('2026-10-15');
  });

  it('시작 예정일 — 날짜만 있으면 그대로, 없으면 미정', () => {
    expect(studyStartValue({ ...base, startAt: '2026-10-15' }, 'ko')).toBe('2026-10-15');
    expect(studyStartValue(base, 'ko')).toBe('미정');
  });

  const due = { ...base, recruitment: { status: 'open' as const, deadline: '2026-11-05' } };

  it('D-N — 서울 11월 2일 오전 8시(UTC 11월 1일)에도 D-3 이다', () => {
    const seoulMorning = new Date('2026-11-01T23:00:00Z');
    expect(recruitBadge(due, 'ko', seoulMorning).label).toBe('모집 중 (D-3)');
  });

  it('마감 — 서울 11월 6일 오전 1시(UTC 11월 5일)면 마감이다', () => {
    const afterDeadline = new Date('2026-11-05T16:00:00Z');
    expect(recruitState(due, afterDeadline)).toBe('closed');
    expect(recruitState(due, new Date('2026-11-05T14:00:00Z'))).toBe('apply');
  });
});

// 모집과 진행을 따로 본다 — specs/study-recruit-status/spec.md
describe('진행 중 추가 모집', () => {
  const now = new Date('2026-12-11T00:00:00Z');

  it('진행 중이어도 서버가 신청을 받으면 신청할 수 있고 배지가 추가 모집을 말한다', () => {
    const ongoing = { ...base, status: 'ongoing' as const, canApply: true, recruitDeadlineAt: '2026-12-20T14:59:59Z' };
    expect(recruitState(ongoing, now)).toBe('apply');
    expect(recruitBadge(ongoing, 'ko', now)).toEqual({ label: '진행 중 · 추가 모집', dotClass: 'bg-recruiting-dot' });
  });

  it('진행 중이고 모집이 닫혔으면 진행 중 배지만', () => {
    const ongoing = { ...base, status: 'ongoing' as const, canApply: false };
    expect(recruitState(ongoing, now)).toBe('closed');
    expect(recruitBadge(ongoing, 'ko', now).label).toBe('진행 중');
  });

  it('시작 예정(시작 전 마감)은 신청할 수 없고 시작 예정 배지', () => {
    const upcoming = { ...base, status: 'upcoming' as const, canApply: false };
    expect(recruitState(upcoming, now)).toBe('closed');
    expect(recruitBadge(upcoming, 'ko', now).label).toBe('시작 예정');
  });
});

describe('목록 카드의 배지와 날짜 줄', () => {
  const now = new Date('2026-12-11T00:00:00Z');
  const open = {
    ...base,
    canApply: true,
    recruitDeadlineAt: '2026-12-20T14:59:59Z',
    kickoffLocalDate: '2026-12-28',
    startLocalDate: '2027-01-04',
  };

  it('종료 스터디는 종료 배지', () => {
    expect(recruitBadge({ ...base, status: 'closed' }, 'ko', now).label).toBe('종료');
  });

  it('마감일이 없는 모집은 상시 모집이 아니라 모집 중', () => {
    expect(recruitBadge({ ...base, canApply: true }, 'ko', now).label).toBe('모집 중');
  });

  it('신청을 받는 시작 전 스터디는 킥오프와 시작을 함께 적는다 (다른 연도는 연도 포함)', () => {
    expect(studyDateLine(open, 'ko', now)).toBe('킥오프 12/28 · 시작 2027/01/04');
  });

  it('진행 중 추가 모집에는 지난 킥오프를 적지 않는다', () => {
    expect(studyDateLine({ ...open, status: 'ongoing' }, 'ko', now)).toBe('시작 2027/01/04');
  });

  it('정해진 날짜가 없으면 줄이 없다', () => {
    expect(studyDateLine(base, 'ko', now)).toBeUndefined();
  });
});
