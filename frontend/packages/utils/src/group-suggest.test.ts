import { describe, expect, it } from 'vitest';

import {
  replacesPresetDays,
  comparableGroupCounts,
  groupCountRange,
  groupFitStatus,
  groupZones,
  fitsGroup,
  meetsRecommendLimits,
  recommendedGroupCount,
  recommendedAfterEdit,
  recommendedPlan,
  remainingGroupSizes,
  suggestGroups,
  suggestGroupsByCount,
  summarizeSuggestion,
  withEditedPlan,
  type CountPlan,
  type GroupSuggestion,
  type SuggestCrew,
} from './group-suggest';

// 2026-11-18(수) 정오 KST — 기준 주는 11-16(월) ~ 11-22(일). 북미는 서머타임이 끝난 뒤(PST = UTC-8)
const now = new Date('2026-11-18T03:00:00Z');
const KST = 'Asia/Seoul';
const PT = 'America/Los_Angeles';
const ET = 'America/New_York';
const CT = 'America/Chicago';
// 2026-03-08 부터 UTC-7 고정 (PCT) — 겨울에는 PT 와 1시간 차이
const VANCOUVER = 'America/Vancouver';

const crew = (prefix: string, n: number, days: string[], timeZone: string | null = KST): SuggestCrew[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i + 1}`, name: `${prefix}${i + 1}`, days, timeZone }));

const run = (people: SuggestCrew[], opts: Partial<Parameters<typeof suggestGroups>[0]> = {}) =>
  suggestGroups({ crew: people, zones: [KST], existing: [], takenTitles: ['기본반'], count: 'auto', now, ...opts });

const sizes = (r: GroupSuggestion) =>
  r.groups.map((g) => Object.values(r.placement).filter((k) => k === g.key).length + g.baseCount);

/** 반마다 배정된 크루 id 의 머리글자(p · e …) — 반에 어느 묶음이 섞였는지 본다 */
const prefixes = (r: GroupSuggestion) =>
  r.groups.map((g) => [
    ...new Set(
      Object.entries(r.placement)
        .filter(([, k]) => k === g.key)
        .map(([id]) => id.replace(/\d+$/, '')),
    ),
  ]);

describe('recommendedGroupCount', () => {
  it('권장 반 개수는 ⌊인원 ÷ 5⌋, 최소 1', () => {
    expect(recommendedGroupCount(3)).toBe(1);
    expect(recommendedGroupCount(12)).toBe(2);
    expect(recommendedGroupCount(25)).toBe(5);
  });
});

describe('groupZones', () => {
  const zonesOf = (counts: [string | null, number][]) => counts.flatMap(([z, n]) => Array<string | null>(n).fill(z));

  it('반 시간대 후보 — 모집 지역(골랐으면) 다음에 크루 시간대(인원 순, 같으면 이름순)', () => {
    expect(groupZones({ mode: 'selected', zones: [PT, KST] }, [KST])).toEqual([PT, KST]);
    // 모집 지역이 KST 여도 서부 크루의 시간대가 뒤에 붙는다
    expect(
      groupZones(
        { mode: 'selected', zones: [KST] },
        zonesOf([
          [PT, 5],
          [KST, 3],
        ]),
      ),
    ).toEqual([KST, PT]);
    expect(
      groupZones(
        { mode: 'all', zones: [] },
        zonesOf([
          [PT, 5],
          [KST, 6],
          ['Europe/London', 2],
        ]),
      ),
    ).toEqual([KST, PT, 'Europe/London']);
    // 시간대가 없는 크루는 KST 로 센다 — KST 1 + 없음 2 = 3 > PT 2
    expect(
      groupZones(
        { mode: 'all', zones: [] },
        zonesOf([
          [KST, 1],
          [null, 2],
          [PT, 2],
        ]),
      ),
    ).toEqual([KST, PT]);
    expect(groupZones({ mode: 'unset', zones: [] }, [])).toEqual([KST]);
    // 시간이 없던 기존 반 크루의 시간대는 편성 대상 시간대 뒤에 붙는다
    expect(
      groupZones(
        { mode: 'unset', zones: [] },
        zonesOf([[KST, 5]]),
        zonesOf([
          [KST, 1],
          [ET, 3],
        ]),
      ),
    ).toEqual([KST, ET]);
  });
});

describe('groupZones — 잘못된 시간대', () => {
  it('알 수 없는 시간대 문자열 · 빈 문자열은 KST 로 센다 — 편성 계산이 멈추지 않는다', () => {
    const zones = groupZones({ mode: 'unset', zones: [] }, [...Array<string>(5).fill('Mars/Base'), '', '']);
    expect(zones).toEqual([KST]);
    expect(() => run(crew('x', 5, ['mon'], 'Mars/Base'), { zones })).not.toThrow();
  });
});

describe('replacesPresetDays', () => {
  const slot = { days: [0], time: '20:00', zone: KST };
  it('정해 둔 요일이 없으면 지울 것이 없다', () => {
    expect(replacesPresetDays(undefined, slot)).toBe(false);
    expect(replacesPresetDays({ days: [], zone: KST }, slot)).toBe(false);
  });
  it('요일과 시간대가 같으면 시각만 채운다 — 순서는 따지지 않는다', () => {
    expect(replacesPresetDays({ days: [0], zone: KST }, slot)).toBe(false);
    expect(replacesPresetDays({ days: [4, 2], zone: KST }, { ...slot, days: [2, 4] })).toBe(false);
  });
  it('요일이나 시간대가 다르면 정해 둔 요일을 지운다', () => {
    expect(replacesPresetDays({ days: [2, 4], zone: KST }, slot)).toBe(true);
    expect(replacesPresetDays({ days: [0], zone: 'America/New_York' }, slot)).toBe(true);
  });
});

describe('fitsGroup · groupFitStatus', () => {
  it('반별 스터디 시간에 맞는지 — PT 화요일 크루는 KST 화 20시 반에 맞지 않는다(현지 새벽 3시)', () => {
    const pt = crew('p', 1, ['tue'], PT)[0]!;
    expect(fitsGroup(pt, { days: [1], time: '20:00', zone: KST }, now)).toBe(false);
    expect(fitsGroup(pt, { days: [1], time: '20:00', zone: PT }, now)).toBe(true);
  });

  it('반별 스터디 시간 표시 — 가능 요일이 아닌 날 · 가능 요일이지만 가능 시간 밖 · 현지 새벽을 나눈다', () => {
    const kr = crew('k', 1, ['tue'])[0]!;
    expect(groupFitStatus(kr, { days: [1], time: '20:00', zone: KST }, now)).toBe('fits');
    expect(groupFitStatus(kr, { days: [2], time: '20:00', zone: KST }, now)).toBe('otherDay');
    expect(groupFitStatus(kr, { days: [1], time: '10:00', zone: KST }, now)).toBe('outsideHours');
    // PT 화요일 크루에게 KST 화 20시는 현지 월 새벽 3시
    const pt = crew('p', 1, ['tue'], PT)[0]!;
    expect(groupFitStatus(pt, { days: [1], time: '20:00', zone: KST }, now)).toBe('unreachable');
  });

  it('프로필 시간대가 잘못된 값이면 KST 로 본다', () => {
    const odd = { id: 'x', name: 'x', days: ['tue'], timeZone: 'Mars/Base' };
    expect(fitsGroup(odd, { days: [1], time: '20:00', zone: KST }, now)).toBe(true);
  });
});

describe('suggestGroups', () => {
  it('12명이 모두 월요일이면 월 20시 반 두 개에 6명씩 고르게 나눈다', () => {
    const r = run(crew('k', 12, ['mon']));
    expect(r.groups).toHaveLength(2);
    expect(sizes(r)).toEqual([6, 6]);
    expect(r.groups.map((g) => [g.days, g.time, g.zone, g.title])).toEqual([
      [[0], '20:00', KST, 'A반'],
      [[0], '20:00', KST, 'B반'],
    ]);
  });

  it('주말반 기본 시각은 10시', () => {
    const r = run(crew('k', 5, ['sat']));
    expect(r.groups.map((g) => [g.days, g.time])).toEqual([[[5], '10:00']]);
  });

  it('5명이 안 되는 참여 가능 요일 묶음은 가까운 반에 합친다 — 그 크루는 반별 스터디 시간에 맞지 않는다', () => {
    const r = run([...crew('m', 7, ['mon']), ...crew('s', 2, ['sat'])]);
    expect(r.groups).toHaveLength(1);
    expect(sizes(r)).toEqual([9]);
    expect(fitsGroup(crew('s', 1, ['sat'])[0]!, r.groups[0]!, now)).toBe(false);
    expect(r.unassigned).toHaveLength(0);
  });

  it('합친 뒤 반이 권장 개수보다 적으면 같은 시각의 반을 더 둔다 — 나눈 반마다 5명 이상이고 그 시각에 맞는 크루가 절반 이상일 때만', () => {
    // 월 10 · 토 2 — 토요일 반을 합치면 반 하나. 월요일 10명이면 두 반에 5명씩 넘으니 월 20시 반을 하나 더 둔다
    const r = run([...crew('m', 10, ['mon']), ...crew('s', 2, ['sat'])]);
    expect(r.groups.map((g) => [g.days, g.time])).toEqual([
      [[0], '20:00'],
      [[0], '20:00'],
    ]);
    expect(sizes(r)).toEqual([6, 6]);
    // 월 15 · 토 2 · 수 1 · 금 1 (권장 3) — 소수 크루의 반이 뽑혔다가 지워져도 19명 한 반이 아니라 월요일 세 반
    const many = run([
      ...crew('m', 15, ['mon']),
      ...crew('s', 2, ['sat']),
      ...crew('w', 1, ['wed']),
      ...crew('f', 1, ['fri']),
    ]);
    expect(many.groups.map((g) => g.days[0])).toEqual([0, 0, 0]);
    expect(sizes(many).sort()).toEqual([6, 6, 7]);
    // 시간이 맞지 않는 크루는 두 반에 고르게 나뉜다 — 서부 4 · 동부 4 · 한국 4 는 미국 반 둘(서부 · 동부), 반마다 한국 크루 2명
    const mixed = [...crew('p', 4, ['tue'], PT), ...crew('e', 4, ['tue'], ET), ...crew('k', 4, ['tue'])];
    const spread = run(mixed, {
      zones: groupZones(
        { mode: 'unset', zones: [] },
        mixed.map((c) => c.timeZone),
      ),
    });
    expect(spread.groups.map((g) => [g.time, g.zone])).toEqual([
      ['19:00', PT],
      ['19:00', PT],
    ]);
    expect(prefixes(spread).map((p) => [...p].sort().join())).toEqual(['k,p', 'e,k']);
    expect(
      spread.groups.map((g) => mixed.filter((c) => spread.placement[c.id] === g.key && c.timeZone === KST).length),
    ).toEqual([2, 2]);
    // 나눈 반마다 그 시각에 맞는 크루가 절반이 안 되면 더 두지 않는다 — 월 6 · 수 4 · 토 3 은 월 20시 한 반
    expect(run([...crew('m', 6, ['mon']), ...crew('w', 4, ['wed']), ...crew('s', 3, ['sat'])]).groups).toHaveLength(1);
    // 개수를 직접 고르면 합치지도 더 두지도 않는다
    expect(
      run([...crew('m', 10, ['mon']), ...crew('s', 2, ['sat'])], { count: 2 }).groups.map((g) => g.days[0]),
    ).toEqual([0, 5]);
  });

  it('같은 시각의 반을 더 둘 때 다른 크루가 있는 기존 반도 나눈다 — 옮길 크루가 떨어지면 다른 쪽 크루를 옮긴다', () => {
    const existing = (memberCount: number) => [
      { id: 'g1', title: 'A반', days: [0], time: '20:00', zone: KST, memberCount },
    ];
    // 기존 월 20시 반(다른 크루 6명) + 월 4 · 토 1 — 토요일 반을 합친 뒤 기존 반 11명을 6 · 5 로 나눈다
    const r = run([...crew('m', 4, ['mon']), ...crew('s', 1, ['sat'])], {
      existing: existing(6),
      takenTitles: ['기본반', 'A반'],
    });
    expect(r.groups.map((g) => [g.existingId, g.days, g.time])).toEqual([
      ['g1', [0], '20:00'],
      [undefined, [0], '20:00'],
    ]);
    expect(sizes(r)).toEqual([6, 5]);
    // 기존 반(다른 크루 2명)에 그 시각에 맞는 크루가 없으면 나눴다가 되돌린다 — 토 4 · 수 4 는 그 반에 그대로
    const none = run([...crew('s', 4, ['sat']), ...crew('w', 4, ['wed'])], {
      existing: existing(2),
      takenTitles: ['기본반', 'A반'],
    });
    expect(none.groups.map((g) => g.existingId)).toEqual(['g1']);
    expect(sizes(none)).toEqual([10]);
  });

  it('같은 시각의 반을 더 둘 때도 묶음이 같은 반끼리만 — 서부 · 동부가 둘 다 토 10:00 PT 여도 섞지 않는다', () => {
    const r = run(
      [...crew('p', 7, ['sat'], PT), ...crew('e', 7, ['sat'], ET), ...crew('l', 2, ['mon'], 'Europe/London')],
      { zones: [PT] },
    );
    expect(r.groups.map((g) => [g.days[0], g.time, g.zone])).toEqual([
      [5, '10:00', PT],
      [5, '10:00', PT],
    ]);
    expect(prefixes(r).map((p) => p.filter((x) => x !== 'l').join())).toEqual(['p', 'e']);
  });

  it('다른 반 시간대의 반은 요일 번호가 같아도 다른 요일로 본다 — 서부 토 10:00 PT 를 골라도 동부 반은 토 10:00 ET', () => {
    const people = [...crew('p', 8, ['sat'], PT), ...crew('e', 7, ['sat'], ET), ...crew('k', 3, ['mon'])];
    const r = run(people, {
      zones: groupZones(
        { mode: 'selected', zones: [PT, ET] },
        people.map((c) => c.timeZone),
      ),
    });
    expect(r.groups.map((g) => [g.days[0], g.time, g.zone])).toEqual([
      [5, '10:00', PT],
      [5, '10:00', ET],
    ]);
    expect(prefixes(r).map((p) => p.filter((x) => x !== 'k').join())).toEqual(['p', 'e']);
  });

  it('모집 지역이 KST 여도 서부 크루 5명은 PT 반을 받는다', () => {
    const people = [...crew('p', 5, ['tue'], PT), ...crew('k', 3, ['tue'])];
    const r = run(people, {
      zones: groupZones(
        { mode: 'selected', zones: [KST] },
        people.map((c) => c.timeZone),
      ),
    });
    expect(r.groups.map((g) => [g.days[0], g.time, g.zone])).toEqual([[1, '20:00', PT]]);
  });

  it('캡틴이 반 개수를 정하면 5명 미만이어도 합치지 않는다', () => {
    const r = run(crew('k', 12, ['mon']), { count: 4 });
    expect(r.groups).toHaveLength(4);
    expect(sizes(r)).toEqual([3, 3, 3, 3]);
  });

  it('신청자가 5명 미만이면 반 하나로 편성한다', () => {
    const r = run(crew('k', 3, ['tue']));
    expect(r.groups).toHaveLength(1);
    expect(sizes(r)).toEqual([3]);
  });

  it('요일을 고르지 않은 크루는 미배정 — 이유 noDays', () => {
    const r = run([...crew('k', 5, ['mon']), { id: 'x', name: 'x', days: [], timeZone: KST }]);
    expect(r.unassigned).toEqual([{ id: 'x', reason: 'noDays' }]);
  });

  it('동시 스터디 — 평일 저녁은 한국 · 미국이 겹치지 않아 나라별 반으로 나뉜다', () => {
    const r = run([...crew('k', 5, ['tue']), ...crew('p', 5, ['tue'], PT)], { zones: [KST, PT] });
    expect(r.groups.map((g) => [g.days, g.time, g.zone])).toEqual([
      [[1], '20:00', KST],
      [[1], '20:00', PT],
    ]);
    const krGroup = r.groups[0]!.key;
    expect(['k1', 'k2', 'k3', 'k4', 'k5'].every((id) => r.placement[id] === krGroup)).toBe(true);
  });

  it('동시 스터디 — 한국 토요일과 미국 서부 금요일 저녁은 KST 토 10시 한 반에 묶인다', () => {
    const people = [...crew('k', 3, ['sat']), ...crew('p', 3, ['fri'], PT)];
    const r = run(people, { zones: [KST, PT] });
    expect(r.groups.map((g) => [g.days, g.time, g.zone])).toEqual([[[5], '10:00', KST]]);
    expect(people.every((c) => fitsGroup(c, r.groups[0]!, now))).toBe(true);
  });

  it('다시 돌릴 때 — 시각이 맞는 기존 반에 넣고, 새 반은 5명이 안 되면 만들지 않는다', () => {
    const r = run(crew('w', 2, ['wed']), {
      existing: [{ id: 'g1', title: 'A반', days: [2], time: '20:00', zone: KST, memberCount: 4 }],
      takenTitles: ['기본반', 'A반'],
    });
    expect(r.groups.map((g) => g.existingId)).toEqual(['g1']);
    expect(sizes(r)).toEqual([6]);
  });

  it('새 반 임시 이름은 이미 있는 이름을 건너뛴다', () => {
    const r = run(crew('k', 10, ['mon']), { takenTitles: ['기본반', 'a반'] });
    expect(r.groups.map((g) => g.title)).toEqual(['B반', 'C반']);
  });

  it('시각이 정해진 기본반은 후보 반이다 — 맞는 크루는 기본반에 남고, 나머지로 새 반을 만든다', () => {
    const r = run([...crew('t', 10, ['thu']), ...crew('s', 5, ['sat'])], {
      existing: [{ id: 'g0', title: '목요일반', isDefault: true, days: [3], time: '20:00', zone: KST, memberCount: 0 }],
      takenTitles: ['목요일반'],
    });
    const def = r.groups.find((g) => g.isDefault)!;
    expect(def).toBeDefined();
    expect(Object.values(r.placement).filter((k) => k === def.key).length).toBeGreaterThanOrEqual(5);
    expect(r.groups.some((g) => !g.existingId && g.days[0] === 5 && g.time === '10:00')).toBe(true);
    expect(r.unassigned).toHaveLength(0);
  });

  it('자동이면 갈 반이 없는 크루의 5명 미만 반도 합친다 — 동시 스터디의 미국 크루 4명은 한국 반에, 「시간 확인 필요」', () => {
    const people = [...crew('k', 6, ['tue']), ...crew('p', 3, ['tue'], PT)];
    const r = run(people, { zones: [KST, PT] });
    expect(r.groups.map((g) => [g.days, g.time, g.zone])).toEqual([[[1], '20:00', KST]]);
    expect(sizes(r)).toEqual([9]);
    expect(r.unassigned).toHaveLength(0);
    expect(
      groupFitStatus(
        people.find((c) => c.id === 'p1')!,
        r.groups[0]!,
        now,
      ),
    ).toBe('unreachable');
    // 캡틴이 반 개수를 2개로 정하면 합치지 않는다
    const two = run(people, { zones: [KST, PT], count: 2 });
    expect(two.groups.map((g) => g.zone)).toEqual([KST, PT]);
    expect(sizes(two)).toEqual([6, 3]);
  });

  it('반을 못 받은 크루를 먼저 가까운 반에 붙인 뒤 5명 미만 반을 합친다 — 남은 새 반은 A반부터', () => {
    const r = run([...crew('m', 4, ['mon']), ...crew('s', 4, ['sat']), ...crew('t', 2, ['tue'])]);
    expect(r.groups.map((g) => [g.title, g.days, g.time])).toEqual([['A반', [0], '20:00']]);
    expect(sizes(r)).toEqual([10]);
  });

  it('다시 돌릴 때 — 반 개수는 기존 반을 포함해 세서, 같은 시각의 반을 겹쳐 만들지 않는다', () => {
    const r = run(crew('m', 12, ['mon']), {
      existing: [
        { id: 'a', title: 'A반', days: [0], time: '20:00', zone: KST, memberCount: 0 },
        { id: 'b', title: 'B반', days: [0], time: '20:00', zone: KST, memberCount: 0 },
      ],
      takenTitles: ['기본반', 'A반', 'B반'],
    });
    expect(r.groups.map((g) => g.existingId)).toEqual(['a', 'b']);
    expect(sizes(r)).toEqual([6, 6]);
    expect(r.recommended).toBe(2);
  });

  it('갈 반이 없는 소수 크루에게 반을 더 만들지 않는다 — 동시 스터디 한국 10 + 미국 1명이면 미국 크루도 한국 반에', () => {
    const people = [...crew('k', 10, ['tue']), ...crew('p', 1, ['tue'], PT)];
    const r = run(people, { zones: [KST, PT] });
    expect(r.unassigned).toHaveLength(0);
    expect(r.groups.every((g) => g.zone === KST)).toBe(true);
    const us = people.at(-1)!;
    const home = r.groups.find((g) => g.key === r.placement[us.id])!;
    expect(groupFitStatus(us, home, now)).toBe('unreachable');
  });

  it('다시 돌릴 때도 반을 더 만들지 않는다 — 기존 KST 반에 못 가는 미국 크루 3명도 그 반에', () => {
    const r = run(crew('p', 3, ['wed'], PT), {
      zones: [KST, PT],
      existing: [{ id: 'g1', title: 'A반', days: [2], time: '20:00', zone: KST, memberCount: 6 }],
      takenTitles: ['기본반', 'A반'],
    });
    expect(r.unassigned).toHaveLength(0);
    expect(r.groups.map((g) => g.existingId)).toEqual(['g1']);
    expect(sizes(r)).toEqual([9]);
  });

  it('미국 스터디의 동부 크루만 있는 반은 동부 현지 20시에 가까운 시각 — PT 17시(= ET 20시)', () => {
    const r = run(crew('e', 6, ['tue'], ET), { zones: [PT] });
    expect(r.groups.map((g) => [g.time, g.zone])).toEqual([['17:00', PT]]);
  });

  describe('시각이 없는 기본반', () => {
    it('주에서 가장 이른 새 반을 맡는다 — 그 반 크루는 기본반에 남고, 남은 새 반이 A반부터', () => {
      const r = run([...crew('s', 6, ['sat']), ...crew('m', 6, ['mon'])], {
        unscheduledDefault: { id: 'g0', title: '목요일반' },
        takenTitles: ['목요일반'],
      });
      expect(
        r.groups.map((g) => [g.key, g.title, g.days, g.time, Boolean(g.isDefault), Boolean(g.setsSchedule)]),
      ).toEqual([
        ['existing-g0', '목요일반', [0], '20:00', true, true],
        ['new-1', 'A반', [5], '10:00', false, false],
      ]);
      expect(crew('m', 6, ['mon']).every((c) => r.placement[c.id] === 'existing-g0')).toBe(true);
      expect(sizes(r)).toEqual([6, 6]);
    });

    it('요일 · 시각이 같으면 인원이 많은 반을 맡는다', () => {
      const r = run(crew('m', 11, ['mon']), { count: 2, unscheduledDefault: { id: 'g0', title: '기본반' } });
      const def = r.groups.find((g) => g.isDefault)!;
      expect(def.existingId).toBe('g0');
      expect(r.groups[0]).toBe(def);
      expect(sizes(r)).toEqual([6, 5]);
    });

    it('새 반이 없으면 편성안에 들지 않는다(시각을 정하지 않는다)', () => {
      const r = run(crew('m', 3, ['mon']), {
        unscheduledDefault: { id: 'g0', title: '기본반' },
        existing: [{ id: 'a', title: 'A반', days: [0], time: '20:00', zone: KST, memberCount: 6 }],
        takenTitles: ['기본반', 'A반'],
      });
      expect(r.groups.map((g) => g.existingId)).toEqual(['a']);
    });

    it('자동 개수여도 기본반이 맡을 마지막 새 반은 5명 미만이라고 없애지 않는다', () => {
      // A반(월)에 맞지 않는 토요일 4명 — 그 새 반을 없애면 기본반은 비고, 토요일 크루는 월요일 A반으로 밀린다
      const r = run([...crew('m', 4, ['mon']), ...crew('s', 4, ['sat'])], {
        unscheduledDefault: { id: 'g0', title: '목요일반' },
        existing: [{ id: 'a', title: 'A반', days: [0], time: '20:00', zone: KST, memberCount: 6 }],
        takenTitles: ['목요일반', 'A반'],
      });
      expect(r.groups.map((g) => [g.key, g.days, g.time, !!g.setsSchedule])).toEqual([
        ['existing-g0', [5], '10:00', true],
        ['existing-a', [0], '20:00', false],
      ]);
      expect(sizes(r)).toEqual([4, 10]);
    });

    it('요일이 같으면 시각이 이른 반을 맡는다(인원보다 시각이 먼저)', () => {
      const r = run(
        [
          ...crew('k', 7, ['mon'], 'Asia/Karachi'),
          ...crew('y', 3, ['mon'], 'Australia/Sydney'),
          ...crew('s', 2, ['mon']),
        ],
        { unscheduledDefault: { id: 'g0', title: '목요일반' }, count: 2 },
      );
      // 월 18:00 KST 반은 시드니 · 서울 크루, 월 22:00 KST 반은 카라치 크루 — 인원이 많은 22:00 반이 아니라 18:00 반을 맡는다
      expect(r.groups.map((g) => [g.key, g.title, g.days, g.time])).toEqual([
        ['existing-g0', '목요일반', [0], '18:00'],
        ['new-0', 'A반', [0], '22:00'],
      ]);
      expect(sizes(r)).toEqual([5, 7]);
    });
  });

  describe('시간이 없는 기존 반 — 손으로 나눈 반은 크루를 두고 시간만 고른다', () => {
    const manual = (id: string, members: SuggestCrew[]) => ({ id, title: id, members });

    it('그 반 크루가 맞는 시각을 반 시간으로 — 그 크루는 편성 대상이 아니고, 맞는 편성 대상이 들어온다', () => {
      const r = run([...crew('s', 2, ['sat']), ...crew('m', 5, ['mon'])], {
        unscheduledDefault: { id: 'g0', title: '기본반' },
        unscheduledExisting: [manual('토요일반', crew('t', 3, ['sat']))],
        takenTitles: ['기본반', '토요일반'],
      });
      expect(r.groups.map((g) => [g.key, g.days, g.time, !!g.setsSchedule, !!g.unscheduled, g.baseCount])).toEqual([
        ['existing-g0', [0], '20:00', true, false, 0],
        ['existing-토요일반', [5], '10:00', true, true, 3],
      ]);
      expect(sizes(r)).toEqual([5, 5]);
      // 손으로 나눈 반의 크루는 옮기지 않는다 — 배정에 들지 않는다
      expect(Object.keys(r.placement).some((id) => id.startsWith('t'))).toBe(false);
      expect(r.population).toBe(10);
    });

    it('크루 한 명뿐인 반 — 그 크루의 가능 요일 중 편성 대상이 많이 맞는 요일을 고른다', () => {
      const r = run([...crew('s', 4, ['sat']), ...crew('m', 1, ['mon'])], {
        unscheduledExisting: [manual('혼자반', crew('x', 1, ['mon', 'sat']))],
        takenTitles: ['기본반', '혼자반'],
      });
      expect(r.groups.map((g) => [g.key, g.days, g.time])).toEqual([['existing-혼자반', [5], '10:00']]);
      expect(sizes(r)).toEqual([6]);
    });

    it('맞는 편성 대상이 없으면 그대로 남고, 편성 대상이 들지 않아 5명 미만 반에 세지 않는다', () => {
      const people = crew('m', 5, ['mon']);
      const { plans } = suggestGroupsByCount({
        crew: people,
        zones: [KST],
        existing: [],
        takenTitles: ['기본반', '수요일반'],
        now,
        unscheduledExisting: [manual('수요일반', crew('w', 1, ['wed']))],
      });
      const view = plans
        .filter((p) => p.sameAs === undefined)
        .map((p) => [
          p.count,
          p.summary.fitting,
          p.summary.smallSizes,
          remainingGroupSizes(p.suggestion).map((x) => x.size),
        ]);
      // 자동(6명 ÷ 5 = 1개)은 수요일반 하나에 모두 — 아무도 안 맞는다. 2개는 새 월요일 반 5명 + 수요일반 1명 그대로
      expect(view.slice(0, 2)).toEqual([
        ['auto', 0, [], [6]],
        [2, 5, [], [1, 5]],
      ]);
      expect(recommendedPlan(plans).count).toBe(2);
    });

    it('그 반 크루가 어느 후보 시각에도 맞지 않으면 시간 없이 남고 편성 대상을 받지 않는다', () => {
      const people = crew('m', 5, ['mon']);
      const r = run(people, {
        unscheduledExisting: [manual('빈칸반', crew('z', 2, []))],
        takenTitles: ['기본반', '빈칸반'],
      });
      const kept = r.groups.find((g) => g.key === 'existing-빈칸반')!;
      expect([kept.time, kept.days, !!kept.setsSchedule, !!kept.unscheduled]).toEqual(['', [], false, true]);
      expect(Object.values(r.placement).includes(kept.key)).toBe(false);
      // 시간 없이 남은 반도 적용하면 남는 반이다
      expect(remainingGroupSizes(r).map((x) => [x.group.key, x.size])).toEqual([
        ['existing-빈칸반', 2],
        ['new-0', 5],
      ]);
    });

    it('반 개수에 든다 — 다른 개수 칸은 기존 반 수(시간이 없던 반 포함)부터', () => {
      const { min, plans } = suggestGroupsByCount({
        crew: crew('m', 1, ['mon']),
        zones: [KST],
        existing: [],
        takenTitles: ['기본반', '가반', '나반'],
        now,
        unscheduledExisting: [manual('가반', crew('a', 2, ['mon'])), manual('나반', crew('b', 2, ['sat']))],
      });
      expect(min).toBe(2);
      // 자동(5명 ÷ 5 = 1개)이어도 손으로 나눈 반 둘은 남는다 — 월요일 크루는 월요일 반에
      const auto = plans[0]!;
      expect(remainingGroupSizes(auto.suggestion).map((x) => [x.group.title, x.size])).toEqual([
        ['가반', 3],
        ['나반', 2],
      ]);
      expect(auto.summary.smallSizes).toEqual([3]);
    });

    it('시간 없이 남을 반은 자동 개수에서 빼고 센다 — 서부 5 · 동부 5 에 요일 없는 1명 반이 있어도 묶음마다 반', () => {
      const r = run([...crew('p', 5, ['tue'], PT), ...crew('e', 5, ['tue'], ET)], {
        zones: [PT],
        unscheduledExisting: [manual('빈칸반', crew('z', 1, []))],
        takenTitles: ['기본반', '빈칸반'],
      });
      expect(r.groups.map((g) => [g.key, g.time])).toEqual([
        ['existing-빈칸반', ''],
        ['new-0', '20:00'],
        ['new-1', '17:00'],
      ]);
      expect(prefixes(r).slice(1)).toEqual([['p'], ['e']]);
    });

    it('인원 고르기는 옮길 크루가 없는 큰 반을 건너뛰고 다음 반끼리 고른다 — 손으로 나눈 9명 반이 있어도 6 · 5', () => {
      const people = [
        ...crew('m', 2, ['mon']),
        ...crew('s', 2, ['sat']),
        ...crew('b', 3, ['mon', 'sat']),
        ...crew('t', 4, ['tue']),
      ];
      const timed = [
        { id: 'A', title: 'A', days: [0], time: '20:00', zone: KST, memberCount: 0 },
        { id: 'B', title: 'B', days: [5], time: '10:00', zone: KST, memberCount: 0 },
      ];
      const base = run(people, { existing: timed, count: 2 });
      expect(sizes(base)).toEqual([6, 5]);
      const r = run(people, { existing: timed, count: 3, unscheduledExisting: [manual('큰반', crew('z', 9, []))] });
      expect(r.groups.map((g) => g.key)).toEqual(['existing-A', 'existing-B', 'existing-큰반']);
      expect(sizes(r)).toEqual([6, 5, 9]);
    });
  });

  describe('서부 · 동부 나누기 — 5명 이상인 시간대 묶음이 둘 이상이면 반을 따로', () => {
    it('미국 스터디 서부 5 · 동부 5 — 둘 다 되는 PT 19시 한 시각에 섞지 않고, 묶음마다 현지 20시 반을 만든다', () => {
      const r = run([...crew('p', 5, ['tue'], PT), ...crew('e', 5, ['tue'], ET)], { zones: [PT] });
      expect(r.unassigned).toHaveLength(0);
      expect(r.groups.map((g) => [g.days, g.time, g.zone])).toEqual([
        [[1], '20:00', PT],
        [[1], '17:00', PT],
      ]);
      expect(prefixes(r)).toEqual([['p'], ['e']]);
      expect(sizes(r)).toEqual([5, 5]);
    });

    it('모집 지역에 ET 가 있으면 동부 반은 ET 로 적는다', () => {
      const r = run([...crew('p', 5, ['tue'], PT), ...crew('e', 5, ['tue'], ET)], { zones: [PT, ET] });
      expect(r.groups.map((g) => [g.time, g.zone])).toEqual([
        ['20:00', PT],
        ['20:00', ET],
      ]);
      expect(prefixes(r)).toEqual([['p'], ['e']]);
    });

    it('한쪽이 5명 미만이면 나누지 않는다 — 동부 4명은 둘 다 되는 PT 19시(= ET 22시) 반에', () => {
      const r = run([...crew('p', 5, ['tue'], PT), ...crew('e', 4, ['tue'], ET)], { zones: [PT] });
      expect(r.groups.map((g) => [g.days, g.time, g.zone])).toEqual([[[1], '19:00', PT]]);
      expect(sizes(r)).toEqual([9]);
    });

    it('인원 고르기도 같은 묶음의 반끼리만 — 서부 7 · 동부 5 는 7 · 5 그대로', () => {
      const r = run([...crew('p', 7, ['tue'], PT), ...crew('e', 5, ['tue'], ET)], { zones: [PT] });
      expect(prefixes(r)).toEqual([['p'], ['e']]);
      expect(sizes(r)).toEqual([7, 5]);
    });

    it('오프셋이 1시간 안이면 한 묶음 — 겨울의 밴쿠버(UTC−7) · LA(UTC−8)는 나누지 않는다', () => {
      const r = run([...crew('l', 5, ['tue'], PT), ...crew('v', 5, ['tue'], VANCOUVER)], { zones: [PT] });
      expect(r.groups).toHaveLength(2);
      expect(prefixes(r).every((p) => p.length === 2)).toBe(true);
    });

    it('모집 지역에 없는 중부(CT)는 1시간 차이인 동부와 한 묶음 — 동부 반에 들어간다', () => {
      const r = run([...crew('p', 5, ['tue'], PT), ...crew('e', 4, ['tue'], ET), ...crew('c', 2, ['tue'], CT)], {
        zones: [PT, ET],
      });
      // 동부 묶음(중부 2 + 동부 4 = 6명)이 더 커서 먼저 고른다
      expect(r.groups.map((g) => g.zone)).toEqual([ET, PT]);
      expect(prefixes(r)).toEqual([['c', 'e'], ['p']]);
    });

    it('5명 미만인 다른 묶음은 나누지 않고 가까운 반에 — 서부 5 · 동부 5 · 한국 2', () => {
      const people = [...crew('p', 5, ['tue'], PT), ...crew('e', 5, ['tue'], ET), ...crew('k', 2, ['tue'])];
      const r = run(people, { zones: [PT, ET] });
      expect(r.groups).toHaveLength(2);
      expect(r.unassigned).toHaveLength(0);
      const placed = (prefix: string) => people.filter((c) => c.id.startsWith(prefix)).map((c) => r.placement[c.id]);
      expect(new Set(placed('p')).size).toBe(1);
      expect(new Set(placed('e')).size).toBe(1);
      expect(placed('p')[0]).not.toBe(placed('e')[0]);
      expect(placed('k').every(Boolean)).toBe(true);
    });

    it('다시 돌릴 때 — 서부 크루가 맞는 기존 반은 서부 반으로 보고, 동부 크루는 새 반으로', () => {
      const r = run([...crew('p', 5, ['tue'], PT), ...crew('e', 5, ['tue'], ET)], {
        zones: [PT],
        existing: [{ id: 'w', title: 'A반', days: [1], time: '20:00', zone: PT, memberCount: 0 }],
        takenTitles: ['기본반', 'A반'],
      });
      expect(r.groups.map((g) => [g.existingId ?? 'new', g.time])).toEqual([
        ['w', '20:00'],
        ['new', '17:00'],
      ]);
      expect(prefixes(r)).toEqual([['p'], ['e']]);
    });

    it('한국 크루만 맞는 기존 반은 큰 묶음이 맡지 않는다 — 명단 순서를 바꿔도 결과가 같고 서부 · 동부가 섞이지 않는다', () => {
      const k = crew('k', 4, ['tue']);
      const p = crew('p', 5, ['tue'], PT);
      const e = crew('e', 5, ['tue'], ET);
      const opts = {
        zones: [KST, PT, ET],
        existing: [{ id: 'x', title: 'A반', days: [1], time: '20:00', zone: KST, memberCount: 0 }],
        takenTitles: ['기본반', 'A반'],
      };
      const one = run([...k, ...p, ...e], opts);
      const two = run([...k, ...e, ...p], opts);
      expect(two.groups).toEqual(one.groups);
      expect(two.placement).toEqual(one.placement);
      for (const mixed of prefixes(one)) expect(mixed.includes('p') && mixed.includes('e')).toBe(false);
    });

    it('한국 크루만 든 반은 한국 시각으로 적는다 — 서부 · 동부 반을 맡기지 않는다', () => {
      const r = run([...crew('k', 4, ['sat']), ...crew('p', 5, ['tue'], PT), ...crew('e', 5, ['tue'], ET)], {
        zones: [KST, PT, ET],
        count: 3,
      });
      const korean = r.groups.find((g) => prefixes(r)[r.groups.indexOf(g)]!.includes('k'))!;
      expect([korean.days, korean.time, korean.zone]).toEqual([[5], '10:00', KST]);
      expect(prefixes(r).map((p) => p.join())).toEqual(expect.arrayContaining(['k', 'p', 'e']));
    });

    it('반 개수가 큰 묶음 수보다 적으면 나누지 않는다 — 서부 5 · 동부 5 를 1개로 하면 둘 다 맞는 PT 19시 한 반', () => {
      const people = [...crew('p', 5, ['tue'], PT), ...crew('e', 5, ['tue'], ET)];
      const r = run(people, { zones: [PT, ET], count: 1 });
      expect(r.groups.map((g) => [g.days, g.time, g.zone])).toEqual([[[1], '19:00', PT]]);
      expect(people.every((c) => fitsGroup(c, r.groups[0]!, now))).toBe(true);
    });

    it('모집 지역이 없으면 소수 시간대도 반 시간대 후보 — 한국 5 · 서부 3 · 동부 2 는 한국 반과 미국 반으로, 모두 시간이 맞는다', () => {
      const people = [...crew('k', 5, ['tue']), ...crew('p', 3, ['tue'], PT), ...crew('e', 2, ['tue'], ET)];
      const zones = groupZones(
        { mode: 'unset', zones: [] },
        people.map((c) => c.timeZone),
      );
      const r = run(people, { zones });
      expect(prefixes(r).map((p) => [...p].sort().join())).toEqual(['k', 'e,p']);
      expect(summarizeSuggestion(r, people, now).fitting).toBe(10);
    });

    it('외톨이 크루의 시간대가 후보에 들어도 반이 줄지 않는다 — 한국 10 · 런던 1 은 한국 반 둘, 런던 크루는 가까운 반에', () => {
      const people = [...crew('k', 10, ['mon']), ...crew('l', 1, ['mon'], 'Europe/London')];
      const zones = groupZones(
        { mode: 'unset', zones: [] },
        people.map((c) => c.timeZone),
      );
      expect(zones).toEqual([KST, 'Europe/London']);
      const r = run(people, { zones });
      expect(r.groups.map((g) => g.zone)).toEqual([KST, KST]);
      expect(sizes(r).sort()).toEqual([5, 6]);
    });

    it('떨어진 시간대 크루 한두 명이 묶음 경계를 옮기지 않는다 — 앵커리지 · 덴버가 끼어도 중부는 동부와 한 묶음', () => {
      const r = run(
        [
          ...crew('p', 5, ['tue'], PT),
          ...crew('e', 4, ['tue'], ET),
          ...crew('c', 2, ['tue'], CT),
          ...crew('a', 1, ['tue'], 'America/Anchorage'),
          ...crew('m', 1, ['tue'], 'America/Denver'),
        ],
        { zones: [PT, ET] },
      );
      const groups = prefixes(r).map((p) => [...p].sort().join());
      expect(groups).toContain('c,e');
      for (const g of groups) expect(g.includes('p') && g.includes('e')).toBe(false);
    });
  });
});

describe('반 개수마다 편성안 — suggestGroupsByCount · recommendedPlan', () => {
  // 월 6 · 수 4 · 토 3 — 자동은 5명 미만 반을 합쳐 한 반(13명 중 6명만 맞음)
  const mixed = [...crew('m', 6, ['mon']), ...crew('w', 4, ['wed']), ...crew('s', 3, ['sat'])];
  const byCount = (people: SuggestCrew[], opts: Partial<Parameters<typeof suggestGroupsByCount>[0]> = {}) =>
    suggestGroupsByCount({ crew: people, zones: [KST], existing: [], takenTitles: ['기본반'], now, ...opts });

  it('자동과 고를 수 있는 개수마다 편성안을 만들고, 따로 부른 suggestGroups 와 결과가 같다', () => {
    const { plans, min, max } = byCount(mixed);
    expect([min, max]).toEqual([1, 10]);
    expect(plans.map((p) => p.count)).toEqual(['auto', 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (const p of plans) {
      const direct = suggestGroups({
        crew: mixed,
        zones: [KST],
        existing: [],
        takenTitles: ['기본반'],
        count: p.count,
        now,
      });
      expect(p.suggestion).toEqual(direct);
    }
    // 다른 크루가 있는 기존 반 — 개수마다 따로 부른 결과와 같다
    const existing = [{ id: 'g1', title: 'A반', days: [0], time: '20:00', zone: KST, memberCount: 6 }];
    const people = [...crew('m', 4, ['mon']), ...crew('s', 1, ['sat'])];
    for (const p of byCount(people, { existing, takenTitles: ['기본반', 'A반'] }).plans) {
      expect(p.suggestion).toEqual(
        suggestGroups({ crew: people, zones: [KST], existing, takenTitles: ['기본반', 'A반'], count: p.count, now }),
      );
    }
    expect(
      plans.map((p) => [p.count, p.summary.groupCount, p.summary.fitting, p.summary.smallSizes]).slice(0, 4),
    ).toEqual([
      ['auto', 1, 6, []],
      [1, 1, 6, []],
      [2, 2, 10, [4]],
      [3, 3, 13, [3, 4]],
    ]);
    // 반 · 크루가 같은 편성안은 앞의 개수를 가리킨다
    expect(plans.find((p) => p.count === 1)?.sameAs).toBe('auto');
  });

  it('추천 편성안 — 5명 미만 반이 4명 반 하나까지인 안 중 시간이 맞는 크루가 가장 많은 안', () => {
    const rec = (people: SuggestCrew[]) => {
      const p = recommendedPlan(byCount(people).plans);
      return [p.count, p.summary.fitting, p.summary.smallSizes];
    };
    // 월 4 · 화 5 — 자동(한 반, 9명 중 5명)보다 4명 반 하나인 2개(9명 모두)
    expect(rec([...crew('m', 4, ['mon']), ...crew('t', 5, ['tue'])])).toEqual([2, 9, [4]]);
    // 월 6 · 수 4 · 토 3 — 3개(13명 모두)는 3명 반이 있어 추천하지 않는다
    expect(rec(mixed)).toEqual([2, 10, [4]]);
    // 월 6 · 토 6 · 화 4 · 목 4 — 4개(20명 모두)는 4명 반이 둘이라 3개
    const people = [
      ...crew('m', 6, ['mon']),
      ...crew('s', 6, ['sat']),
      ...crew('t', 4, ['tue']),
      ...crew('h', 4, ['thu']),
    ];
    expect(rec(people)).toEqual([3, 16, []]);
    // 이미 모두 맞으면 자동
    expect(rec([...crew('m', 6, ['mon']), ...crew('s', 6, ['sat'])])).toEqual(['auto', 12, []]);
    // 평일마다 2명 — 추천할 수 있는 안 중 더 맞는 안이 없어 자동
    expect(rec(['mon', 'tue', 'wed', 'thu', 'fri'].flatMap((d) => crew(d, 2, [d])))[0]).toBe('auto');
  });

  // 요약만 있는 편성안 — 추천 · 표 규칙은 요약만 본다
  const plan = (
    count: number | 'auto',
    fitting: number,
    smallSizes: number[],
    sameAs?: number | 'auto',
  ): CountPlan => ({
    count,
    sameAs,
    suggestion: undefined as unknown as GroupSuggestion,
    summary: { groupCount: smallSizes.length + 1, fitting, withDays: 20, smallSizes },
  });
  const counts = (list: CountPlan[]) => list.map((p) => p.count);

  it('추천 순서 — 추천할 수 있는 안끼리는 시간 맞음 → 5명 미만 반이 적은 안 → 앞', () => {
    // 4명 반 둘(2개 초과) · 3명 반(4명 미만)은 시간이 더 맞아도 후보가 아니다
    expect(recommendedPlan([plan('auto', 12, []), plan(3, 18, [4, 4]), plan(4, 19, [3]), plan(5, 14, [4])]).count).toBe(
      5,
    );
    // 시간 맞음이 같으면 5명 미만 반이 적은 안, 그것도 같으면 앞
    expect(recommendedPlan([plan('auto', 12, [4]), plan(3, 12, [])]).count).toBe(3);
    expect(recommendedPlan([plan('auto', 12, []), plan(3, 12, [])]).count).toBe('auto');
    // 같은 편성안(sameAs)은 후보로 세지 않는다
    expect(recommendedPlan([plan('auto', 12, []), plan(2, 20, [], 'auto')]).count).toBe('auto');
  });

  it('추천할 수 있는 안이 없으면 안 맞는 크루 + 모자란 인원이 가장 적은 안 → 5명 미만 반이 적은 안 → 앞', () => {
    // stage 스터디 모양 — 모자란 인원만 보면 9 · 2(2명 맞음, 1 + 3 … 합 7)지만 3개(합 5)
    expect(recommendedPlan([plan('auto', 2, [2]), plan(3, 5, [1]), plan(4, 6, [1, 2, 3])]).count).toBe(3);
    // 5명 미만 반 수만 보면 1명 반 하나(5명 맞음)지만 4 · 4(8명 맞음)
    expect(recommendedPlan([plan('auto', 8, [4, 4]), plan(3, 5, [1])]).count).toBe('auto');
    // 합이 같으면 5명 미만 반이 적은 안, 그것도 같으면 앞
    expect(recommendedPlan([plan('auto', 10, [3, 3]), plan(3, 9, [2])]).count).toBe(3);
    expect(recommendedPlan([plan('auto', 10, [3]), plan(3, 11, [2])]).count).toBe('auto');
    expect(meetsRecommendLimits(plan(3, 5, [1]))).toBe(false);
    expect(meetsRecommendLimits(plan(3, 5, [4]))).toBe(true);
  });

  it('표는 지금 개수 · 추천 개수를 밀려도 남긴다', () => {
    const plans = [plan('auto', 12, []), plan(3, 16, []), plan(4, 20, [4, 4]), plan(5, 16, [4])];
    expect(counts(comparableGroupCounts(plans, 'auto'))).toEqual(['auto', 3, 4]);
    // 5개는 3개에 밀리지만 추천 개수로 넘기면 남는다
    expect(counts(comparableGroupCounts(plans, 'auto', 5))).toEqual(['auto', 3, 4, 5]);
    expect(counts(comparableGroupCounts(plans, 5, 3))).toEqual([3, 4, 5]);
  });

  it('고친 뒤 추천 줄 — 지금 안이 추천 안이었으면 같던 첫 개수가 잇고, 없으면 없다', () => {
    const plans = [plan('auto', 12, []), plan(2, 12, [], 'auto'), plan(3, 16, [])];
    expect(recommendedAfterEdit(plans, 'auto', 'auto')).toBe(2);
    expect(recommendedAfterEdit(plans, 3, 3)).toBeUndefined();
    // 지금 안이 추천 안이 아니면 추천 줄은 그대로
    expect(recommendedAfterEdit(plans, 3, 'auto')).toBe(3);
    expect(recommendedAfterEdit(plans, 'auto', 2)).toBe('auto');
  });

  it('실제 명단 — 크루 1명인 기존 반 둘, 편성 대상이 들지 않는 기존 반은 5명 미만 반에 세지 않는다', () => {
    // 크루 1명인 기존 반 둘(화 · 수). 자동은 월요일 크루 2명을 화요일 반에 몰아넣는다(3명, 아무도 안 맞음).
    // 크루가 들지 않는 1명 반을 세면 자동([1, 3])이 3개([1, 1, 2])보다 앞섰다 — 이제 3개(새 월요일 반, 모두 맞음)
    const ex = (id: string, day: number) => ({ id, title: id, days: [day], time: '20:00', zone: KST, memberCount: 1 });
    const { plans } = byCount(crew('m', 2, ['mon']), {
      existing: [ex('A반', 2), ex('B반', 3)],
      takenTitles: ['기본반', 'A반', 'B반'],
    });
    expect(
      plans.filter((p) => p.sameAs === undefined).map((p) => [p.count, p.summary.fitting, p.summary.smallSizes]),
    ).toEqual([
      ['auto', 0, [3]],
      [3, 2, [2]],
      [4, 2, [1, 1]],
    ]);
    expect(recommendedPlan(plans).count).toBe(3);
  });

  it('요약은 적용하면 남는 반으로 센다 — 시각이 정해진 기존 반은 늘, 요일 없는 크루는 분모에서 뺀다', () => {
    // A반(3명)은 남는 반으로 세지만, 편성 대상이 들지 않아 5명 미만 반에는 세지 않는다
    const people = [...crew('k', 6, ['tue']), ...crew('z', 2, [])];
    const r = run(people, {
      existing: [{ id: 'x', title: 'A반', days: [3], time: '20:00', zone: KST, memberCount: 3 }],
      takenTitles: ['기본반', 'A반'],
    });
    const summary = summarizeSuggestion(r, people, now);
    expect(summary.withDays).toBe(6);
    expect(summary.fitting).toBe(6);
    expect(summary.groupCount).toBe(2);
    expect(summary.smallSizes).toEqual([]);
    expect(remainingGroupSizes(r).map((x) => x.size)).toEqual([3, 6]);
  });

  it('반 개수 표 — 지금 개수와 다른 개수에 밀리지 않는 개수만, 같은 편성안은 앞의 개수 한 줄', () => {
    // 월 6 · 토 6 · 화 4 · 목 4 — 자동은 같은 시각의 반 넷(20명 중 12명), 3개는 16명 · 5명 미만 없음, 4개는 20명 · 5명 미만 둘
    const people = [
      ...crew('m', 6, ['mon']),
      ...crew('s', 6, ['sat']),
      ...crew('t', 4, ['tue']),
      ...crew('h', 4, ['thu']),
    ];
    const { plans } = byCount(people);
    const rows = (current: number | 'auto') =>
      comparableGroupCounts(plans, current).map((p) => [p.count, p.summary.fitting, p.summary.smallSizes.length]);
    expect(rows('auto')).toEqual([
      ['auto', 12, 0],
      [3, 16, 0],
      [4, 20, 2],
    ]);
    // 지금 개수는 밀려도 남는다 — 1개(12명 중 … 맞음)를 골랐으면 그 줄과 밀리지 않는 줄
    const one = comparableGroupCounts(plans, 1);
    expect(one[0]!.count).toBe(1);
    expect(one.slice(1).map((p) => p.count)).toEqual([3, 4]);
    // 같은 편성안을 고른 개수는 앞의 개수 줄로 선다
    const same = plans.find((p) => p.sameAs !== undefined)!;
    expect(comparableGroupCounts(plans, same.count).map((p) => p.count)).toContain(same.sameAs);
  });

  it('고친 안을 지금 줄로 넣으면 고치기 전 안과 같던 개수가 따로 선다 — 월 5 · 토 5', () => {
    const people = [...crew('m', 5, ['mon']), ...crew('s', 5, ['sat'])];
    const { plans } = byCount(people);
    expect(plans.find((p) => p.count === 2)?.sameAs).toBe('auto');
    // 자동 안에서 월요일 크루 한 명을 배정 안 함으로 — 9 / 10명
    const auto = plans[0]!.suggestion;
    const placement = { ...auto.placement };
    delete placement[people[0]!.id];
    const edited = { ...auto, placement };
    const summary = summarizeSuggestion(edited, people, now);
    expect(summary.fitting).toBe(9);
    const rows = comparableGroupCounts(withEditedPlan(plans, 'auto', edited, summary), 'auto');
    // 2개(10명 · 5명 미만 없음)가 따로 서고, 그 2개에 밀리는 개수는 빠진다
    expect(rows.map((p) => [p.count, p.summary.fitting])).toEqual([
      ['auto', 9],
      [2, 10],
    ]);
    // 같던 개수가 여럿이면 첫 개수만 서고 나머지는 그 개수를 가리킨다
    const merged = withEditedPlan(
      plans.map((p) => (p.count === 3 ? { ...p, sameAs: 'auto' as const } : p)),
      'auto',
      edited,
      summary,
    );
    expect(merged.find((p) => p.count === 2)?.sameAs).toBeUndefined();
    expect(merged.find((p) => p.count === 3)?.sameAs).toBe(2);
  });

  it('남는 반과 인원 — 기존 반은 크루가 없어도 남고 기존 크루까지 센다, 크루 없는 새 반은 빠진다', () => {
    const r = run([...crew('k', 6, ['tue'])], {
      existing: [{ id: 'x', title: 'A반', days: [3], time: '20:00', zone: KST, memberCount: 3 }],
      takenTitles: ['기본반', 'A반'],
      count: 3,
    });
    const created = r.groups.filter((g) => !g.existingId);
    expect(created).toHaveLength(2);
    // 새 반 둘의 크루를 첫 새 반으로 모은다 — 둘째 새 반은 크루가 없어 만들지 않는다
    const merged = {
      ...r,
      placement: Object.fromEntries(Object.keys(r.placement).map((id) => [id, created[0]!.key])),
    };
    expect(remainingGroupSizes(merged).map((x) => [x.group.existingId ?? x.group.key, x.size])).toEqual([
      ['x', 3],
      [created[0]!.key, 6],
    ]);
  });

  it('반 개수 범위 — 기존 반 수 ~ 권장 개수와 min(10, 인원) 중 큰 수', () => {
    expect(groupCountRange({ recommended: 2, population: 13 }, 0)).toEqual({ min: 1, max: 10 });
    expect(groupCountRange({ recommended: 30, population: 150 }, 2)).toEqual({ min: 2, max: 30 });
    expect(groupCountRange({ recommended: 1, population: 2 }, 3)).toEqual({ min: 3, max: 3 });
  });
});
