import assert from 'node:assert/strict';
import test from 'node:test';

import {
  allCountries,
  citiesForCountry,
  countryCodeForTimeZone,
  CUSTOM_JOB_VALUE,
  defaultLocationForTimeZone,
  findCity,
  formatRegionDisplay,
  JOB_PRESETS,
  jobDisplayLabel,
  jobError,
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

test('이름과 직군의 필수값, 길이, 슬래시 금지를 확인한다', () => {
  assert.ok(realNameError('', 'ko'));
  assert.ok(realNameError('홍/길동', 'ko'));
  assert.ok(realNameError('일이삼사오육칠팔구십일이삼', 'ko'));
  assert.equal(realNameError('서준호', 'ko'), undefined);
  assert.equal(realNameError('Junho Seo', 'en'), undefined);

  assert.ok(jobError('', '', 'ko'));
  assert.ok(jobError('invalid', '', 'ko'));
  assert.equal(jobError('SWE', '', 'ko'), undefined);
  assert.ok(jobError(CUSTOM_JOB_VALUE, '', 'ko'));
  assert.ok(jobError(CUSTOM_JOB_VALUE, 'BE/AI', 'ko'));
  assert.ok(jobError(CUSTOM_JOB_VALUE, '1234567890123', 'ko'));
  assert.equal(jobError(CUSTOM_JOB_VALUE, 'Founder', 'ko'), undefined);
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
