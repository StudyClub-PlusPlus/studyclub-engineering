import { describe, expect, it } from 'vitest';

import { localDateTime, relativeTimeChanges, scheduleZoneTitle, zoneSymbol } from './schedule-timezone-display';

describe('반복 회차의 지역 시각 안내', () => {
  it('반의 시각은 유지하고 조회 지역에서 달라지는 회차만 알린다', () => {
    expect(
      relativeTimeChanges(['2027-03-11T11:00:00Z', '2027-03-18T11:00:00Z'], 'Asia/Seoul', 'America/Toronto'),
    ).toEqual([{ at: '2027-03-18T11:00:00Z', before: '06:00', after: '07:00' }]);
  });
  it('두 지역이 같이 전환하거나 같은 시간대면 안내하지 않는다', () => {
    const times = ['2027-03-11T00:00:00Z', '2027-03-18T23:00:00Z'];
    expect(relativeTimeChanges(times, 'America/New_York', 'America/Toronto')).toEqual([]);
    expect(relativeTimeChanges(times, 'America/New_York', 'America/New_York')).toEqual([]);
  });
  it('런던과 LA의 전환 주가 다르면 두 번의 변경을 각각 알린다', () => {
    expect(
      relativeTimeChanges(
        ['2027-10-20T18:00:00Z', '2027-11-03T19:00:00Z', '2027-11-10T19:00:00Z'],
        'Europe/London',
        'America/Los_Angeles',
      ),
    ).toEqual([
      { at: '2027-11-03T19:00:00Z', before: '11:00', after: '12:00' },
      { at: '2027-11-10T19:00:00Z', before: '12:00', after: '11:00' },
    ]);
  });
  it('밴쿠버는 연중 UTC−7을 유지하고 LA의 겨울 전환만 반영한다', () => {
    expect(
      relativeTimeChanges(['2027-11-03T02:00:00Z', '2027-11-10T02:00:00Z'], 'America/Vancouver', 'America/Los_Angeles'),
    ).toEqual([{ at: '2027-11-10T02:00:00Z', before: '19:00', after: '18:00' }]);
    expect(localDateTime(new Date('2027-11-10T02:00:00Z'), 'America/Vancouver')).toBe('2027-11-09 (화) 19:00');
  });
  it('날짜 경계를 넘는 시각과 시간대 제목을 표시한다', () => {
    expect(localDateTime(new Date('2027-03-11T02:00:00Z'), 'America/Los_Angeles')).toBe('2027-03-10 (수) 18:00');
    expect(scheduleZoneTitle('America/Toronto')).toBe('토론토(ET)');
    expect(scheduleZoneTitle('America/Toronto', 'ko', new Date('2027-03-11T02:00:00Z'))).toBe('토론토(EST)');
    expect(relativeTimeChanges([], 'Asia/Seoul', 'America/Toronto')).toEqual([]);
  });
});

describe('날짜 없는 시간대 표기', () => {
  it('한국 · 북미는 KST · ET · PCT · PT, 그 밖에 약칭이 있는 시간대는 약칭', () => {
    expect(['Asia/Seoul', 'America/Toronto', 'America/Vancouver', 'America/Los_Angeles'].map(zoneSymbol)).toEqual([
      'KST',
      'ET',
      'PCT',
      'PT',
    ]);
    expect(zoneSymbol('America/Chicago')).toBe('CT');
    expect(zoneSymbol('Pacific/Honolulu')).toBe('HST');
  });
  it('약칭이 없는 시간대는 「Sydney Time」 · 「United Kingdom Time」 같은 긴 이름 대신 도시 이름', () => {
    expect(zoneSymbol('Australia/Sydney')).toBe('Sydney');
    expect(zoneSymbol('Europe/London')).toBe('London');
    expect(zoneSymbol('America/Argentina/Buenos_Aires')).toBe('Buenos Aires');
  });
  it('UTC 는 오프셋(GMT+0)이 아니라 UTC, 옛 IANA 이름은 시간대 고르기와 같은 도시 이름', () => {
    expect(zoneSymbol('UTC')).toBe('UTC');
    expect(zoneSymbol('Asia/Calcutta')).toBe('Kolkata');
    expect(zoneSymbol('Europe/Kiev')).toBe('Kyiv');
  });
  it('제목의 지역 이름이 표기로 끝나면 괄호로 되풀이하지 않는다', () => {
    expect(scheduleZoneTitle('Australia/Sydney', 'en')).toBe('Australia · Sydney');
    expect(scheduleZoneTitle('Australia/Sydney', 'ko')).toBe('오스트레일리아 · 시드니(Sydney)');
  });
});
