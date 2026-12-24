import type { RecruitmentTimeZones, Study } from '@studyclub/types';

import type { Locale } from '@studyclub/types';
import { isNamedTimeZone as isValidZone } from './time-zones';
import { availableZones, memberTimeZones, zoneLabel } from './time-zones';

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

const RECRUITMENT_COUNTRIES = ['한국', '미국'];

/** 모집 시간대 선택 목록. 이미 저장된 지역은 다른 나라여도 해제할 수 있어야 한다. */
export function recruitmentZoneCandidates(selected: readonly string[]): string[] {
  const zones = availableZones('').filter((zone) => RECRUITMENT_COUNTRIES.includes(zoneLabel(zone, 'ko').split(' · ')[0]!));
  return memberTimeZones('', 'ko', [...zones, ...selected]);
}

/** 모집 안내·목록 필터에서 쓰는 짧은 지역명. 저장하는 IANA ID는 유지한다. */
export function recruitmentLocationLabel(zone: string, locale: Locale): string {
  if (locale === 'ko' && zone === 'Asia/Seoul') return '한국';
  if (locale === 'ko' && zone === 'America/Los_Angeles') return '미국 · LA';
  return zoneLabel(zone, locale);
}

/** 사용자 사이트의 진행 시간대 문구. 서버 `RecruitmentTimeZones#siteLabel` 과 같다. 콘솔 목록은 서버의 `label()` 을 쓴다. */
export function recruitmentZoneLabel(study: Study, locale: Locale): string {
  const value = recruitmentTimeZones(study);
  if (value.mode === 'all') return locale === 'ko' ? '한국 미국 동시 진행' : 'Open to all time zones';
  if (value.mode === 'unset' || !value.zones.length) return locale === 'ko' ? '미정' : 'TBD';
  if (locale === 'ko') {
    const countries = new Set(value.zones.map((zone) => zoneLabel(zone, 'ko').split(' · ')[0]!));
    if ([...countries].every((country) => RECRUITMENT_COUNTRIES.includes(country))) {
      return countries.size > 1 ? '한국 미국 동시 진행' : `${[...countries][0]} 단독 진행`;
    }
  }
  return memberTimeZones('', locale, value.zones)
    .map((zone) => recruitmentLocationLabel(zone, locale))
    .join(' / ');
}

export function matchesRecruitmentZone(study: Study, zone: string): boolean {
  if (zone === 'all') return true;
  const value = recruitmentTimeZones(study);
  return value.mode === 'all' || value.mode === 'unset' || (value.mode === 'selected' && value.zones.includes(zone));
}

export function recruitmentZoneOptions(studies: Study[], locale: Locale): string[] {
  return memberTimeZones(
    '',
    locale,
    studies.flatMap((study) => {
      const value = recruitmentTimeZones(study);
      return value.mode === 'selected' ? value.zones : [];
    }),
  );
}
