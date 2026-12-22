import { describe, expect, it } from 'vitest';

import { captainProgress, cohortScore, cohortSpan, crewProgress } from './club-card';
import type { JoinedStudy } from './types';

const NOW = new Date('2026-12-16T03:00:00Z');
// 클럽 회차는 그 날 0시(KST) = 전날 15:00Z
const at = (month: number, day: number) => new Date(Date.UTC(2026, month - 1, day - 1, 15)).toISOString();

function club(marks: Record<number, 'present' | 'late' | 'absent' | 'excused'>, rate: number | null = 0.79) {
  const meetings = Array.from({ length: 31 }, (_, i) => ({
    id: String(i + 1),
    no: i + 1,
    date: '',
    scheduledAt: at(12, i + 1),
  }));
  return {
    startAt: at(12, 1),
    meetings,
    myAttendance: Object.fromEntries(Object.entries(marks).map(([d, v]) => [d, v])),
    attendanceRate: rate,
  } as unknown as JoinedStudy;
}

describe('내 스터디 클럽 카드', () => {
  it('기간은 그 달 1일 ~ 말일', () => {
    expect(cohortSpan(club({}))).toBe('2026-12-01 ~ 2026-12-31');
  });

  it('크루 진행 줄 — 몇째 날 · 출석 일수(지각 0.5일) · 서버 출석률', () => {
    expect(crewProgress(club({ 1: 'present', 2: 'late', 3: 'absent', 4: 'excused' }), NOW)).toBe(
      '16일째 · 출석 1.5일 · 출석률 79%',
    );
    expect(crewProgress(club({}, null), NOW)).toBe('16일째 · 출석 0일');
  });

  it('캡틴 진행 줄 — 참여 중인 멤버 수 · 기수 출석률', () => {
    expect(captainProgress(club({}), { members: 11, rate: 0.72 }, NOW)).toBe('16일째 · 멤버 11 · 출석률 72%');
    expect(captainProgress(club({}), undefined, NOW)).toBe('16일째');
  });

  it('완주 점수판은 출석 · 지각한 날 / 그 달 날짜 수', () => {
    const score = cohortScore(club({ 1: 'present', 2: 'late', 3: 'absent', 31: 'present' }));
    expect(score).toMatchObject({ attended: 3, total: 31 });
    expect(score.bars.filter(Boolean)).toHaveLength(3);
    expect(score.bars[30]).toBe(true);
  });

  it.each([
    ['첫 월요일 시작', '2027-01-03T15:00:00Z', '2027-01-31T15:00:00Z', '2027-01-04 ~ 2027-01-31', 28],
    ['달 중간 시작', '2027-03-14T15:00:00Z', '2027-03-31T15:00:00Z', '2027-03-15 ~ 2027-03-31', 17],
    ['달 중간 시작 · 종료 없음', '2027-03-14T15:00:00Z', null, '2027-03-15 ~ 2027-03-31', 17],
  ])('저장된 시작일부터 센다 — %s', (_, startAt, endAt, span, total) => {
    const cohort = { startAt, endAt, meetings: [], myAttendance: {} } as unknown as JoinedStudy;

    expect(cohortSpan(cohort)).toBe(span);
    expect(cohortScore(cohort).total).toBe(total);
    expect(crewProgress(cohort, new Date(startAt))).toContain('1일째');
  });

  it('기간이 다음 달로 넘어가는 기수는 종료 전날까지 센다', () => {
    const march = {
      startAt: '2027-02-28T15:00:00Z',
      endAt: '2027-04-04T15:00:00Z',
      meetings: [{ id: '1', no: 1, date: '', scheduledAt: '2027-04-03T15:00:00Z' }],
      myAttendance: { '1': 'present' },
      attendanceRate: 1,
    } as unknown as JoinedStudy;

    expect(cohortSpan(march)).toBe('2027-03-01 ~ 2027-04-04');
    expect(cohortScore(march)).toMatchObject({ attended: 1, total: 35 });
    expect(crewProgress(march, new Date('2027-04-02T00:00:00Z'))).toContain('33일째');
  });
});
