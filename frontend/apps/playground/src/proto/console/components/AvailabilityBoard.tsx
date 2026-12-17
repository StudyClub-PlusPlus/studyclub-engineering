'use client';

import { useId, useMemo, useState } from 'react';

import { zoneSymbol } from '@core/lib/schedule-timezone';
import { useDisplayTimeZone } from '@core/lib/use-display-timezone';
import { Button, FilterChip, HeatGrid, HelpPopover, Switch, type HeatGridCell } from '@studyclub/ui';
import {
  AVAILABILITY_ASSUMPTION,
  NIGHT_END_HOUR,
  WEEKDAY_KEYS,
  WORKDAY_EVENING_WINDOW,
  WEEKDAY_LABELS_KO,
  availabilityOverlap,
  bestSlots,
  hourRangeText,
  type AvailabilityPerson,
} from '@studyclub/utils';
import { ArrowDown, ChevronDown } from 'lucide-react';

/** 고른 시각 — 칸 하나면 `hour` 만, 「가장 많이 되는 시간」 구간이면 `endHour` 까지 */
export type AvailabilityPick = { day: number; hour: number; endHour?: number; baseZone: string; ids: string[] };

// 시각을 줄(모두 적는다), 요일을 열로 둔다. 기준 시간대 0 ~ 6시는 스터디를 열지 않는 시각이라 처음엔 숨긴다
const ALL_HOURS = Array.from({ length: 24 }, (_, h) => h);
const DAY_HOURS = ALL_HOURS.filter((h) => h >= NIGHT_END_HOUR);
const COLS = WEEKDAY_KEYS.map((k) => ({ key: k, label: WEEKDAY_LABELS_KO[k] }));
const BEST_LIMIT = 3;

/** 『월 21시 KST』 · 『일 7~24시 KST』 */
export function pickLabel(p: { day: number; hour: number; endHour?: number; baseZone: string }): string {
  const hours = hourRangeText(p.hour, p.endHour);
  return `${WEEKDAY_LABELS_KO[WEEKDAY_KEYS[p.day]!]} ${hours}시 ${zoneSymbol(p.baseZone)}`;
}

/**
 * 참여 가능 시간 — 크루가 고른 요일을 기준 시간대의 시각 × 요일 칸에 겹쳐 센다.
 * 맨 위에 「가장 많이 되는 시간」을 먼저 보이고, 칸에 올리면 그 시각에 되는 크루 닉네임을,
 * 칸이나 추천 시간을 고르면 그 크루 id 를 올려 보낸다 — 명단이 그 사람들로 걸러진다.
 */
export function AvailabilityBoard({
  people,
  pick,
  onPick,
  rosterId,
}: {
  people: (AvailabilityPerson<string> & { name: string })[];
  pick: AvailabilityPick | null;
  onPick: (pick: AvailabilityPick | null) => void;
  /** 「명단에서 보기」가 스크롤해 갈 명단 영역의 id */
  rosterId: string;
}) {
  // 기준 시간대 = 백오피스 표시 시간대(지금은 운영자 프로필, 없으면 서울 · 헤더 시간대가 생기면 그것). 표에 따로 고르는 칸을 두지 않는다
  const baseZone = useDisplayTimeZone();
  const [excludeNight, setExcludeNight] = useState(true);
  const [showNightRows, setShowNightRows] = useState(false);
  // 처음엔 표를 접어 둔다(간단히 보기) — 「가장 많이 되는 시간」과 고른 시각 줄은 접어도 남는다
  const [gridOpen, setGridOpen] = useState(false);
  const gridId = useId();
  const hours = showNightRows ? ALL_HOURS : DAY_HOURS;
  const overlap = useMemo(
    // 직장인 가정 — 고른 평일은 크루 현지 17 ~ 24시, 고른 주말은 하루 전체. 반 편성안(ST-046)과 같은 판정이다
    () => availabilityOverlap(people, { baseZone, excludeNight, window: WORKDAY_EVENING_WINDOW }),
    [people, baseZone, excludeNight],
  );
  const best = useMemo(() => bestSlots(overlap, { hours, limit: BEST_LIMIT }), [overlap, hours]);
  const names = useMemo(() => new Map(people.map((p) => [p.id, p.name])), [people]);
  const cellAt = (hour: number, day: number) => overlap.cells[day]![hour]!;
  const pickRow = pick && pick.baseZone === baseZone ? hours.indexOf(pick.hour) : -1;
  const selected = pick && pickRow >= 0 ? { row: pickRow, col: pick.day } : null;
  // 진하기의 기준은 보이는 줄의 최대 인원
  const max = Math.max(0, ...hours.flatMap((h) => WEEKDAY_KEYS.map((_, d) => cellAt(h, d).ids.length)));

  function describe(hour: number, day: number): string {
    const cell = cellAt(hour, day);
    const head = `${WEEKDAY_LABELS_KO[WEEKDAY_KEYS[day]!]} ${hour}시 ${zoneSymbol(baseZone)} · ${cell.ids.length}명`;
    // 뉴욕 · 토론토처럼 표기가 같은 시간대는 한 번에 센다 — 「ET 3 · ET 2」로 나뉘어 보이지 않게
    const bySymbol = new Map<string, number>();
    for (const [z, n] of Object.entries(cell.byZone)) {
      const symbol = zoneSymbol(z);
      bySymbol.set(symbol, (bySymbol.get(symbol) ?? 0) + n);
    }
    const parts = [...bySymbol].sort((a, b) => b[1] - a[1]).map(([symbol, n]) => `${symbol} ${n}`);
    return parts.length > 1 ? `${head} (${parts.join(' · ')})` : head;
  }

  function who(hour: number, day: number): string {
    const ids = cellAt(hour, day).ids;
    return ids.length > 0 ? ids.map((id) => names.get(id) ?? id).join(', ') : '이 시각에 되는 크루가 없습니다';
  }

  function select(cell: HeatGridCell | null) {
    if (!cell) return onPick(null);
    const hour = hours[cell.row]!;
    onPick({ day: cell.col, hour, baseZone, ids: cellAt(hour, cell.col).ids });
  }

  // 새벽 빼기 · 줄 보기를 바꾸면 고른 칸의 사람이 달라질 수 있다 — 고른 칸은 푼다
  function change<T>(set: (v: T) => void) {
    return (v: T) => {
      set(v);
      onPick(null);
    };
  }

  function showRoster() {
    document.getElementById(rosterId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <section data-anno='class:3' className='card flex flex-col gap-3 px-4 py-4'>
      <div className='flex flex-wrap items-center gap-x-3 gap-y-2'>
        <h2 className='flex items-center gap-1.5 type-title-md'>
          참여 가능 시간
          <span data-anno='class:3-1' className='tnum type-label-lg text-fg-muted'>
            {overlap.counted}명
          </span>
          <span data-anno='class:3-2' className='type-label-sm font-normal text-fg-muted'>
            {zoneSymbol(baseZone)} 기준
          </span>
          <span data-anno='class:3-5'>
            <HelpPopover label='참여 가능 시간 설명'>
              {AVAILABILITY_ASSUMPTION} 이 시간을 기준 시간대의 요일 · 시각으로 옮겨 셉니다. 기준은 백오피스 표시
              시간대입니다. 프로필 시간대가 없는 크루는 한국 시간으로 봅니다. 북미 서머타임은 이번 주 날짜로 계산합니다.
              「크루 새벽 빼기」는 크루 현지 0~{NIGHT_END_HOUR}시를 세지 않고, 「0~6시 줄 보기」는 기준 시간대의 0~6시
              줄을 펼칩니다.
            </HelpPopover>
          </span>
        </h2>
        <div className='ml-auto flex flex-wrap items-center gap-3'>
          <span data-anno='class:3-3'>
            <Switch label='크루 새벽 빼기' checked={excludeNight} onCheckedChange={change(setExcludeNight)} />
          </span>
          <span data-anno='class:3-6'>
            <Switch label='0~6시 줄 보기' checked={showNightRows} onCheckedChange={change(setShowNightRows)} />
          </span>
        </div>
      </div>
      <div className='flex flex-wrap items-center gap-2'>
        {best.length > 0 && (
          <div data-anno='class:3-7' className='flex flex-wrap items-center gap-2'>
            <span className='type-label-lg text-fg-secondary'>가장 많이 되는 시간</span>
            {best.map((b) => {
              const label = pickLabel({ day: b.day, hour: b.startHour, endHour: b.endHour, baseZone });
              const on =
                pick?.baseZone === baseZone &&
                pick.day === b.day &&
                pick.hour === b.startHour &&
                pick.endHour === b.endHour;
              return (
                <FilterChip
                  key={b.day}
                  selected={on}
                  onClick={() =>
                    onPick(on ? null : { day: b.day, hour: b.startHour, endHour: b.endHour, baseZone, ids: b.ids })
                  }
                >
                  {label} · <span className='tnum'>{b.ids.length}명</span>
                </FilterChip>
              );
            })}
          </div>
        )}
        <span data-anno='class:3-9' className='ml-auto'>
          <Button
            variant='tertiary'
            size='sm'
            aria-expanded={gridOpen}
            aria-controls={gridId}
            trailingIcon={
              <ChevronDown
                aria-hidden
                className={gridOpen ? 'rotate-180 transition-transform' : 'transition-transform'}
              />
            }
            onClick={() => setGridOpen((o) => !o)}
          >
            {gridOpen ? '표 접기' : '표 펼치기'}
          </Button>
        </span>
      </div>
      <div id={gridId} hidden={!gridOpen} data-anno='class:3-4'>
        <HeatGrid
          aria-label={`참여 가능 인원 · 시각 × 요일 (${zoneSymbol(baseZone)})`}
          rows={hours.map((h) => ({ key: String(h), label: String(h) }))}
          columns={COLS}
          value={(r, d) => cellAt(hours[r]!, d).ids.length}
          max={max}
          unit='명'
          showValues
          describe={(r, d) => describe(hours[r]!, d)}
          tooltip={(r, d) => who(hours[r]!, d)}
          selected={selected}
          onSelect={select}
          hint='칸을 누르면 그 시각에 되는 크루만 명단에 남습니다.'
        />
      </div>
      {pick && pick.baseZone === baseZone && (
        <div data-anno='class:3-8' className='flex flex-wrap items-center gap-2 border-t border-border pt-3'>
          <span className='type-body-sm text-fg'>
            {pickLabel(pick)}에 되는 크루 <span className='tnum font-semibold'>{pick.ids.length}명</span>
          </span>
          <Button variant='tertiary' size='sm' trailingIcon={<ArrowDown aria-hidden />} onClick={showRoster}>
            명단에서 보기
          </Button>
        </div>
      )}
    </section>
  );
}
