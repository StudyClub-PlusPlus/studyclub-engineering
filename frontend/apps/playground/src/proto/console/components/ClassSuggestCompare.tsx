'use client';

// 반 편성안의 반 개수 표 (ST-046) — 추천 안을 골라 둔 채 열고, 다른 개수와 견주어 바꾼다(2-1)
import { useId, type ReactNode } from 'react';

import { Badge, Button } from '@studyclub/ui';
import {
  MIN_GROUP_SIZE,
  comparableGroupCounts,
  remainingGroupSizes,
  type CountPlan,
  type SuggestionSummary,
} from '@studyclub/utils';

/** 「20명 중 16명 시간 맞음」 · 「20명 모두 시간 맞음」 — 요일을 고르지 않은 크루는 세지 않는다 */
export function fitText(s: SuggestionSummary, total: number) {
  if (s.withDays === 0) return '요일 고른 크루 없음';
  const base = s.withDays < total ? `요일 고른 ${s.withDays}명` : `${s.withDays}명`;
  return s.fitting === s.withDays ? `${base} 모두 시간 맞음` : `${base} 중 ${s.fitting}명 시간 맞음`;
}

/** 「3개」 — 자동 편성안은 적용하면 남는 반 수로 */
export const countLabel = (p: CountPlan) => `${p.count === 'auto' ? p.summary.groupCount : p.count}개`;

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

/**
 * (2-1) 반 개수 — 지금 안 · 추천 안과, 다른 개수에 밀리지 않는 개수를 표로 견준다. 추천 안에 「추천」.
 * `help` 는 제목 옆 「?」, `picker` 는 표에 없는 개수를 고르는 칸(2-3)
 */
export function CompareTable({
  plans,
  current,
  recommended,
  edited,
  onPick,
  disabled = false,
  help,
  picker,
}: {
  plans: CountPlan[];
  current: number | 'auto';
  /** 추천 안이 선 줄의 개수 — 고친 뒤에는 `recommendedAfterEdit`, 없으면 추천 줄이 없다 */
  recommended?: number | 'auto';
  edited: boolean;
  onPick: (count: number | 'auto') => void;
  /** 명단을 다시 받는 동안 — 「이 안으로」를 잠근다 */
  disabled?: boolean;
  help?: ReactNode;
  picker?: ReactNode;
}) {
  const id = useId();
  const cur = plans.find((p) => p.count === current);
  if (!cur) return null;
  const rows = comparableGroupCounts(plans, current, recommended);
  const curRef = cur.sameAs ?? cur.count;
  const isCurrent = (p: CountPlan) => p.count === curRef;
  const isRecommended = (p: CountPlan) => recommended !== undefined && p.count === recommended;
  const label = (p: CountPlan) => (
    <>
      {countLabel(isCurrent(p) ? cur : p)}
      {isRecommended(p) && (
        <span className='ml-1.5 align-middle'>
          <Badge tone='neutral'>추천</Badge>
        </span>
      )}
    </>
  );
  const action = (p: CountPlan) =>
    isCurrent(p) ? (
      <span className='type-label-sm text-fg-muted'>지금 안</span>
    ) : (
      <Button
        variant='secondary'
        size='sm'
        disabled={disabled}
        aria-describedby={edited ? `${id}-note` : undefined}
        onClick={() => onPick(p.count)}
      >
        이 안으로<span className='sr-only'> · {countLabel(p)}</span>
      </Button>
    );
  return (
    <section data-anno='suggest:2-1' aria-labelledby={`${id}-title`} className='flex flex-col gap-1'>
      <div className='flex flex-wrap items-center justify-between gap-x-3 gap-y-2'>
        <div className='flex items-center gap-1.5'>
          <h3 id={`${id}-title`} className='type-label-lg'>
            반 개수
          </h3>
          {help}
        </div>
        {picker}
      </div>
      <table aria-labelledby={`${id}-title`} className='bo-table hidden w-full sm:table'>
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
            <tr key={String(p.count)} aria-current={isCurrent(p) ? 'true' : undefined}>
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
      <ul className='divide-y divide-border sm:hidden'>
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
      {rows.length > 1 && (
        <p className='type-body-sm text-fg-muted'>
          지금 안 · 추천 안 말고는 다른 개수보다 나은 점이 있는 개수만 보입니다.
        </p>
      )}
      {edited && (
        <p id={`${id}-note`} className='type-body-sm text-fg-muted'>
          개수를 바꾸면 고친 내용은 버려집니다.
        </p>
      )}
    </section>
  );
}
