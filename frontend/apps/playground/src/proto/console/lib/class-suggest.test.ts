import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  classZones,
  fitStatus,
  fitsClass,
  recommendedCount,
  suggestClasses,
  type SuggestCrew,
  type SuggestResult,
} from './class-suggest';

// 2026-11-18(수) 정오 KST — 기준 주는 11-16(월) ~ 11-22(일). 북미는 PST(UTC-8)
const now = new Date('2026-11-18T03:00:00Z');
const KST = 'Asia/Seoul';
const PT = 'America/Los_Angeles';
const ET = 'America/New_York';

const crew = (prefix: string, n: number, days: string[], timeZone: string | null = KST): SuggestCrew[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i + 1}`, name: `${prefix}${i + 1}`, days, timeZone }));

const run = (people: SuggestCrew[], opts: Partial<Parameters<typeof suggestClasses>[0]> = {}) =>
  suggestClasses({ crew: people, zones: [KST], existing: [], takenTitles: ['기본반'], count: 'auto', now, ...opts });

const sizes = (r: SuggestResult) =>
  r.classes.map((c) => Object.values(r.placement).filter((k) => k === c.key).length + c.baseCount);

test('권장 반 개수는 ⌊인원 ÷ 5⌋, 최소 1', () => {
  assert.equal(recommendedCount(3), 1);
  assert.equal(recommendedCount(12), 2);
  assert.equal(recommendedCount(25), 5);
});

test('반 시간대 후보 — 모집 지역을 골랐으면 그 지역, 아니면 5명 이상인 시간대, 그것도 없으면 가장 많은 시간대', () => {
  const zonesOf = (counts: [string | null, number][]) => counts.flatMap(([z, n]) => Array<string | null>(n).fill(z));
  assert.deepEqual(classZones({ mode: 'selected', zones: [PT, KST] }, [KST]), [PT, KST]);
  assert.deepEqual(
    classZones(
      { mode: 'all', zones: [] },
      zonesOf([
        [PT, 5],
        [KST, 6],
        ['Europe/London', 2],
      ]),
    ),
    [KST, PT],
  );
  // 시간대가 없는 크루는 KST 로 센다 — KST 1 + 없음 2 = 3 > PT 2
  assert.deepEqual(
    classZones(
      { mode: 'all', zones: [] },
      zonesOf([
        [KST, 1],
        [null, 2],
        [PT, 2],
      ]),
    ),
    [KST],
  );
  assert.deepEqual(classZones({ mode: 'unset', zones: [] }, []), [KST]);
});

test('12명이 모두 월요일이면 월 20시 반 두 개에 6명씩 고르게 나눈다', () => {
  const r = run(crew('k', 12, ['mon']));
  assert.equal(r.classes.length, 2);
  assert.deepEqual(sizes(r), [6, 6]);
  assert.deepEqual(
    r.classes.map((c) => [c.days, c.time, c.zone, c.title]),
    [
      [[0], '20:00', KST, 'A반'],
      [[0], '20:00', KST, 'B반'],
    ],
  );
});

test('주말반 기본 시각은 10시', () => {
  const r = run(crew('k', 5, ['sat']));
  assert.deepEqual(
    r.classes.map((c) => [c.days, c.time]),
    [[[5], '10:00']],
  );
});

test('5명이 안 되는 참여 가능 요일 묶음은 가까운 반에 합친다 — 그 크루는 반별 스터디 시간에 맞지 않는다', () => {
  const r = run([...crew('m', 10, ['mon']), ...crew('s', 2, ['sat'])]);
  assert.equal(r.classes.length, 1);
  assert.deepEqual(sizes(r), [12]);
  const only = r.classes[0]!;
  assert.equal(fitsClass(crew('s', 1, ['sat'])[0]!, only, now), false);
  assert.equal(r.unassigned.length, 0);
});

test('캡틴이 반 개수를 정하면 5명 미만이어도 합치지 않는다', () => {
  const r = run(crew('k', 12, ['mon']), { count: 4 });
  assert.equal(r.classes.length, 4);
  assert.deepEqual(sizes(r), [3, 3, 3, 3]);
});

test('신청자가 5명 미만이면 반 하나로 편성한다', () => {
  const r = run(crew('k', 3, ['tue']));
  assert.equal(r.classes.length, 1);
  assert.deepEqual(sizes(r), [3]);
});

test('요일을 고르지 않은 크루는 미배정 — 이유 noDays', () => {
  const r = run([...crew('k', 5, ['mon']), { id: 'x', name: 'x', days: [], timeZone: KST }]);
  assert.deepEqual(r.unassigned, [{ id: 'x', reason: 'noDays' }]);
});

test('동시 스터디 — 평일 저녁은 한국 · 미국이 겹치지 않아 나라별 반으로 나뉜다', () => {
  const r = run([...crew('k', 5, ['tue']), ...crew('p', 5, ['tue'], PT)], { zones: [KST, PT] });
  assert.deepEqual(
    r.classes.map((c) => [c.days, c.time, c.zone]),
    [
      [[1], '20:00', KST],
      [[1], '20:00', PT],
    ],
  );
  const krClass = r.classes[0]!.key;
  assert.ok(['k1', 'k2', 'k3', 'k4', 'k5'].every((id) => r.placement[id] === krClass));
});

test('동시 스터디 — 한국 토요일과 미국 서부 금요일 저녁은 KST 토 10시 한 반에 묶인다', () => {
  const people = [...crew('k', 3, ['sat']), ...crew('p', 3, ['fri'], PT)];
  const r = run(people, { zones: [KST, PT] });
  assert.deepEqual(
    r.classes.map((c) => [c.days, c.time, c.zone]),
    [[[5], '10:00', KST]],
  );
  assert.ok(people.every((c) => fitsClass(c, r.classes[0]!, now)));
});

test('다시 돌릴 때 — 시각이 맞는 기존 반에 넣고, 새 반은 5명이 안 되면 만들지 않는다', () => {
  const r = run(crew('w', 2, ['wed']), {
    existing: [{ id: 'g1', title: 'A반', days: [2], time: '20:00', zone: KST, memberCount: 4 }],
    takenTitles: ['기본반', 'A반'],
  });
  assert.deepEqual(
    r.classes.map((c) => c.existingId),
    ['g1'],
  );
  assert.deepEqual(sizes(r), [6]);
});

test('새 반 임시 이름은 이미 있는 이름을 건너뛴다', () => {
  const r = run(crew('k', 10, ['mon']), { takenTitles: ['기본반', 'a반'] });
  assert.deepEqual(
    r.classes.map((c) => c.title),
    ['B반', 'C반'],
  );
});

test('반별 스터디 시간에 맞는지 — PT 화요일 크루는 KST 화 20시 반에 맞지 않는다(현지 새벽 3시)', () => {
  const pt = crew('p', 1, ['tue'], PT)[0]!;
  assert.equal(fitsClass(pt, { days: [1], time: '20:00', zone: KST }, now), false);
  assert.equal(fitsClass(pt, { days: [1], time: '20:00', zone: PT }, now), true);
});

test('시각이 정해진 기본반은 후보 반이다 — 맞는 크루는 기본반에 남고, 나머지로 새 반을 만든다', () => {
  const r = run([...crew('t', 10, ['thu']), ...crew('s', 5, ['sat'])], {
    existing: [{ id: 'g0', title: '목요일반', isDefault: true, days: [3], time: '20:00', zone: KST, memberCount: 0 }],
    takenTitles: ['목요일반'],
  });
  const def = r.classes.find((c) => c.isDefault)!;
  assert.ok(def, '기본반이 편성안에 남는다');
  assert.ok(Object.values(r.placement).filter((k) => k === def.key).length >= 5);
  assert.ok(r.classes.some((c) => !c.existingId && c.days[0] === 5 && c.time === '10:00'));
  assert.equal(r.unassigned.length, 0);
});

test('자동이면 갈 반이 없는 크루의 5명 미만 반도 합친다 — 동시 스터디의 미국 크루 4명은 한국 반에, 「시간 확인 필요」', () => {
  const people = [...crew('k', 7, ['tue']), ...crew('p', 4, ['tue'], PT)];
  const r = run(people, { zones: [KST, PT] });
  assert.deepEqual(
    r.classes.map((c) => [c.days, c.time, c.zone]),
    [[[1], '20:00', KST]],
  );
  assert.deepEqual(sizes(r), [11]);
  assert.equal(r.unassigned.length, 0);
  assert.equal(
    fitStatus(
      people.find((c) => c.id === 'p1')!,
      r.classes[0]!,
      now,
    ),
    'unreachable',
  );
  // 캡틴이 반 개수를 2개로 정하면 합치지 않는다
  const two = run(people, { zones: [KST, PT], count: 2 });
  assert.deepEqual(
    two.classes.map((c) => c.zone),
    [KST, PT],
  );
  assert.deepEqual(sizes(two), [7, 4]);
});

test('미국 스터디 — 서부 · 동부 크루가 모두 되는 평일 시각을 고른다 (PT 19시 = ET 22시)', () => {
  const r = run([...crew('p', 5, ['tue'], PT), ...crew('e', 5, ['tue'], ET)], { zones: [PT] });
  assert.equal(r.unassigned.length, 0);
  assert.deepEqual(
    r.classes.map((c) => [c.days, c.time, c.zone]),
    [
      [[1], '19:00', PT],
      [[1], '19:00', PT],
    ],
  );
  assert.deepEqual(sizes(r), [5, 5]);
});

test('반을 못 받은 크루를 먼저 가까운 반에 붙인 뒤 5명 미만 반을 합친다 — 남은 새 반은 A반부터', () => {
  const r = run([...crew('m', 4, ['mon']), ...crew('s', 4, ['sat']), ...crew('t', 2, ['tue'])]);
  assert.deepEqual(
    r.classes.map((c) => [c.title, c.days, c.time]),
    [['A반', [0], '20:00']],
  );
  assert.deepEqual(sizes(r), [10]);
});

test('다시 돌릴 때 — 반 개수는 기존 반을 포함해 세서, 같은 시각의 반을 겹쳐 만들지 않는다', () => {
  const r = run(crew('m', 12, ['mon']), {
    existing: [
      { id: 'a', title: 'A반', days: [0], time: '20:00', zone: KST, memberCount: 0 },
      { id: 'b', title: 'B반', days: [0], time: '20:00', zone: KST, memberCount: 0 },
    ],
    takenTitles: ['기본반', 'A반', 'B반'],
  });
  assert.deepEqual(
    r.classes.map((c) => c.existingId),
    ['a', 'b'],
  );
  assert.deepEqual(sizes(r), [6, 6]);
  assert.equal(r.recommended, 2);
});

test('반별 스터디 시간 표시 — 가능 요일이 아닌 날 · 가능 요일이지만 가능 시간 밖 · 현지 새벽을 나눈다', () => {
  const kr = crew('k', 1, ['tue'])[0]!;
  assert.equal(fitStatus(kr, { days: [1], time: '20:00', zone: KST }, now), 'fits');
  assert.equal(fitStatus(kr, { days: [2], time: '20:00', zone: KST }, now), 'otherDay');
  assert.equal(fitStatus(kr, { days: [1], time: '10:00', zone: KST }, now), 'outsideHours');
  // PT 화요일 크루에게 KST 화 20시는 현지 월 새벽 3시
  const pt = crew('p', 1, ['tue'], PT)[0]!;
  assert.equal(fitStatus(pt, { days: [1], time: '20:00', zone: KST }, now), 'unreachable');
});

test('갈 반이 없는 소수 크루에게 반을 더 만들지 않는다 — 동시 스터디 한국 10 + 미국 1명이면 미국 크루도 한국 반에', () => {
  const people = [...crew('k', 10, ['tue']), ...crew('p', 1, ['tue'], PT)];
  const r = run(people, { zones: [KST, PT] });
  assert.equal(r.unassigned.length, 0);
  assert.ok(r.classes.every((c) => c.zone === KST));
  const us = people.at(-1)!;
  const home = r.classes.find((c) => c.key === r.placement[us.id])!;
  assert.equal(fitStatus(us, home, now), 'unreachable');
});

test('다시 돌릴 때도 반을 더 만들지 않는다 — 기존 KST 반에 못 가는 미국 크루 3명도 그 반에', () => {
  const r = run(crew('p', 3, ['wed'], PT), {
    zones: [KST, PT],
    existing: [{ id: 'g1', title: 'A반', days: [2], time: '20:00', zone: KST, memberCount: 6 }],
    takenTitles: ['기본반', 'A반'],
  });
  assert.equal(r.unassigned.length, 0);
  assert.deepEqual(
    r.classes.map((c) => c.existingId),
    ['g1'],
  );
  assert.deepEqual(sizes(r), [9]);
});

test('미국 스터디의 동부 크루만 있는 반은 동부 현지 20시에 가까운 시각 — PT 17시(= ET 20시)', () => {
  const r = run(crew('e', 6, ['tue'], ET), { zones: [PT] });
  assert.deepEqual(
    r.classes.map((c) => [c.time, c.zone]),
    [['17:00', PT]],
  );
});

test('시각이 없는 기본반은 주에서 가장 이른 새 반을 맡는다 — 그 반 크루는 기본반에 남고, 남은 새 반이 A반부터', () => {
  const r = run([...crew('s', 6, ['sat']), ...crew('m', 6, ['mon'])], {
    unscheduledDefault: { id: 'g0', title: '목요일반' },
    takenTitles: ['목요일반'],
  });
  assert.deepEqual(
    r.classes.map((c) => [c.key, c.title, c.days, c.time, Boolean(c.isDefault), Boolean(c.setsSchedule)]),
    [
      ['existing-g0', '목요일반', [0], '20:00', true, true],
      ['new-1', 'A반', [5], '10:00', false, false],
    ],
  );
  assert.ok(crew('m', 6, ['mon']).every((c) => r.placement[c.id] === 'existing-g0'));
  assert.deepEqual(sizes(r), [6, 6]);
});

test('시각이 없는 기본반 — 요일 · 시각이 같으면 인원이 많은 반을 맡는다', () => {
  const r = run(crew('m', 11, ['mon']), {
    count: 2,
    unscheduledDefault: { id: 'g0', title: '기본반' },
  });
  const def = r.classes.find((c) => c.isDefault)!;
  assert.equal(def.existingId, 'g0');
  assert.equal(r.classes[0], def);
  assert.deepEqual(sizes(r), [6, 5]);
});

test('시각이 없는 기본반 — 새 반이 없으면 편성안에 들지 않는다(시각을 정하지 않는다)', () => {
  const r = run(crew('m', 3, ['mon']), {
    unscheduledDefault: { id: 'g0', title: '기본반' },
    existing: [{ id: 'a', title: 'A반', days: [0], time: '20:00', zone: KST, memberCount: 6 }],
    takenTitles: ['기본반', 'A반'],
  });
  assert.deepEqual(
    r.classes.map((c) => c.existingId),
    ['a'],
  );
});

test('시각이 없는 기본반 — 자동 개수여도 기본반이 맡을 마지막 새 반은 5명 미만이라고 없애지 않는다', () => {
  // A반(월)에 맞지 않는 토요일 4명 — 그 새 반을 없애면 기본반은 비고, 토요일 크루는 월요일 A반으로 밀린다
  const r = run([...crew('m', 4, ['mon']), ...crew('s', 4, ['sat'])], {
    unscheduledDefault: { id: 'g0', title: '목요일반' },
    existing: [{ id: 'a', title: 'A반', days: [0], time: '20:00', zone: KST, memberCount: 6 }],
    takenTitles: ['목요일반', 'A반'],
  });
  assert.deepEqual(
    r.classes.map((c) => [c.key, c.days, c.time, !!c.setsSchedule]),
    [
      ['existing-g0', [5], '10:00', true],
      ['existing-a', [0], '20:00', false],
    ],
  );
  assert.deepEqual(sizes(r), [4, 10]);
});

test('시각이 없는 기본반 — 요일이 같으면 시각이 이른 반을 맡는다(인원보다 시각이 먼저)', () => {
  const r = run(
    [...crew('k', 7, ['mon'], 'Asia/Karachi'), ...crew('y', 3, ['mon'], 'Australia/Sydney'), ...crew('s', 2, ['mon'])],
    { unscheduledDefault: { id: 'g0', title: '목요일반' }, count: 2 },
  );
  // 월 18:00 KST 반은 시드니 · 서울 크루, 월 22:00 KST 반은 카라치 크루 — 인원이 많은 22:00 반이 아니라 18:00 반을 맡는다
  assert.deepEqual(
    r.classes.map((c) => [c.key, c.title, c.days, c.time]),
    [
      ['existing-g0', '목요일반', [0], '18:00'],
      ['new-0', 'A반', [0], '22:00'],
    ],
  );
  assert.deepEqual(sizes(r), [5, 7]);
});
