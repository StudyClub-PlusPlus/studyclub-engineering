import { describe, expect, it } from 'vitest';

import { zoneLabel, zoneSearchText } from './time-zones';

describe('밴쿠버 시간대', () => {
  it.each(['America/Vancouver', 'Canada/Pacific'])('%s는 거주 도시와 같은 이름을 쓰고 이전 표기로도 검색된다', (zone) => {
    expect(zoneLabel(zone, 'ko')).toBe('캐나다 · 밴쿠버');
    expect(zoneLabel(zone, 'en')).toBe('Canada · Vancouver');
    expect(zoneSearchText(zone)).toContain('밴쿠버');
    expect(zoneSearchText(zone)).toContain('벤쿠버');
  });
});
