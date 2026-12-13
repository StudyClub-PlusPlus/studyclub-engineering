import type { Locale } from '@studyclub/types';
import { worldLocationEntries } from '@studyclub/utils';

export const REAL_NAME_MAX = 12;
export const JOB_CUSTOM_MAX = 12;
export const CUSTOM_JOB_VALUE = '__custom__';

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
  { code: 'DevOps', ko: '클라우드 · 인프라 엔지니어', en: 'Cloud / Infra Engineer', keywords: 'DevOps SRE Cloud Infra 클라우드 인프라' },
  { code: 'HWE', ko: '하드웨어 · 펌웨어 엔지니어', en: 'Hardware / Firmware Engineer', keywords: 'HWE FWE hardware firmware 하드웨어 펌웨어' },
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
  /** 디스코드 별명 조합용 짧은 표기 (긴 도시는 LA · SF · NY · MV 등). */
  shortCode: string;
  /** 이 도시 선택 시 자동 제안할 IANA 시간대. */
  timeZone: string;
  keywords: string;
};

const POPULAR_COUNTRIES = ['KR', 'US', 'CA', 'AU', 'GB', 'JP'] as const;

const COUNTRY_CODE_FALLBACK: Record<string, string> = {
  Palestine: 'PS',
  'Hong Kong': 'HK',
  Macao: 'MO',
  Myanmar: 'MM',
  Bosnia: 'BA',
  'Cocos Islands': 'CC',
  Pitcairn: 'PN',
};

const COUNTRY_KO_OVERRIDE: Record<string, string> = {
  AU: '호주',
};

type SeedCity = {
  value: string;
  ko: string;
  en: string;
  shortCode: string;
  timeZone: string;
  keywords?: string;
};

/**
 * 표준 글로벌 도시 목록을 보강하는 주요 국가 인기/표준 도시.
 * 배열 앞쪽이 실제 커뮤니티 멤버 분포 상위 도시(상단 우선 노출).
 */
const ENRICHED_CITIES: Record<string, readonly SeedCity[]> = {
  KR: [
    { value: 'Seoul', ko: '서울', en: 'Seoul', shortCode: '서울', timeZone: 'Asia/Seoul' },
    { value: 'Seongnam', ko: '성남', en: 'Seongnam', shortCode: '성남', timeZone: 'Asia/Seoul', keywords: '분당 판교' },
    { value: 'Suwon', ko: '수원', en: 'Suwon', shortCode: '수원', timeZone: 'Asia/Seoul' },
    { value: 'Incheon', ko: '인천', en: 'Incheon', shortCode: '인천', timeZone: 'Asia/Seoul' },
    { value: 'Busan', ko: '부산', en: 'Busan', shortCode: '부산', timeZone: 'Asia/Seoul' },
    { value: 'Daejeon', ko: '대전', en: 'Daejeon', shortCode: '대전', timeZone: 'Asia/Seoul' },
    { value: 'Daegu', ko: '대구', en: 'Daegu', shortCode: '대구', timeZone: 'Asia/Seoul' },
    { value: 'Yongin', ko: '용인', en: 'Yongin', shortCode: '용인', timeZone: 'Asia/Seoul' },
    { value: 'Goyang', ko: '고양', en: 'Goyang', shortCode: '고양', timeZone: 'Asia/Seoul', keywords: '일산' },
    { value: 'Ansan', ko: '안산', en: 'Ansan', shortCode: '안산', timeZone: 'Asia/Seoul' },
    { value: 'Anyang', ko: '안양', en: 'Anyang', shortCode: '안양', timeZone: 'Asia/Seoul' },
    { value: 'Gwacheon', ko: '과천', en: 'Gwacheon', shortCode: '과천', timeZone: 'Asia/Seoul' },
    { value: 'Hwaseong', ko: '화성', en: 'Hwaseong', shortCode: '화성', timeZone: 'Asia/Seoul', keywords: '동탄' },
    { value: 'Pyeongtaek', ko: '평택', en: 'Pyeongtaek', shortCode: '평택', timeZone: 'Asia/Seoul' },
    { value: 'Bucheon', ko: '부천', en: 'Bucheon', shortCode: '부천', timeZone: 'Asia/Seoul' },
    { value: 'Gwangju', ko: '광주', en: 'Gwangju', shortCode: '광주', timeZone: 'Asia/Seoul' },
    { value: 'Ulsan', ko: '울산', en: 'Ulsan', shortCode: '울산', timeZone: 'Asia/Seoul' },
    { value: 'Sejong', ko: '세종', en: 'Sejong', shortCode: '세종', timeZone: 'Asia/Seoul' },
    { value: 'Changwon', ko: '창원', en: 'Changwon', shortCode: '창원', timeZone: 'Asia/Seoul' },
    { value: 'Cheonan', ko: '천안', en: 'Cheonan', shortCode: '천안', timeZone: 'Asia/Seoul' },
    { value: 'Cheongju', ko: '청주', en: 'Cheongju', shortCode: '청주', timeZone: 'Asia/Seoul' },
    { value: 'Jeonju', ko: '전주', en: 'Jeonju', shortCode: '전주', timeZone: 'Asia/Seoul' },
    { value: 'Pohang', ko: '포항', en: 'Pohang', shortCode: '포항', timeZone: 'Asia/Seoul' },
    { value: 'Chuncheon', ko: '춘천', en: 'Chuncheon', shortCode: '춘천', timeZone: 'Asia/Seoul' },
    { value: 'Wonju', ko: '원주', en: 'Wonju', shortCode: '원주', timeZone: 'Asia/Seoul' },
    { value: 'Jeju', ko: '제주', en: 'Jeju', shortCode: '제주', timeZone: 'Asia/Seoul' },
  ],
  US: [
    { value: 'San Jose', ko: '산호세', en: 'San Jose', shortCode: '산호세', timeZone: 'America/Los_Angeles', keywords: 'SJ Bay Area 베이' },
    { value: 'San Francisco', ko: '샌프란시스코', en: 'San Francisco', shortCode: 'SF', timeZone: 'America/Los_Angeles', keywords: 'SF SFBay Bay Area 베이' },
    { value: 'Los Angeles', ko: '로스앤젤레스', en: 'Los Angeles', shortCode: 'LA', timeZone: 'America/Los_Angeles', keywords: 'LA 엘에이 로스엔젤레스' },
    { value: 'Seattle', ko: '시애틀', en: 'Seattle', shortCode: '시애틀', timeZone: 'America/Los_Angeles', keywords: 'SEA WA' },
    { value: 'Irvine', ko: '어바인', en: 'Irvine', shortCode: '어바인', timeZone: 'America/Los_Angeles', keywords: 'OC Orange County 오렌지카운티' },
    { value: 'New York', ko: '뉴욕', en: 'New York', shortCode: 'NY', timeZone: 'America/New_York', keywords: 'NY NYC' },
    { value: 'Santa Clara', ko: '산타클라라', en: 'Santa Clara', shortCode: 'SantaClara', timeZone: 'America/Los_Angeles', keywords: '산클' },
    { value: 'Sunnyvale', ko: '서니베일', en: 'Sunnyvale', shortCode: 'Sunnyvale', timeZone: 'America/Los_Angeles' },
    { value: 'Mountain View', ko: '마운틴뷰', en: 'Mountain View', shortCode: 'MV', timeZone: 'America/Los_Angeles', keywords: 'MV 마뷰' },
    { value: 'Atlanta', ko: '애틀랜타', en: 'Atlanta', shortCode: 'ATL', timeZone: 'America/New_York', keywords: 'ATL GA 아틀란타' },
    { value: 'Austin', ko: '오스틴', en: 'Austin', shortCode: 'Austin', timeZone: 'America/Chicago', keywords: 'ATX TX' },
    { value: 'San Diego', ko: '샌디에이고', en: 'San Diego', shortCode: 'SD', timeZone: 'America/Los_Angeles', keywords: 'SD' },
    { value: 'Chicago', ko: '시카고', en: 'Chicago', shortCode: 'Chicago', timeZone: 'America/Chicago', keywords: 'IL' },
    { value: 'Boston', ko: '보스턴', en: 'Boston', shortCode: 'Boston', timeZone: 'America/New_York', keywords: 'MA' },
    { value: 'Palo Alto', ko: '팔로알토', en: 'Palo Alto', shortCode: 'PaloAlto', timeZone: 'America/Los_Angeles' },
    { value: 'Cupertino', ko: '쿠퍼티노', en: 'Cupertino', shortCode: 'Cupertino', timeZone: 'America/Los_Angeles' },
    { value: 'Bellevue', ko: '벨뷰', en: 'Bellevue', shortCode: 'Bellevue', timeZone: 'America/Los_Angeles', keywords: 'WA' },
    { value: 'Dallas', ko: '댈러스', en: 'Dallas', shortCode: 'Dallas', timeZone: 'America/Chicago', keywords: 'TX 달라스' },
    { value: 'Houston', ko: '휴스턴', en: 'Houston', shortCode: 'Houston', timeZone: 'America/Chicago', keywords: 'TX' },
    { value: 'Washington, D.C.', ko: '워싱턴 D.C.', en: 'Washington, D.C.', shortCode: 'DC', timeZone: 'America/New_York', keywords: 'DC DMV' },
    { value: 'Champaign', ko: '샴페인', en: 'Champaign', shortCode: 'Champaign', timeZone: 'America/Chicago', keywords: 'UIUC IL' },
    { value: 'Portland', ko: '포틀랜드', en: 'Portland', shortCode: 'Portland', timeZone: 'America/Los_Angeles', keywords: 'OR' },
    { value: 'Philadelphia', ko: '필라델피아', en: 'Philadelphia', shortCode: 'Philly', timeZone: 'America/New_York', keywords: 'PA' },
    { value: 'Pittsburgh', ko: '피츠버그', en: 'Pittsburgh', shortCode: 'Pittsburgh', timeZone: 'America/New_York', keywords: 'PA' },
    { value: 'Raleigh', ko: '롤리', en: 'Raleigh', shortCode: 'Raleigh', timeZone: 'America/New_York', keywords: 'NC' },
    { value: 'Miami', ko: '마이애미', en: 'Miami', shortCode: 'Miami', timeZone: 'America/New_York', keywords: 'FL' },
    { value: 'Denver', ko: '덴버', en: 'Denver', shortCode: 'Denver', timeZone: 'America/Denver', keywords: 'CO' },
    { value: 'Phoenix', ko: '피닉스', en: 'Phoenix', shortCode: 'Phoenix', timeZone: 'America/Phoenix', keywords: 'AZ' },
    { value: 'Honolulu', ko: '호놀룰루', en: 'Honolulu', shortCode: 'Honolulu', timeZone: 'Pacific/Honolulu', keywords: 'HI 하와이' },
  ],
  CA: [
    { value: 'Vancouver', ko: '밴쿠버', en: 'Vancouver', shortCode: '밴쿠버', timeZone: 'America/Vancouver', keywords: '벤쿠버 Van BC' },
    { value: 'Toronto', ko: '토론토', en: 'Toronto', shortCode: '토론토', timeZone: 'America/Toronto', keywords: 'ON' },
    { value: 'Calgary', ko: '캘거리', en: 'Calgary', shortCode: 'Calgary', timeZone: 'America/Edmonton', keywords: 'AB' },
    { value: 'Montreal', ko: '몬트리올', en: 'Montreal', shortCode: 'Montreal', timeZone: 'America/Toronto', keywords: 'QC' },
    { value: 'Waterloo', ko: '워털루', en: 'Waterloo', shortCode: 'Waterloo', timeZone: 'America/Toronto', keywords: 'ON' },
    { value: 'Ottawa', ko: '오타와', en: 'Ottawa', shortCode: 'Ottawa', timeZone: 'America/Toronto', keywords: 'ON' },
    { value: 'Edmonton', ko: '에드먼턴', en: 'Edmonton', shortCode: 'Edmonton', timeZone: 'America/Edmonton', keywords: 'AB' },
    { value: 'Halifax', ko: '핼리팩스', en: 'Halifax', shortCode: 'Halifax', timeZone: 'America/Halifax', keywords: 'NS' },
    { value: 'Winnipeg', ko: '위니펙', en: 'Winnipeg', shortCode: 'Winnipeg', timeZone: 'America/Winnipeg', keywords: 'MB' },
  ],
  AU: [
    { value: 'Sydney', ko: '시드니', en: 'Sydney', shortCode: '시드니', timeZone: 'Australia/Sydney', keywords: 'NSW' },
    { value: 'Melbourne', ko: '멜버른', en: 'Melbourne', shortCode: '멜버른', timeZone: 'Australia/Melbourne', keywords: 'VIC' },
    { value: 'Brisbane', ko: '브리즈번', en: 'Brisbane', shortCode: '브리즈번', timeZone: 'Australia/Brisbane', keywords: 'QLD' },
    { value: 'Perth', ko: '퍼스', en: 'Perth', shortCode: '퍼스', timeZone: 'Australia/Perth', keywords: 'WA' },
    { value: 'Adelaide', ko: '애들레이드', en: 'Adelaide', shortCode: 'Adelaide', timeZone: 'Australia/Adelaide', keywords: 'SA' },
    { value: 'Canberra', ko: '캔버라', en: 'Canberra', shortCode: 'Canberra', timeZone: 'Australia/Sydney', keywords: 'ACT' },
  ],
  GB: [
    { value: 'London', ko: '런던', en: 'London', shortCode: '런던', timeZone: 'Europe/London' },
    { value: 'Manchester', ko: '맨체스터', en: 'Manchester', shortCode: 'Manchester', timeZone: 'Europe/London' },
    { value: 'Edinburgh', ko: '에든버러', en: 'Edinburgh', shortCode: 'Edinburgh', timeZone: 'Europe/London' },
    { value: 'Cambridge', ko: '케임브리지', en: 'Cambridge', shortCode: 'Cambridge', timeZone: 'Europe/London' },
    { value: 'Oxford', ko: '옥스퍼드', en: 'Oxford', shortCode: 'Oxford', timeZone: 'Europe/London' },
    { value: 'Birmingham', ko: '버밍엄', en: 'Birmingham', shortCode: 'Birmingham', timeZone: 'Europe/London' },
  ],
  JP: [
    { value: 'Tokyo', ko: '도쿄', en: 'Tokyo', shortCode: '도쿄', timeZone: 'Asia/Tokyo' },
    { value: 'Osaka', ko: '오사카', en: 'Osaka', shortCode: '오사카', timeZone: 'Asia/Tokyo' },
    { value: 'Yokohama', ko: '요코하마', en: 'Yokohama', shortCode: '요코하마', timeZone: 'Asia/Tokyo' },
    { value: 'Fukuoka', ko: '후쿠오카', en: 'Fukuoka', shortCode: '후쿠오카', timeZone: 'Asia/Tokyo' },
    { value: 'Kyoto', ko: '교토', en: 'Kyoto', shortCode: '교토', timeZone: 'Asia/Tokyo' },
    { value: 'Nagoya', ko: '나고야', en: 'Nagoya', shortCode: '나고야', timeZone: 'Asia/Tokyo' },
    { value: 'Sapporo', ko: '삿포로', en: 'Sapporo', shortCode: '삿포로', timeZone: 'Asia/Tokyo' },
  ],
};

function buildIsoLookup(): Map<string, string> {
  const byEn = new Map<string, string>(Object.entries(COUNTRY_CODE_FALLBACK));
  try {
    const names = new Intl.DisplayNames(['en'], { type: 'region' });
    for (let a = 65; a <= 90; a++) {
      for (let b = 65; b <= 90; b++) {
        const code = String.fromCharCode(a, b);
        try {
          const label = names.of(code);
          if (label && label !== code && !byEn.has(label)) byEn.set(label, code);
        } catch {
          /* ignore unassigned codes */
        }
      }
    }
  } catch {
    /* fallback handled below */
  }
  return byEn;
}

function defaultShortCode(en: string, ko: string): string {
  const cleanEn = en.replaceAll('/', '').trim();
  const cleanKo = ko.replaceAll('/', '').trim();
  if (cleanEn.length <= 12) return cleanEn;
  if (cleanKo.length <= 12) return cleanKo;
  return cleanEn.slice(0, 12).trim();
}

type WorldCatalog = {
  countries: CountryOption[];
  citiesByCountry: Map<string, CityOption[]>;
};

let cachedCatalog: WorldCatalog | null = null;

function buildCatalog(): WorldCatalog {
  if (cachedCatalog) return cachedCatalog;

  const isoByEn = buildIsoLookup();
  const countryMeta = new Map<string, { code: string; ko: string; en: string; rawKo: string }>();
  const citiesByCountry = new Map<string, CityOption[]>();

  // 1) 주요 국가 보강 도시를 먼저 등록(커뮤니티 인기 순서 유지)
  for (const [code, seeds] of Object.entries(ENRICHED_CITIES)) {
    citiesByCountry.set(
      code,
      seeds.map((s) => ({
        value: s.value,
        countryCode: code,
        ko: s.ko,
        en: s.en,
        shortCode: s.shortCode,
        timeZone: s.timeZone,
        keywords: `${s.ko} ${s.en} ${s.shortCode} ${s.keywords ?? ''}`.trim(),
      })),
    );
  }

  // 2) CLDR 48 번들 스냅샷에서 전 세계 247개 국가·도시·IANA 시간대 수집
  for (const entry of worldLocationEntries()) {
    if (!entry.en.includes(' · ') || !entry.ko.includes(' · ')) continue;
    const [countryEnRaw, ...cityEnParts] = entry.en.split(' · ');
    const [countryKoRaw, ...cityKoParts] = entry.ko.split(' · ');
    const countryEn = countryEnRaw.trim();
    const countryKo = countryKoRaw.trim();
    const code = isoByEn.get(countryEn);
    if (!code) continue;

    if (!countryMeta.has(code)) {
      countryMeta.set(code, {
        code,
        ko: COUNTRY_KO_OVERRIDE[code] ?? countryKo,
        en: countryEn,
        rawKo: countryKo,
      });
    }

    const cityEn = cityEnParts.join(' · ').trim();
    const cityKo = cityKoParts.join(' · ').trim();
    if (!cityEn) continue;

    const list = citiesByCountry.get(code) ?? [];
    const normalizedEn = cityEn.toLowerCase();
    if (!list.some((c) => c.value.toLowerCase() === normalizedEn || c.en.toLowerCase() === normalizedEn)) {
      list.push({
        value: cityEn,
        countryCode: code,
        ko: cityKo || cityEn,
        en: cityEn,
        shortCode: defaultShortCode(cityEn, cityKo),
        timeZone: entry.zone,
        keywords: `${cityKo} ${cityEn} ${entry.zone.replaceAll('_', ' ')}`.trim(),
      });
    }
    citiesByCountry.set(code, list);
  }

  const koCollator = new Intl.Collator('ko-KR');
  const countries: CountryOption[] = [...countryMeta.values()]
    .map((m) => {
      const cities = citiesByCountry.get(m.code) ?? [];
      const zones = new Set(cities.map((c) => c.timeZone));
      const singleTimeZone = zones.size === 1 ? [...zones][0]! : null;
      return {
        code: m.code,
        ko: m.ko,
        en: m.en,
        singleTimeZone,
        keywords: `${m.ko} ${m.rawKo} ${m.en} ${m.code}`.trim(),
      };
    })
    .sort((a, b) => {
      const ra = POPULAR_COUNTRIES.indexOf(a.code as (typeof POPULAR_COUNTRIES)[number]);
      const rb = POPULAR_COUNTRIES.indexOf(b.code as (typeof POPULAR_COUNTRIES)[number]);
      const rankA = ra < 0 ? POPULAR_COUNTRIES.length : ra;
      const rankB = rb < 0 ? POPULAR_COUNTRIES.length : rb;
      return rankA - rankB || koCollator.compare(a.ko, b.ko);
    });

  // 각 국가 안에서는 보강(인기) 도시가 앞쪽 순서를 유지하고, 추가 CLDR 도시는 뒤에 이름순 정렬
  for (const [code, list] of citiesByCountry.entries()) {
    const pinnedCount = ENRICHED_CITIES[code]?.length ?? 0;
    const pinned = list.slice(0, pinnedCount);
    const rest = list.slice(pinnedCount).sort((a, b) => koCollator.compare(a.ko, b.ko));
    citiesByCountry.set(code, [...pinned, ...rest]);
  }

  cachedCatalog = { countries, citiesByCountry };
  return cachedCatalog;
}

export function allCountries(): readonly CountryOption[] {
  return buildCatalog().countries;
}

export function citiesForCountry(countryCode: string): readonly CityOption[] {
  if (!countryCode) return [];
  return buildCatalog().citiesByCountry.get(countryCode.toUpperCase()) ?? [];
}

export function findCountry(countryCode: string | null | undefined): CountryOption | undefined {
  if (!countryCode) return undefined;
  const upper = countryCode.toUpperCase();
  return allCountries().find((c) => c.code === upper);
}

export function findCity(countryCode: string | null | undefined, cityValue: string | null | undefined): CityOption | undefined {
  if (!countryCode || !cityValue) return undefined;
  const needle = cityValue.trim().toLowerCase();
  return citiesForCountry(countryCode).find(
    (c) => c.value.toLowerCase() === needle || c.ko.toLowerCase() === needle || c.shortCode.toLowerCase() === needle,
  );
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
  if (!timeZone) return '';
  const catalog = buildCatalog();
  for (const country of catalog.countries) {
    const cities = catalog.citiesByCountry.get(country.code) ?? [];
    if (cities.some((c) => c.timeZone === timeZone)) return country.code;
  }
  return '';
}

/**
 * 미리보기 데모용: 표시 시간대와 어긋나지 않는 대표 국가·도시 쌍을 찾는다.
 */
export function defaultLocationForTimeZone(timeZone: string | null | undefined): { countryCode: string; city: string } {
  if (timeZone) {
    const catalog = buildCatalog();
    for (const country of catalog.countries) {
      const cities = catalog.citiesByCountry.get(country.code) ?? [];
      const exact = cities.find((c) => c.timeZone === timeZone);
      if (exact) return { countryCode: country.code, city: exact.value };
    }
  }
  return { countryCode: 'KR', city: 'Seoul' };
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

export function realNameError(raw: string, locale: Locale): string | undefined {
  const value = raw.trim();
  const ko = locale === 'ko';
  if (!value) return ko ? '이름을 입력해 주세요' : 'Enter your name.';
  if (value.includes('/')) return ko ? '슬래시(/)는 사용할 수 없습니다' : 'Slashes (/) are not allowed.';
  if (value.length > REAL_NAME_MAX)
    return ko ? `${REAL_NAME_MAX}자 이내로 입력해 주세요` : `Use ${REAL_NAME_MAX} characters or fewer.`;
}

export function jobError(selection: string, custom: string, locale: Locale): string | undefined {
  const ko = locale === 'ko';
  if (!selection) return ko ? '직군을 선택해 주세요' : 'Select your role.';
  if (selection === CUSTOM_JOB_VALUE) {
    const value = custom.trim();
    if (!value) return ko ? '직군을 입력해 주세요' : 'Enter your role.';
    if (value.includes('/')) return ko ? '슬래시(/)는 사용할 수 없습니다' : 'Slashes (/) are not allowed.';
    if (value.length > JOB_CUSTOM_MAX)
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
