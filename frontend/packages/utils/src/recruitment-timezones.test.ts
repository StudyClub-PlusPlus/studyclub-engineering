import { describe, expect, it } from 'vitest';

import { recruitmentZoneCandidates } from './recruitment-timezones';
import { zoneLabel } from './time-zones';

const country = (zone: string) => zoneLabel(zone, 'ko').split(' · ')[0];

describe('recruitmentZoneCandidates', () => {
  it('한국과 미국 지역만 한국부터 보여준다', () => {
    const zones = recruitmentZoneCandidates([]);
    expect(zones[0]).toBe('Asia/Seoul');
    expect(zones).toContain('America/New_York');
    expect(zones).toContain('America/Los_Angeles');
    expect(new Set(zones.map(country))).toEqual(new Set(['한국', '미국']));
  });

  it('이미 저장된 다른 나라 지역은 해제할 수 있게 남긴다', () => {
    const zones = recruitmentZoneCandidates(['America/Toronto', 'Asia/Seoul']);
    expect(zones).toContain('America/Toronto');
    expect(zones).not.toContain('America/Vancouver');
    expect(zones.filter((zone) => zone === 'Asia/Seoul')).toHaveLength(1);
  });
});
