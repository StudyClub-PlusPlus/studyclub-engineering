'use client';

// 반 편성안의 반 개수 견주기 (ST-046) — 먼저 편성안을 고르고(2-3), 고치는 화면에서 반 개수를 견준다(2-4)
import { useId } from 'react';

import { zoneSymbol } from '@core/lib/schedule-timezone';
import { Button, Radio } from '@studyclub/ui';
import {
  MIN_GROUP_SIZE,
  WEEKDAY_KEYS,
  WEEKDAY_LABELS_KO,
  betterGroupCounts,
  comparableGroupCounts,
  remainingGroupSizes,
  type CountPlan,
  type DraftGroup,
  type SuggestionSummary,
} from '@studyclub/utils';

const dayLabel = (day: number) => WEEKDAY_LABELS_KO[WEEKDAY_KEYS[day]!];

/** 「월 20:00 KST」 */
const slotShort = (g: Pick<DraftGroup, 'days' | 'time' | 'zone'>) =>
  `${g.days.map(dayLabel).join(' · ')} ${g.time} ${zoneSymbol(g.zone)}`;

/** 「20명 중 16명 시간 맞음」 · 「20명 모두 시간 맞음」 — 요일을 고르지 않은 크루는 세지 않는다 */
export function fitText(s: SuggestionSummary, total: number) {
  if (s.withDays === 0) return '요일 고른 크루 없음';
  const base = s.withDays < total ? `요일 고른 ${s.withDays}명` : `${s.withDays}명`;
  return s.fitting === s.withDays ? `${base} 모두 시간 맞음` : `${base} 중 ${s.fitting}명 시간 맞음`;
}

/** 「5명 미만 반 없음」 · 「5명 미만 반 2개 (4명 · 4명)」 */
function smallText(s: SuggestionSummary) {
  if (s.smallSizes.length === 0) return `${MIN_GROUP_SIZE}명 미만 반 없음`;
  return `${MIN_GROUP_SIZE}명 미만 반 ${s.smallSizes.length}개 (${s.smallSizes.map((n) => `${n}명`).join(' · ')})`;
}

/** 「자동 (4개)」 · 「3개」 */
export const countLabel = (p: CountPlan) => (p.count === 'auto' ? `자동 (${p.summary.groupCount}개)` : `${p.count}개`);

/** 편성안을 먼저 고를지 — 자동보다 시간 맞는 크루가 많은 개수가 있을 때만 */
export const hasBetterCounts = (plans: readonly CountPlan[]) => betterGroupCounts(plans, 'auto').length > 0;

/** 「월 20:00 KST 6명 · 토 10:00 KST 7명 …」 — 넷까지 */
const slotsText = (p: CountPlan) => {
  const groups = remainingGroupSizes(p.suggestion);
  return (
    groups
      .slice(0, 4)
      .map((x) => `${slotShort(x.group)} ${x.size}명`)
      .join(' · ') + (groups.length > 4 ? ` 외 ${groups.length - 4}개` : '')
  );
};

/** (2-3) 편성안 고르기 — 자동과, 자동보다 시간 맞는 크루가 많은 개수(많아야 둘) */
export function PlanPicker({
  plans,
  value,
  onChange,
  total,
}: {
  plans: CountPlan[];
  value: number | 'auto';
  onChange: (count: number | 'auto') => void;
  total: number;
}) {
  const candidates = [plans[0]!, ...betterGroupCounts(plans, 'auto')];
  return (
    <fieldset data-anno='suggest:2-3' className='flex flex-col gap-3'>
      <legend className='mb-2 type-label-lg'>시작할 편성안</legend>
      {candidates.map((p) => (
        <Radio
          key={String(p.count)}
          name='suggest-plan'
          value={String(p.count)}
          checked={p.count === value}
          onChange={() => onChange(p.count)}
          label={countLabel(p)}
          description={
            <>
              <span className='tnum block'>
                {fitText(p.summary, total)} · {smallText(p.summary)}
              </span>
              <span className='tnum block'>{slotsText(p)}</span>
            </>
          }
        />
      ))}
      <p className='type-body-sm text-fg-muted'>다른 반 개수는 다음 화면의 반 개수 칸에서 고를 수 있습니다.</p>
    </fieldset>
  );
}

/** 반별 인원 「6 · 5 · 4」 — 단위를 붙이면 숫자마다 붙는다(「6명 · 5명 … 외 2개」) */
const sizesText = (p: CountPlan, unit = '') => {
  const sizes = remainingGroupSizes(p.suggestion)
    .map((x) => x.size)
    .sort((a, b) => b - a);
  return (
    sizes
      .slice(0, 7)
      .map((n) => `${n}${unit}`)
      .join(' · ') + (sizes.length > 7 ? ` 외 ${sizes.length - 7}개` : '')
  );
};
const smallCell = (p: CountPlan) =>
  p.summary.smallSizes.length === 0
    ? '없음'
    : `${p.summary.smallSizes.length}개 (${p.summary.smallSizes.join(' · ')}명)`;

/** (2-4) 반 개수 비교 — 지금 개수와 밀리지 않는 개수. 지금 개수만 남으면 그리지 않는다 */
export function CompareTable({
  plans,
  current,
  edited,
  onPick,
  disabled = false,
}: {
  plans: CountPlan[];
  current: number | 'auto';
  edited: boolean;
  onPick: (count: number | 'auto') => void;
  /** 명단을 다시 받는 동안 — 「이 안으로」를 잠근다 */
  disabled?: boolean;
}) {
  const id = useId();
  const cur = plans.find((p) => p.count === current);
  const rows = comparableGroupCounts(plans, current);
  if (!cur || rows.length <= 1) return null;
  const curRef = cur.sameAs ?? cur.count;
  const label = (p: CountPlan) => (p.count === curRef ? countLabel(cur) : countLabel(p));
  const action = (p: CountPlan) =>
    p.count === curRef ? (
      <span className='type-label-sm text-fg-muted'>지금 안</span>
    ) : (
      <Button
        variant='secondary'
        size='sm'
        disabled={disabled}
        aria-describedby={edited ? `${id}-note` : undefined}
        onClick={() => onPick(p.count)}
      >
        이 안으로<span className='sr-only'> · {label(p)}</span>
      </Button>
    );
  return (
    <section data-anno='suggest:2-4' aria-labelledby={`${id}-title`}>
      <div className='flex flex-wrap items-baseline justify-between gap-x-3'>
        <h3 id={`${id}-title`} className='type-label-lg'>
          반 개수 비교
        </h3>
        <span className='type-label-sm text-fg-muted'>다른 개수보다 나은 점이 없는 개수는 뺌</span>
      </div>
      <table aria-labelledby={`${id}-title`} className='bo-table mt-1 hidden w-full sm:table'>
        <thead>
          <tr>
            <th scope='col'>반 개수</th>
            <th scope='col'>시간 맞음</th>
            <th scope='col'>{MIN_GROUP_SIZE}명 미만 반</th>
            <th scope='col'>반별 인원</th>
            <th scope='col'>
              <span className='sr-only'>고르기</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={String(p.count)}>
              <th scope='row' className='text-left'>
                {label(p)}
              </th>
              <td className='tnum'>
                {p.summary.fitting} / {p.summary.withDays}명
              </td>
              <td className='tnum'>{smallCell(p)}</td>
              <td className='tnum'>{sizesText(p)}</td>
              <td className='text-right'>{action(p)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className='mt-1 divide-y divide-border sm:hidden'>
        {rows.map((p) => (
          <li key={String(p.count)} className='flex flex-col gap-0.5 py-2'>
            <div className='flex items-center justify-between gap-3'>
              <span className='type-label-lg'>{label(p)}</span>
              {action(p)}
            </div>
            <span className='tnum type-body-sm text-fg-secondary'>
              시간 맞음 {p.summary.fitting} / {p.summary.withDays}명 · {MIN_GROUP_SIZE}명 미만 반 {smallCell(p)}
            </span>
            <span className='tnum type-body-sm text-fg-muted'>반별 {sizesText(p, '명')}</span>
          </li>
        ))}
      </ul>
      {edited && (
        <p id={`${id}-note`} className='mt-2 type-body-sm text-fg-muted'>
          개수를 바꾸면 고친 내용은 버려집니다.
        </p>
      )}
    </section>
  );
}
