import type { Locale } from '@studyclub/types';
import { zoneLabel } from '@studyclub/utils';

import { PROFILE_LOCATIONS } from './profile-locations';

export const REAL_NAME_MAX = 12;
export const JOB_CUSTOM_MAX = 10;
export const NICKNAME_CITY_MAX = 8;
export const DISCORD_NICKNAME_MAX = 32;
export const CUSTOM_JOB_VALUE = '__custom__';

/**
 * 디스코드 서버 별명(`이름/직군/지역`)의 지역 표기 예외 매핑.
 * 기본은 한국어 도시명을 쓰고, 8자 초과 도시(`스리자야와르데네푸라코테`)와
 * 관용 약칭이 더 자연스러운 주요 미국 도시는 짧은 표기를 사용한다.
 */
const NICKNAME_CITY_OVERRIDES: Record<string, string> = {
  'LK:Sri Jayawardenepura Kotte': '코테',
  'US:San Francisco': 'SF',
  'US:Los Angeles': 'LA',
  'US:Washington, D.C.': 'DC',
};

/**
 * 주요 도시의 관용 약칭과 동일 시 내 대표 생활권 검색어.
 * 다른 시에 속한 해외 위성도시(Mississauga·Burnaby 등)는 포함하지 않는다.
 */
const CITY_SEARCH_ALIASES: Record<string, string> = {
  'US:Los Angeles': 'LA 엘에이 로스엔젤레스',
  'US:San Francisco': 'SF 샌프란',
  'US:New York': 'NYC 뉴욕시',
  'US:Washington, D.C.': 'DC 워싱턴DC 워싱턴',
  'US:San Jose': 'SJ 새너제이',
  'KR:Seongnam': '판교 분당',
  'KR:Goyang': '일산',
  'KR:Incheon': '송도',
  'KR:Hwaseong': '동탄',
  'KR:Suwon': '광교 영통',
};

const CONTROL_CHAR = /\p{Cc}/u;
const EMOJI_CHAR = /\p{Extended_Pictographic}/u;

export type JobPreset = {
  /** DB·디스코드 조합에 넘길 짧은 표준 코드 (예: SWE, BE, PM, 학생). */
  code: string;
  ko: string;
  en: string;
  keywords: string;
};

/**
 * 실제 스터디클럽 디스코드 539명 멤버 별명 분포를 반영한 직군 프리셋.
 * 화면 드롭다운에는 풀네임만 노출하고, 저장·디스코드 전달 시 짧은 코드를 사용한다.
 */
export const JOB_PRESETS: readonly JobPreset[] = [
  { code: 'SWE', ko: '소프트웨어 엔지니어', en: 'Software Engineer', keywords: 'SWE SDE SE 개발자 소프트웨어' },
  { code: 'BE', ko: '백엔드 엔지니어', en: 'Backend Engineer', keywords: 'BE backend 백엔드 서버' },
  { code: 'FE', ko: '프론트엔드 엔지니어', en: 'Frontend Engineer', keywords: 'FE frontend 프론트엔드 웹' },
  { code: 'MLE', ko: 'AI · 머신러닝 엔지니어', en: 'AI / ML Engineer', keywords: 'MLE ML AI 인공지능 머신러닝 딥러닝' },
  { code: 'DS', ko: '데이터 사이언티스트', en: 'Data Scientist', keywords: 'DS data scientist 데이터 사이언스' },
  { code: 'DE', ko: '데이터 엔지니어', en: 'Data Engineer', keywords: 'DE data engineer 데이터 엔지니어' },
  { code: 'DA', ko: '데이터 분석가', en: 'Data Analyst', keywords: 'DA BA analytics 데이터 분석' },
  {
    code: 'DevOps',
    ko: '클라우드 · 인프라 엔지니어',
    en: 'Cloud / Infra Engineer',
    keywords: 'DevOps SRE Cloud Infra 클라우드 인프라',
  },
  {
    code: 'HWE',
    ko: '하드웨어 · 펌웨어 엔지니어',
    en: 'Hardware / Firmware Engineer',
    keywords: 'HWE FWE hardware firmware 하드웨어 펌웨어',
  },
  { code: 'PM', ko: '프로덕트 매니저 · 기획', en: 'Product Manager', keywords: 'PM PO TPM 기획 프로덕트' },
  { code: 'UX', ko: 'UX · UI 디자이너', en: 'UX / UI Designer', keywords: 'UX UI PD design 디자인 디자이너' },
  { code: 'QA', ko: 'QA 엔지니어', en: 'QA Engineer', keywords: 'QA QAE test 테스트' },
  { code: '학생', ko: '학생', en: 'Student', keywords: '학생 대학생 학부생 대학원생 student CS' },
  { code: '취준', ko: '취업준비', en: 'Job Seeker', keywords: '취준 취업준비 구직 이직 job seeker' },
];

export type CountryOption = {
  /** ISO 3166-1 alpha-2 (ACCOUNT.COUNTRY_CODE). */
  code: string;
  ko: string;
  en: string;
  /** 단일 시간대 국가면 즉시 제안할 IANA 시간대, 복수 시간대 국가는 null. */
  singleTimeZone: string | null;
  keywords: string;
};

export type CityOption = {
  /** ACCOUNT.CITY 저장값 (표준 영문 도시명). */
  value: string;
  countryCode: string;
  ko: string;
  en: string;
  /** 이 도시 선택 시 자동 제안할 IANA 시간대. */
  timeZone: string;
  keywords: string;
};

const POPULAR_COUNTRIES = ['KR', 'US', 'CA', 'AU', 'GB', 'JP'];
const countries: CountryOption[] = [];
const citiesByCountry = new Map<string, CityOption[]>();
const countryByZone = new Map<string, string>();

// 국가 코드는 번역된 국가명에서 역추적하지 않는다. 도시를 줄여도 기존 시간대는 유지한다.
for (const [code, location] of Object.entries(PROFILE_LOCATIONS)) {
  const cities = location.cities.map(([en, ko, timeZone]) => {
    const alias = CITY_SEARCH_ALIASES[`${code}:${en}`];
    return {
      value: en,
      countryCode: code,
      ko,
      en,
      timeZone,
      keywords: alias ? `${ko} ${en} ${alias}` : `${ko} ${en}`,
    };
  });
  citiesByCountry.set(code, cities);
  const zones = new Set([...cities.map((city) => city.timeZone), ...(location.otherZones ?? [])]);
  for (const zone of [...zones, ...(location.aliases ?? [])]) countryByZone.set(zone, code);

  const firstZone = cities[0]!.timeZone;
  const localName = zoneLabel(firstZone, 'ko').split(' · ')[0]!;
  const ko = code === 'AU' ? '호주' : localName;
  const en = zoneLabel(firstZone, 'en').split(' · ')[0]!;
  countries.push({
    code,
    ko,
    en,
    singleTimeZone: zones.size === 1 ? firstZone : null,
    keywords: [ko, localName, en, code].join(' '),
  });
}

function countryRank(code: string) {
  const rank = POPULAR_COUNTRIES.indexOf(code);
  return rank < 0 ? POPULAR_COUNTRIES.length : rank;
}

countries.sort((a, b) => countryRank(a.code) - countryRank(b.code) || a.ko.localeCompare(b.ko, 'ko'));

export function allCountries(): readonly CountryOption[] {
  return countries;
}

export function citiesForCountry(countryCode: string): readonly CityOption[] {
  return citiesByCountry.get(countryCode.toUpperCase()) ?? [];
}

export function regionError(countryCode: string, city: string, locale: Locale): string | undefined {
  if (!citiesForCountry(countryCode).some((option) => option.value === city)) {
    return locale === 'ko' ? '국가와 도시를 선택해 주세요' : 'Select both country and city.';
  }
}

export function findCountry(countryCode: string | null | undefined): CountryOption | undefined {
  if (!countryCode) return undefined;
  const upper = countryCode.toUpperCase();
  return allCountries().find((c) => c.code === upper);
}

export function findCity(
  countryCode: string | null | undefined,
  cityValue: string | null | undefined,
): CityOption | undefined {
  if (!countryCode || !cityValue) return undefined;
  const needle = cityValue.trim().toLowerCase();
  return citiesForCountry(countryCode).find((c) => c.value.toLowerCase() === needle || c.ko.toLowerCase() === needle);
}

/**
 * 국가·도시 선택에 따라 자동 제안할 IANA 시간대를 돌려준다.
 * - 도시가 있으면 그 도시의 시간대
 * - 국가만 있고 단일 시간대 국가(한국·일본·영국 등)면 그 국가의 시간대
 * - 복수 시간대 국가에서 아직 도시를 고르지 않았으면 null
 */
export function suggestedTimeZoneForLocation(
  countryCode: string | null | undefined,
  cityValue?: string | null,
): string | null {
  if (!countryCode) return null;
  const city = findCity(countryCode, cityValue);
  if (city) return city.timeZone;
  return findCountry(countryCode)?.singleTimeZone ?? null;
}

/**
 * 기존 시간대(IANA)에서 국가 코드를 추론한다 (기존 회원 보충 입력의 국가 초기값용).
 * 도시는 같은 시간대에 여러 도시가 겹치므로 비워 두고 사용자가 직접 고른다.
 */
export function countryCodeForTimeZone(timeZone: string | null | undefined): string {
  return countryByZone.get(timeZone ?? '') ?? '';
}

/** 미리보기 계정에만 표시 시간대의 대표 도시를 채운다. */
export function defaultLocationForTimeZone(timeZone: string | null | undefined): { countryCode: string; city: string } {
  const countryCode = countryCodeForTimeZone(timeZone) || 'KR';
  const cities = citiesForCountry(countryCode);
  const city = cities.find((item) => item.timeZone === timeZone) ?? cities[0]!;
  return { countryCode, city: city.value };
}

export function cityDisplayLabel(city: CityOption, locale: Locale): string {
  if (locale === 'en') return city.en;
  if (city.countryCode === 'KR' || city.ko === city.en) return city.ko;
  return `${city.ko} (${city.en})`;
}

export function formatRegionDisplay(
  countryCode: string | null | undefined,
  cityValue: string | null | undefined,
  locale: Locale,
): string {
  const country = findCountry(countryCode);
  const city = findCity(countryCode, cityValue);
  if (!country) return '—';
  const countryName = locale === 'ko' ? country.ko : country.en;
  if (!city) return countryName;
  const cityName = locale === 'ko' ? city.ko : city.en;
  return `${countryName}/${cityName}`;
}

/**
 * 디스코드 서버 별명(`이름/직군/지역`)에 붙일 8자 이하 지역명.
 * 정본 `ACCOUNT.CITY`(표준 영문명)는 그대로 두고, 별명 조합 시에만 이 표기를 사용한다.
 */
export function nicknameCityFor(
  countryCode: string | null | undefined,
  cityValue: string | null | undefined,
): string {
  const city = findCity(countryCode, cityValue);
  if (!city) return '';
  return NICKNAME_CITY_OVERRIDES[`${city.countryCode}:${city.value}`] ?? city.ko;
}

/**
 * 백엔드 `ACCOUNT.DISCORD_NICKNAME` 생성 규칙 (`이름/직군/지역`, 최대 32자).
 * 이름(최대 12) + `/` + 직군(최대 10) + `/` + 지역(최대 8) = 최대 32자를 보장한다.
 */
export function formatDiscordNickname(profile: {
  realName?: string | null;
  jobTitle?: string | null;
  countryCode?: string | null;
  city?: string | null;
}): string {
  const realName = (profile.realName ?? '').trim();
  const jobTitle = (profile.jobTitle ?? '').trim();
  const region = nicknameCityFor(profile.countryCode, profile.city);
  if (!realName || !jobTitle || !region) return '';
  return `${realName}/${jobTitle}/${region}`;
}

/**
 * 소셜 계정 이름에서 온보딩 초기 제안 이름을 만든다.
 * 슬래시(`/`)·제어문자·이모지를 제거하고, 정제 후 비거나 12자를 넘으면 빈칸으로 둔다.
 */
export function suggestRealName(raw: string | null | undefined): string {
  if (!raw) return '';
  const cleaned = raw
    .replaceAll('/', ' ')
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || [...cleaned].length > REAL_NAME_MAX) return '';
  return cleaned;
}

export function realNameError(raw: string, locale: Locale): string | undefined {
  const value = raw.trim();
  const ko = locale === 'ko';
  if (!value) return ko ? '이름을 입력해 주세요' : 'Enter your name.';
  if (value.includes('/')) return ko ? '슬래시(/)는 사용할 수 없습니다' : 'Slashes (/) are not allowed.';
  if (CONTROL_CHAR.test(raw)) return ko ? '줄바꿈이나 제어 문자는 사용할 수 없습니다' : 'Line breaks and control characters are not allowed.';
  if (EMOJI_CHAR.test(value)) return ko ? '이모지는 사용할 수 없습니다' : 'Emoji are not allowed.';
  if ([...value].length > REAL_NAME_MAX)
    return ko ? `${REAL_NAME_MAX}자 이내로 입력해 주세요` : `Use ${REAL_NAME_MAX} characters or fewer.`;
}

export function jobError(selection: string, custom: string, locale: Locale): string | undefined {
  const ko = locale === 'ko';
  if (selection !== CUSTOM_JOB_VALUE && !isJobPresetCode(selection))
    return ko ? '직군을 선택해 주세요' : 'Select your role.';
  if (selection === CUSTOM_JOB_VALUE) {
    const value = custom.trim();
    if (!value) return ko ? '직군을 입력해 주세요' : 'Enter your role.';
    if (value.includes('/')) return ko ? '슬래시(/)는 사용할 수 없습니다' : 'Slashes (/) are not allowed.';
    if (CONTROL_CHAR.test(custom))
      return ko ? '줄바꿈이나 제어 문자는 사용할 수 없습니다' : 'Line breaks and control characters are not allowed.';
    if (EMOJI_CHAR.test(value)) return ko ? '이모지는 사용할 수 없습니다' : 'Emoji are not allowed.';
    if ([...value].length > JOB_CUSTOM_MAX)
      return ko ? `${JOB_CUSTOM_MAX}자 이내로 입력해 주세요` : `Use ${JOB_CUSTOM_MAX} characters or fewer.`;
  }
}

export function isJobPresetCode(value: string | null | undefined): boolean {
  if (!value) return false;
  return JOB_PRESETS.some((p) => p.code === value);
}

/** 저장된 직군 값 → 드롭다운 선택 상태(프리셋 코드 또는 직접 입력). */
export function splitStoredJob(stored: string | null | undefined): { selection: string; custom: string } {
  const value = (stored ?? '').trim();
  if (!value) return { selection: '', custom: '' };
  if (isJobPresetCode(value)) return { selection: value, custom: '' };
  return { selection: CUSTOM_JOB_VALUE, custom: value };
}

/** 드롭다운 선택 + 직접 입력 → 저장/디스코드 전달용 짧은 코드. */
export function resolveJobCode(selection: string, custom: string): string {
  if (!selection) return '';
  if (selection === CUSTOM_JOB_VALUE) return custom.trim();
  return selection;
}

/** 저장된 직군 코드 → 화면 표시용 풀네임(직접 입력값은 그대로). */
export function jobDisplayLabel(stored: string | null | undefined, locale: Locale): string {
  const value = (stored ?? '').trim();
  if (!value) return '—';
  const preset = JOB_PRESETS.find((p) => p.code === value);
  if (!preset) return value;
  return locale === 'ko' ? preset.ko : preset.en;
}
