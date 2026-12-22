import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// @ts-expect-error 생성 스크립트는 타입 선언 없는 mjs 다
import { renderProfileLocations } from '../scripts/generate-profile-locations.mjs';
import {
  allCountries,
  citiesForCountry,
  countryCodeForTimeZone,
  formatDiscordNickname,
  NICKNAME_CITY_MAX,
  nicknameCityFor,
  suggestedTimeZoneForLocation,
} from './profile-fields';
import profileLocations from './profile-locations.json';

describe('지역 표 사본', () => {
  it('백엔드 정본 tsv 에서 만든 것과 한 글자도 다르지 않다 (다르면 profile-locations:sync)', () => {
    const copy = readFileSync(resolve(__dirname, 'profile-locations.json'), 'utf8');
    expect(copy).toBe(renderProfileLocations());
  });

  it('국가 · 도시 · 추가 시간대 · 예전 ID 개수가 정본과 같다', () => {
    const dir = resolve(__dirname, '../../../../backend/common/src/main/resources/com/studyclub/common/profile');
    const rows = (file: string) =>
      readFileSync(resolve(dir, file), 'utf8')
        .split('\n')
        .filter((line) => line.trim() && !line.startsWith('#'))
        .map((line) => line.split('\t'));
    const cities = rows('profile-cities.tsv');
    const zones = rows('profile-country-zones.tsv');
    const locations = Object.values(profileLocations) as { cities: unknown[]; otherZones?: string[]; aliases?: string[] }[];

    expect(locations).toHaveLength(new Set(cities.map((row) => row[0])).size);
    expect(locations.reduce((sum, item) => sum + item.cities.length, 0)).toBe(cities.length);
    expect(locations.reduce((sum, item) => sum + (item.otherZones?.length ?? 0), 0)).toBe(
      zones.filter((row) => row[2] === 'OTHER').length,
    );
    expect(locations.reduce((sum, item) => sum + (item.aliases?.length ?? 0), 0)).toBe(
      zones.filter((row) => row[2] === 'ALIAS').length,
    );
  });

  it('서버 별명의 지역 표기는 모든 도시가 8자 이하다 (전수)', () => {
    const tooLong = allCountries().flatMap((country) =>
      citiesForCountry(country.code)
        .filter((city) => [...city.nicknameCity].length > NICKNAME_CITY_MAX)
        .map((city) => `${country.code}:${city.value}`),
    );
    expect(tooLong).toEqual([]);
  });

  it('(국가, 영문 도시명) 쌍이 표 안에서 겹치지 않는다', () => {
    const keys = allCountries().flatMap((country) => citiesForCountry(country.code).map((city) => `${country.code}:${city.value}`));
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('서버 별명 · 시간대 제안', () => {
  it('예외 표기: SF · LA · DC · 코테', () => {
    expect(nicknameCityFor('US', 'San Francisco')).toBe('SF');
    expect(nicknameCityFor('US', 'Los Angeles')).toBe('LA');
    expect(nicknameCityFor('US', 'Washington, D.C.')).toBe('DC');
    expect(nicknameCityFor('LK', 'Sri Jayawardenepura Kotte')).toBe('코테');
    expect(nicknameCityFor('US', 'Seattle')).toBe('시애틀');
  });

  it('이름 12 · 직군 10 · 지역 8 이 최대 32자다', () => {
    const nickname = formatDiscordNickname({
      realName: '가'.repeat(12),
      jobTitle: '나'.repeat(10),
      countryCode: 'AR',
      city: 'Buenos Aires',
    });
    expect(nickname).toBe(`${'가'.repeat(12)}/${'나'.repeat(10)}/부에노스아이레스`);
    expect([...nickname]).toHaveLength(32);
  });

  it('예전 시간대 ID 로 국가를 제안한다', () => {
    expect(countryCodeForTimeZone('Canada/Eastern')).toBe('CA');
    expect(countryCodeForTimeZone('America/Buenos_Aires')).toBe('AR');
  });

  it('복수 시간대 국가는 도시를 고르기 전에 제안하지 않고, 단일 시간대 국가는 바로 제안한다', () => {
    expect(suggestedTimeZoneForLocation('KR')).toBe('Asia/Seoul');
    expect(suggestedTimeZoneForLocation('US')).toBeNull();
    expect(suggestedTimeZoneForLocation('US', 'Seattle')).toBe('America/Los_Angeles');
  });
});
