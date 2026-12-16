import assert from 'node:assert/strict';
import test from 'node:test';

import { initialDraft, nicknameError } from './onboarding';
import {
  allCountries,
  citiesForCountry,
  countryCodeForTimeZone,
  CUSTOM_JOB_VALUE,
  defaultLocationForTimeZone,
  DISCORD_NICKNAME_MAX,
  findCity,
  formatDiscordNickname,
  formatRegionDisplay,
  JOB_PRESETS,
  jobDisplayLabel,
  jobError,
  NICKNAME_CITY_MAX,
  nicknameCityFor,
  realNameError,
  regionError,
  resolveJobCode,
  splitStoredJob,
  suggestedTimeZoneForLocation,
} from './profile-fields';

test('주요 국가와 커뮤니티에서 자주 선택하는 도시를 먼저 보여준다', () => {
  const countries = allCountries();
  assert.deepEqual(
    countries.slice(0, 6).map((c) => c.code),
    ['KR', 'US', 'CA', 'AU', 'GB', 'JP'],
  );
  assert.equal(countries[3]?.ko, '호주');
  assert.equal(citiesForCountry('KR')[0]?.value, 'Seoul');
  assert.equal(citiesForCountry('US')[0]?.value, 'San Jose');
  assert.equal(findCity('US', '샌프란시스코')?.value, 'San Francisco');
  assert.equal(regionError('US', 'San Francisco', 'en'), undefined);
  assert.ok(regionError('CA', 'San Francisco', 'ko'));
  assert.ok(regionError('US', 'SF', 'ko'));
  assert.ok(regionError('CA', 'Mississauga', 'ko'));
});

test('단일 시간대는 국가 선택 시, 여러 시간대는 도시 선택 시 제안한다', () => {
  assert.equal(suggestedTimeZoneForLocation('KR'), 'Asia/Seoul');
  assert.equal(suggestedTimeZoneForLocation('JP'), 'Asia/Tokyo');
  assert.equal(suggestedTimeZoneForLocation('US'), null);
  assert.equal(suggestedTimeZoneForLocation('US', 'Los Angeles'), 'America/Los_Angeles');
  assert.equal(suggestedTimeZoneForLocation('US', 'New York'), 'America/New_York');
  assert.equal(suggestedTimeZoneForLocation('CA', 'Vancouver'), 'America/Vancouver');
  assert.equal(suggestedTimeZoneForLocation('CA', 'Toronto'), 'America/Toronto');

  assert.equal(countryCodeForTimeZone('Asia/Seoul'), 'KR');
  assert.equal(countryCodeForTimeZone('America/Toronto'), 'CA');
  assert.equal(countryCodeForTimeZone('America/Los_Angeles'), 'US');
  assert.deepEqual(defaultLocationForTimeZone('America/Toronto'), { countryCode: 'CA', city: 'Toronto' });
  assert.deepEqual(defaultLocationForTimeZone('Asia/Seoul'), { countryCode: 'KR', city: 'Seoul' });
});

test('이름과 직군의 필수값, 길이, 금지 문자(슬래시·제어문자·이모지)를 확인한다', () => {
  assert.ok(realNameError('', 'ko'));
  assert.ok(realNameError('홍/길동', 'ko'));
  assert.ok(realNameError('홍\n길동', 'ko'));
  assert.ok(realNameError('서준호😀', 'ko'));
  assert.ok(realNameError('일이삼사오육칠팔구십일이삼', 'ko'));
  assert.equal(realNameError('서준호', 'ko'), undefined);
  assert.equal(realNameError('Junho Seo', 'en'), undefined);

  assert.ok(jobError('', '', 'ko'));
  assert.ok(jobError('invalid', '', 'ko'));
  assert.equal(jobError('SWE', '', 'ko'), undefined);
  assert.ok(jobError(CUSTOM_JOB_VALUE, '', 'ko'));
  assert.ok(jobError(CUSTOM_JOB_VALUE, 'BE/AI', 'ko'));
  assert.ok(jobError(CUSTOM_JOB_VALUE, 'BE\nAI', 'ko'));
  assert.ok(jobError(CUSTOM_JOB_VALUE, 'Founder🚀', 'ko'));
  assert.ok(jobError(CUSTOM_JOB_VALUE, '1234567890123', 'ko'));
  assert.equal(jobError(CUSTOM_JOB_VALUE, 'Founder', 'ko'), undefined);
});

test('신규 가입은 이름을 직접 입력하고 소셜 계정 이름은 닉네임에만 제안한다', () => {
  const draft = initialDraft('default', '  홍길동  ');
  assert.equal(draft.realName, '');
  assert.equal(draft.nickname, '홍길동');
  assert.equal(initialDraft('default', null).nickname, '');
  assert.equal(initialDraft('default', '   ').nickname, '');
  assert.ok(nicknameError(initialDraft('default', 'Journey Park').nickname, 'ko'));
  assert.equal(initialDraft('empty').nickname, '');
  assert.equal(initialDraft('duplicate').nickname, 'studyclub');
  assert.equal(initialDraft('expired').realName, '서준호');
});

test('도시 검색 키워드에 주요 약어와 같은 행정구역 별칭을 포함한다', () => {
  const us = citiesForCountry('US');
  const kr = citiesForCountry('KR');
  assert.match(us.find((c) => c.value === 'Los Angeles')?.keywords ?? '', /\bLA\b/);
  assert.match(us.find((c) => c.value === 'San Francisco')?.keywords ?? '', /\bSF\b/);
  assert.match(us.find((c) => c.value === 'New York')?.keywords ?? '', /\bNYC\b/);
  assert.match(us.find((c) => c.value === 'Washington, D.C.')?.keywords ?? '', /\bDC\b/);
  assert.match(us.find((c) => c.value === 'San Jose')?.keywords ?? '', /\bSJ\b/);
  assert.match(kr.find((c) => c.value === 'Seongnam')?.keywords ?? '', /판교/);
  assert.match(kr.find((c) => c.value === 'Seongnam')?.keywords ?? '', /분당/);
  assert.match(kr.find((c) => c.value === 'Goyang')?.keywords ?? '', /일산/);
  assert.match(kr.find((c) => c.value === 'Incheon')?.keywords ?? '', /송도/);
  assert.match(kr.find((c) => c.value === 'Hwaseong')?.keywords ?? '', /동탄/);
  assert.match(kr.find((c) => c.value === 'Suwon')?.keywords ?? '', /광교/);
});

test('직군 기본 항목은 코드로 저장하고 직접 입력은 원문을 유지한다', () => {
  assert.equal(JOB_PRESETS.length, 14);
  assert.equal(resolveJobCode('SWE', ''), 'SWE');
  assert.equal(resolveJobCode(CUSTOM_JOB_VALUE, ' Founder '), 'Founder');
  assert.equal(jobDisplayLabel('SWE', 'ko'), '소프트웨어 엔지니어');
  assert.equal(jobDisplayLabel('학생', 'ko'), '학생');
  assert.equal(jobDisplayLabel('취준', 'ko'), '취업준비');
  assert.equal(jobDisplayLabel('Founder', 'ko'), 'Founder');
  assert.deepEqual(splitStoredJob('PM'), { selection: 'PM', custom: '' });
  assert.deepEqual(splitStoredJob('Researcher'), { selection: CUSTOM_JOB_VALUE, custom: 'Researcher' });
  assert.equal(formatRegionDisplay('KR', 'Seoul', 'ko'), '한국/서울');
  assert.equal(formatRegionDisplay('US', 'Seattle', 'ko'), '미국/시애틀');
});

test('직접 입력 직군은 앞뒤 공백을 뺀 10자까지 허용하고 이름은 12자를 유지한다', () => {
  assert.equal(realNameError('Alexander Li', 'en'), undefined);
  assert.equal(jobError(CUSTOM_JOB_VALUE, ' 1234567890 ', 'ko'), undefined);
  assert.match(jobError(CUSTOM_JOB_VALUE, '12345678901', 'ko') ?? '', /10자/);
  assert.match(jobError(CUSTOM_JOB_VALUE, 'Data Analyst', 'en') ?? '', /10 characters/);
});

test('247개 국가·지역마다 도시를 제공하고 폐지된 국가 코드를 쓰지 않는다', () => {
  const countries = allCountries();
  assert.equal(new Set(countries.map((c) => c.code)).size, 247);
  for (const { code } of countries) {
    const cities = citiesForCountry(code);
    assert.ok(cities.length, code);
    assert.equal(new Set(cities.map((c) => c.value)).size, cities.length);
    for (const city of cities) {
      assert.equal(findCity(code, city.value)?.value, city.value);
      assert.ok(!city.value.includes('/'));
      assert.doesNotThrow(() => new Intl.DateTimeFormat('en', { timeZone: city.timeZone }));
    }
  }
  for (const code of ['DE', 'VN', 'RS', 'YE', 'VU', 'ZW', 'CW']) assert.ok(citiesForCountry(code).length, code);
  for (const code of ['DD', 'VD', 'CS', 'YD', 'NH', 'RH', 'AN']) assert.equal(citiesForCountry(code).length, 0);
});

test('대표 도시와 기존 회원의 국가를 시간대 별칭 및 도시 표시 순서와 무관하게 찾는다', () => {
  for (const [country, city, zone] of [
    ['KR', 'Hanam', 'Asia/Seoul'],
    ['US', 'Irvine', 'America/Los_Angeles'],
    ['US', 'St. Louis', 'America/Chicago'],
    ['CA', 'Victoria', 'America/Vancouver'],
    ['SC', 'Victoria', 'Indian/Mahe'],
    ['DE', 'Berlin', 'Europe/Berlin'],
    ['CN', 'Shanghai', 'Asia/Shanghai'],
    ['CN', 'Beijing', 'Asia/Shanghai'],
    ['IE', 'Dublin', 'Europe/Dublin'],
    ['GR', 'Athens', 'Europe/Athens'],
    ['NZ', 'Wellington', 'Pacific/Auckland'],
    ['FR', 'Lyon', 'Europe/Paris'],
    ['IN', 'New Delhi', 'Asia/Kolkata'],
    ['VN', 'Hanoi', 'Asia/Ho_Chi_Minh'],
  ] as const) {
    assert.equal(findCity(country, city)?.timeZone, zone, city);
    assert.equal(countryCodeForTimeZone(zone), country, zone);
  }
  assert.equal(countryCodeForTimeZone('America/Indiana/Knox'), 'US');
  assert.equal(countryCodeForTimeZone('Canada/Eastern'), 'CA');
  assert.equal(countryCodeForTimeZone('Asia/Calcutta'), 'IN');
  assert.equal(countryCodeForTimeZone('UTC'), '');
  assert.equal(findCity('CA', 'Mississauga'), undefined);
  assert.equal(findCity('CA', 'Burnaby'), undefined);
  assert.equal(findCity('US', 'New Salem, North Dakota'), undefined);
  assert.equal(findCity('US', 'Sunnyvale'), undefined);
  assert.equal(countryCodeForTimeZone('Iceland'), 'IS');
  assert.equal(countryCodeForTimeZone('Africa/Asmera'), 'ER');
  assert.ok(citiesForCountry('CA').every((c) => !/미시사가|Mississauga|버나비|Burnaby/i.test(c.keywords)));
  assert.equal(findCity('CA', 'Seattle'), undefined);
});

test('모든 도시의 별명용 지역명은 8자 이하이며 최대 길이 이름·직군과 합쳐도 32자를 넘지 않는다', () => {
  assert.equal(nicknameCityFor('KR', 'Seoul'), '서울');
  assert.equal(nicknameCityFor('CA', 'Vancouver'), '밴쿠버');
  assert.equal(nicknameCityFor('US', 'San Francisco'), 'SF');
  assert.equal(nicknameCityFor('US', 'Los Angeles'), 'LA');
  assert.equal(nicknameCityFor('US', 'Washington, D.C.'), 'DC');
  assert.equal(nicknameCityFor('LK', 'Sri Jayawardenepura Kotte'), '코테');
  assert.equal(nicknameCityFor('AR', 'Buenos Aires'), '부에노스아이레스');

  assert.equal(
    formatDiscordNickname({ realName: '서준호', jobTitle: 'SWE', countryCode: 'KR', city: 'Seoul' }),
    '서준호/SWE/서울',
  );
  assert.equal(
    formatDiscordNickname({ realName: '서준호', jobTitle: 'SWE', countryCode: 'US', city: 'San Francisco' }),
    '서준호/SWE/SF',
  );

  const maxName = 'Alexander Li'; // 12자
  const maxJob = '1234567890'; // 10자
  for (const { code } of allCountries()) {
    for (const city of citiesForCountry(code)) {
      const tag = nicknameCityFor(code, city.value);
      assert.ok(tag.length > 0, `${code}:${city.value}`);
      assert.ok(!tag.includes('/'), `${code}:${city.value}`);
      assert.ok([...tag].length <= NICKNAME_CITY_MAX, `${code}:${city.value} -> ${tag} (${[...tag].length})`);
      const combined = formatDiscordNickname({ realName: maxName, jobTitle: maxJob, countryCode: code, city: city.value });
      assert.ok([...combined].length <= DISCORD_NICKNAME_MAX, `${combined} (${[...combined].length})`);
    }
  }
});
