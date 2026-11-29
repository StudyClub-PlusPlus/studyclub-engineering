import { instantZoneLabel, isNamedTimeZone } from '@studyclub/utils';

export { scheduleZoneTitle, zoneSymbol } from '@studyclub/utils';

export const isValidZone = isNamedTimeZone;

/** 프로필 → 브라우저 → 최종 기본값. 거주 권역으로 동부·서부를 추측하지 않는다. */
export function resolveDisplayZone(profile?: string | null, browser?: string | null): string {
  return isValidZone(profile) ? profile : isValidZone(browser) ? browser : 'Asia/Seoul';
}

/** 날짜가 있는 회차에는 그 순간의 약칭을 쓴다. */
export const zoneAbbreviation = instantZoneLabel;
