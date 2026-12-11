import type { RecruitmentTimeZones, Study } from '@studyclub/types';

import type { Locale } from '@studyclub/types';
import { isNamedTimeZone as isValidZone } from './time-zones';
import { zoneLabel } from './time-zones';

export function recruitmentTimeZones(study: Study): RecruitmentTimeZones {
  const saved = study.recruitmentTimeZones;
  if (saved) {
    if (saved.mode !== 'selected') return { mode: saved.mode, zones: [] };
    const zones = [...new Set(saved.zones.filter(isValidZone))];
    return { mode: zones.length ? 'selected' : 'unset', zones };
  }
  // 기존 동시 진행은 서울·LA이며, 전 세계 모집으로 바꾸지 않는다.
  const zones =
    study.timezone === 'both'
      ? ['Asia/Seoul', 'America/Los_Angeles']
      : study.timezone === 'KST'
        ? ['Asia/Seoul']
        : study.timezone === 'PST'
          ? ['America/Los_Angeles']
          : [];
  return { mode: zones.length ? 'selected' : 'unset', zones };
}

/**
 * 모집 지역 — 스터디가 **어느 나라 기준으로 진행되는지** 알리는 값이다 (언어 · 활동 시간대). 정확한 시간대가 아니다 (POL-0006).
 *
 * 화면은 미정 · 한국 · 미국 · 동시 넷만 고른다. 저장 모양(`mode` · `zones`)은 그대로 두고 대표 시간대로 옮긴다 —
 * 한국 = 서울, 미국 = LA(서부 · 동부를 나누지 않는다), 동시 = 둘 다.
 */
export type RecruitmentRegion = 'unset' | 'kr' | 'us' | 'both';

export const RECRUITMENT_REGIONS: readonly RecruitmentRegion[] = ['unset', 'kr', 'us', 'both'];

const KR_ZONE = 'Asia/Seoul';
const US_ZONE = 'America/Los_Angeles';
const US_ZONES = new Set([
  'America/Los_Angeles', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix',
  'America/Anchorage', 'America/Detroit', 'Pacific/Honolulu',
]);

const REGION_LABEL: Record<Locale, Record<RecruitmentRegion, string>> = {
  ko: { unset: '미정', kr: '한국', us: '미국', both: '동시' },
  en: { unset: 'TBD', kr: 'Korea', us: 'US', both: 'Korea & US' },
};

export function recruitmentRegionLabel(region: RecruitmentRegion, locale: Locale): string {
  return (REGION_LABEL[locale] ?? REGION_LABEL.ko)[region];
}

/** 저장 값 → 지역. 예전 「모든 시간대」(`all`)는 동시로 읽고, 한국 · 미국 밖 시간대만 고른 옛 값은 미정으로 읽는다. */
export function regionOf(value: RecruitmentTimeZones): RecruitmentRegion {
  if (value.mode === 'all') return 'both';
  if (value.mode !== 'selected') return 'unset';
  const kr = value.zones.includes(KR_ZONE);
  const us = value.zones.some((zone) => US_ZONES.has(zone));
  return kr && us ? 'both' : kr ? 'kr' : us ? 'us' : 'unset';
}

/** 지역 → 저장 값. */
export function regionTimeZones(region: RecruitmentRegion): RecruitmentTimeZones {
  if (region === 'kr') return { mode: 'selected', zones: [KR_ZONE] };
  if (region === 'us') return { mode: 'selected', zones: [US_ZONE] };
  if (region === 'both') return { mode: 'selected', zones: [KR_ZONE, US_ZONE] };
  return { mode: 'unset', zones: [] };
}

export function recruitmentRegion(study: Study): RecruitmentRegion {
  return regionOf(recruitmentTimeZones(study));
}

/** 모집 안내·목록 필터에서 쓰는 짧은 지역명. 저장하는 IANA ID는 유지한다. */
export function recruitmentLocationLabel(zone: string, locale: Locale): string {
  if (zone === KR_ZONE) return recruitmentRegionLabel('kr', locale);
  if (US_ZONES.has(zone)) return recruitmentRegionLabel('us', locale);
  return zoneLabel(zone, locale);
}

export function recruitmentZoneLabel(study: Study, locale: Locale): string {
  return recruitmentRegionLabel(recruitmentRegion(study), locale);
}

/**
 * 사이트 목록 필터. 한국을 고르면 한국 · 동시, 미국을 고르면 미국 · 동시, 동시를 고르면 동시만 보인다.
 * 미정은 어느 지역을 골라도 보인다 — 아직 정하지 않은 스터디를 숨기지 않는다.
 */
export function matchesRecruitmentRegion(study: Study, filter: RecruitmentRegion | 'all'): boolean {
  if (filter === 'all' || filter === 'unset') return true;
  const region = recruitmentRegion(study);
  if (region === 'unset') return true;
  if (filter === 'both') return region === 'both';
  return region === filter || region === 'both';
}

/** 목록 필터 칩 — 늘 이 순서다. */
export const RECRUITMENT_REGION_FILTERS: readonly RecruitmentRegion[] = ['kr', 'us', 'both'];
