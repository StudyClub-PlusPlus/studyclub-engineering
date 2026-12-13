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
  resolveJobCode,
  splitStoredJob,
  suggestedTimeZoneForLocation,
} from './profile-fields';

test('global country catalog covers 200+ countries with StudyClub top countries first', () => {
  const countries = allCountries();
  assert.ok(countries.length >= 200);
  assert.deepEqual(
    countries.slice(0, 6).map((c) => c.code),
    ['KR', 'US', 'CA', 'AU', 'GB', 'JP'],
  );
  assert.equal(countries[3]?.ko, '호주');
});

test('city catalog prioritizes popular Discord cities and maps short codes & timezones', () => {
  const kr = citiesForCountry('KR');
  assert.equal(kr[0]?.value, 'Seoul');
  assert.equal(kr[0]?.shortCode, '서울');

  const us = citiesForCountry('US');
  assert.equal(us[0]?.value, 'San Jose');
  assert.equal(findCity('US', 'Los Angeles')?.shortCode, 'LA');
  assert.equal(findCity('US', 'San Francisco')?.shortCode, 'SF');
  assert.equal(findCity('US', 'New York')?.shortCode, 'NY');
  assert.equal(findCity('US', 'Mountain View')?.shortCode, 'MV');
  assert.equal(findCity('US', 'Atlanta')?.shortCode, 'ATL');

  // Single-timezone country suggests immediately; multi-timezone waits for city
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

test('real name and job validators enforce required, max 12 chars, and disallow slash', () => {
  assert.ok(realNameError('', 'ko'));
  assert.ok(realNameError('홍/길동', 'ko'));
  assert.ok(realNameError('일이삼사오육칠팔구십일이삼', 'ko'));
  assert.equal(realNameError('서준호', 'ko'), undefined);
  assert.equal(realNameError('Junho Seo', 'en'), undefined);

  assert.ok(jobError('', '', 'ko'));
  assert.equal(jobError('SWE', '', 'ko'), undefined);
  assert.ok(jobError(CUSTOM_JOB_VALUE, '', 'ko'));
  assert.ok(jobError(CUSTOM_JOB_VALUE, 'BE/AI', 'ko'));
  assert.ok(jobError(CUSTOM_JOB_VALUE, '1234567890123', 'ko'));
  assert.equal(jobError(CUSTOM_JOB_VALUE, 'Founder', 'ko'), undefined);
});

test('job presets map full names to short codes cleanly', () => {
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
