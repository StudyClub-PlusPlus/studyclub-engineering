// 지역 표 사본(src/profile-locations.json)을 백엔드 정본 tsv 에서 만든다.
//   node scripts/generate-profile-locations.mjs          # 사본을 다시 쓴다
//   node scripts/generate-profile-locations.mjs --check  # 사본이 정본과 같은지만 본다 (다르면 종료 코드 1)
// 정본: backend/common/src/main/resources/com/studyclub/common/profile/{profile-cities,profile-country-zones}.tsv
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const PROFILE_DIR = resolve(here, '../../../../backend/common/src/main/resources/com/studyclub/common/profile');
export const OUTPUT = resolve(here, '../src/profile-locations.json');

function rows(file) {
  return readFileSync(resolve(PROFILE_DIR, file), 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '' && !line.startsWith('#'))
    .map((line) => line.replace(/\r$/, '').split('\t'));
}

/** 국가 코드별 `{ cities: [[cityEn, cityKo, timeZone, nicknameCity?]], otherZones?, aliases? }`. */
export function buildProfileLocations() {
  const locations = {};
  for (const [countryCode, cityEn, cityKo, timeZone, nicknameCity] of rows('profile-cities.tsv')) {
    const city = [cityEn, cityKo, timeZone];
    if (nicknameCity) city.push(nicknameCity);
    (locations[countryCode] ??= { cities: [] }).cities.push(city);
  }
  for (const [countryCode, timeZone, kind] of rows('profile-country-zones.tsv')) {
    const location = locations[countryCode];
    if (!location) throw new Error(`profile-country-zones.tsv: 도시 표에 없는 국가 ${countryCode}`);
    const key = kind === 'OTHER' ? 'otherZones' : kind === 'ALIAS' ? 'aliases' : null;
    if (!key) throw new Error(`profile-country-zones.tsv: 알 수 없는 kind ${kind}`);
    (location[key] ??= []).push(timeZone);
  }
  return locations;
}

/** 국가 한 줄씩 — diff 가 국가 단위로 읽힌다. */
export function renderProfileLocations() {
  const lines = Object.entries(buildProfileLocations()).map(
    ([code, location]) => ` ${JSON.stringify(code)}: ${JSON.stringify(location)}`,
  );
  return `{\n${lines.join(',\n')}\n}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const next = renderProfileLocations();
  if (process.argv.includes('--check')) {
    if (readFileSync(OUTPUT, 'utf8') !== next) {
      console.error('profile-locations.json 이 백엔드 정본 tsv 와 다릅니다: pnpm --filter @studyclub/utils profile-locations:sync');
      process.exit(1);
    }
  } else {
    writeFileSync(OUTPUT, next);
    console.log(`wrote ${OUTPUT}`);
  }
}
