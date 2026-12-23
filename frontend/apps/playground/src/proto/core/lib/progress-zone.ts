import { recruitmentLocationLabel, recruitmentTimeZones, recruitmentZoneLabel } from '@core/lib/recruitment-timezones';
import type { Locale, Study } from '@studyclub/types';

/** 진행 시간대 문구. 한국 · 미국 밖의 지역이 저장된 옛 데이터는 지역 이름을 그대로 보인다. */
export function progressZoneLabel(study: Study, locale: Locale): string {
  const { mode, zones } = recruitmentTimeZones(study);
  const countries = new Set(zones.map((zone) => recruitmentLocationLabel(zone, 'ko').split(' · ')[0]));
  const known = [...countries].every((country) => country === '한국' || country === '미국');
  if (mode === 'unset' || (mode === 'selected' && (!zones.length || !known))) {
    return recruitmentZoneLabel(study, locale);
  }
  if (mode === 'all' || countries.size === 2) {
    return locale === 'ko' ? '한국 미국 동시 진행' : 'Korea and US together';
  }
  if (countries.has('한국')) return locale === 'ko' ? '한국 단독 진행' : 'Korea only';
  return locale === 'ko' ? '미국 단독 진행' : 'US only';
}
