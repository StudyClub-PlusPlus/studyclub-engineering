'use client';

// 반 편성안 비교 UI 시안 (ST-046) — 검토용. 고른 안만 남기고 나머지는 지운다.
import { useId } from 'react';

import {
  SUGGEST_COMPARE_UIS,
  SUGGEST_SAMPLE_ROSTERS,
  countLabel,
  fitText,
  remainingWithSize,
  slotDiffLines,
  slotShort,
  smallText,
  tablePlans,
  viewLabel,
  type SuggestCompareUi,
  type SuggestSampleRoster,
} from '@console/lib/class-suggest-review';
import { Button, Radio, Segmented, Select } from '@studyclub/ui';
import { MIN_GROUP_SIZE, betterGroupCounts, type CountPlan } from '@studyclub/utils';

/** 검토 도구 — 비교 UI 시안 · 명단 바꾸기. 서비스 화면이 아니다 */
export function SuggestReviewBar({
  ui,
  roster,
  onChange,
}: {
  ui: SuggestCompareUi;
  roster: SuggestSampleRoster;
  onChange: (next: { ui?: SuggestCompareUi; roster?: SuggestSampleRoster }) => void;
}) {
  return (
    <section
      aria-label='검토용 시안 전환'
      className='mb-4 flex flex-col gap-2 rounded-control border border-dashed border-border px-3 py-2'
    >
      <p className='type-label-sm text-fg-muted'>검토용 (playground 만) · 비교 UI 시안과 명단을 바꿔 봅니다</p>
      <div className='flex flex-wrap items-center gap-2 overflow-x-auto'>
        <Segmented
          size='sm'
          aria-label='비교 UI 시안'
          options={SUGGEST_COMPARE_UIS}
          value={ui}
          onChange={(next) => onChange({ ui: next })}
        />
        <Segmented
          size='sm'
          aria-label='검토용 명단'
          options={SUGGEST_SAMPLE_ROSTERS}
          value={roster}
          onChange={(next) => onChange({ roster: next })}
        />
      </div>
      {roster !== 'study' && <p className='type-body-sm text-fg-muted'>검토용 명단은 적용할 수 없습니다.</p>}
    </section>
  );
}

/** (요약 + 상자) 지금 안보다 시간 맞는 크루가 많은 개수 — 많아야 둘. 없으면 그리지 않는다 */
export function OtherCountsBox({
  plans,
  current,
  total,
  edited,
  onPick,
}: {
  plans: CountPlan[];
  current: number | 'auto';
  total: number;
  edited: boolean;
  onPick: (count: number | 'auto') => void;
}) {
  const id = useId();
  const now = plans.find((p) => p.count === current);
  const better = betterGroupCounts(plans, current);
  if (!now || better.length === 0) return null;
  return (
    <section aria-labelledby={`${id}-title`} className='rounded-control bg-surface-2 px-4 py-3'>
      <h3 id={`${id}-title`} className='type-label-lg'>
        다른 반 개수
      </h3>
      <ul className='mt-1 flex flex-col gap-2'>
        {better.map((p) => (
          <li key={String(p.count)} className='flex flex-wrap items-center gap-x-3 gap-y-1'>
            <div id={`${id}-${p.count}`} className='min-w-0 flex-1'>
              <p className='tnum type-body-sm text-fg'>
                {countLabel(p)} · {fitText(p.summary, total)} · {smallText(p.summary)}
              </p>
              {slotDiffLines(now.suggestion, p.suggestion).map((line) => (
                <p key={line} className='tnum type-label-sm text-fg-muted'>
                  {line}
                </p>
              ))}
            </div>
            <Button
              variant='secondary'
              size='sm'
              aria-describedby={edited ? `${id}-${p.count} ${id}-note` : `${id}-${p.count}`}
              onClick={() => onPick(p.count)}
            >
              {viewLabel(p)}
            </Button>
          </li>
        ))}
      </ul>
      <DiscardNote id={`${id}-note`} edited={edited} />
    </section>
  );
}

function DiscardNote({ id, edited }: { id: string; edited: boolean }) {
  if (!edited) return null;
  return (
    <p id={id} className='mt-2 type-body-sm text-fg-muted'>
      개수를 바꾸면 고친 내용은 버려집니다.
    </p>
  );
}

/** 반별 인원 「6 · 5 · 4」 — 단위를 붙이면 숫자마다 붙는다(「6명 · 5명 … 외 2개」) */
const sizesText = (p: CountPlan, unit = '') => {
  const sizes = remainingWithSize(p.suggestion)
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

/** (비교 표) 지금 개수와 지배당하지 않은 개수. 지금 개수만 남으면 그리지 않는다 */
export function CompareTable({
  plans,
  current,
  edited,
  onPick,
}: {
  plans: CountPlan[];
  current: number | 'auto';
  edited: boolean;
  onPick: (count: number | 'auto') => void;
}) {
  const id = useId();
  const cur = plans.find((p) => p.count === current);
  const rows = tablePlans(plans, current);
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
        aria-describedby={edited ? `${id}-note` : undefined}
        onClick={() => onPick(p.count)}
      >
        이 안으로<span className='sr-only'> · {label(p)}</span>
      </Button>
    );
  return (
    <section aria-labelledby={`${id}-title`}>
      <div className='flex flex-wrap items-baseline justify-between gap-x-3'>
        <h3 id={`${id}-title`} className='type-label-lg'>
          반 개수 비교
        </h3>
        <span className='type-label-sm text-fg-muted'>
          시간 맞는 크루도 적고 {MIN_GROUP_SIZE}명 미만 반도 많은 개수는 뺌
        </span>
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
      <DiscardNote id={`${id}-note`} edited={edited} />
    </section>
  );
}

const slotsText = (p: CountPlan) => {
  const groups = remainingWithSize(p.suggestion);
  return (
    groups
      .slice(0, 4)
      .map((x) => `${slotShort(x.group)} ${x.size}명`)
      .join(' · ') + (groups.length > 4 ? ` 외 ${groups.length - 4}개` : '')
  );
};

/** (먼저 고르기) 자동과 더 나은 개수(많아야 둘) 중에서 시작할 편성안을 고른다. 다른 개수는 칸에서 */
export function PlanPicker({
  plans,
  value,
  onChange,
  total,
  recommended,
}: {
  plans: CountPlan[];
  value: number | 'auto';
  onChange: (count: number | 'auto') => void;
  total: number;
  recommended: number;
}) {
  const auto = plans[0]!;
  const candidates = [auto, ...betterGroupCounts(plans, 'auto')];
  const chosen = plans.find((p) => p.count === value) ?? auto;
  const shown = candidates.some((p) => p.count === value) ? candidates : [...candidates, chosen];
  return (
    <fieldset className='flex flex-col gap-3'>
      <legend className='mb-2 type-label-lg'>시작할 편성안</legend>
      {shown.map((p) => (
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
      <div className='flex flex-wrap items-end gap-x-3 gap-y-2'>
        <div className='w-44'>
          <Select
            size='sm'
            label='다른 개수'
            value={candidates.some((p) => p.count === value) ? '' : String(value)}
            onChange={(ev) => ev.target.value && onChange(Number(ev.target.value))}
          >
            <option value=''>직접 고르기</option>
            {plans
              .filter((p) => p.count !== 'auto')
              .map((p) => (
                <option key={String(p.count)} value={String(p.count)}>
                  {p.count}개
                </option>
              ))}
          </Select>
        </div>
        <span className='tnum pb-2 type-body-sm text-fg-muted'>권장 {recommended}개</span>
      </div>
    </fieldset>
  );
}
