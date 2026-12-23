import type { Locale, Study } from '@studyclub/types';
import { recruitmentLocationLabel, recruitmentTimeZones, recruitmentZoneLabel as baseLabel } from '@studyclub/utils';

export {
  recruitmentTimeZones,
  recruitmentLocationLabel,
  matchesRecruitmentZone,
  recruitmentZoneOptions,
} from '@studyclub/utils';

/** 목록 · 상세의 진행 시간대 문구. 실제 앱이 함께 쓰는 utils 라벨은 아직 바뀌지 않았다. */
export function recruitmentZoneLabel(study: Study, locale: Locale): string {
  const { mode, zones } = recruitmentTimeZones(study);
  if (locale === 'ko' && mode === 'all') return '한국 미국 동시 진행';
  if (locale === 'ko' && mode === 'selected') {
    const countries = [...new Set(zones.map((zone) => recruitmentLocationLabel(zone, locale).split(' · ')[0]))].sort().join();
    if (countries === '미국,한국') return '한국 미국 동시 진행';
    if (countries === '한국') return '한국 단독 진행';
    if (countries === '미국') return '미국 단독 진행';
  }
  return baseLabel(study, locale);
}
