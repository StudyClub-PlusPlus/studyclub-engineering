import type { RecruitmentTimeZones, Study } from '@studyclub/types';
import { describe, expect, it } from 'vitest';

import { recruitmentZoneCandidates, recruitmentZoneLabel } from './recruitment-timezones';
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

describe('recruitmentZoneLabel', () => {
  const label = (recruitmentTimeZones: RecruitmentTimeZones, locale: 'ko' | 'en' = 'ko') =>
    recruitmentZoneLabel({ recruitmentTimeZones } as Study, locale);
  const selected = (...zones: string[]): RecruitmentTimeZones => ({ mode: 'selected', zones });

  it('두 나라를 함께 모집하면 「한국 미국 동시 진행」이다', () => {
    expect(label({ mode: 'all', zones: [] })).toBe('한국 미국 동시 진행');
    expect(label(selected('America/Los_Angeles', 'Asia/Seoul'))).toBe('한국 미국 동시 진행');
  });

  it('한 나라만 모집하면 「단독 진행」이다', () => {
    expect(label(selected('Asia/Seoul'))).toBe('한국 단독 진행');
    expect(label(selected('America/New_York', 'America/Los_Angeles'))).toBe('미국 단독 진행');
  });

  it('그 밖의 지역이 섞이거나 미정 · 영어면 기존 표기를 쓴다', () => {
    expect(label(selected('Asia/Seoul', 'America/Toronto'))).toBe('한국 / 캐나다 · 토론토');
    expect(label({ mode: 'unset', zones: [] })).toBe('미정');
    expect(label({ mode: 'all', zones: [] }, 'en')).toBe('Open to all time zones');
  });
});
