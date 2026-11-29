'use client';

import { useId, useState } from 'react';

import { Button } from '@studyclub/ui';
import { zoneLabel } from '@studyclub/utils';
import type { UseQueryResult } from '@tanstack/react-query';

import {
  CardMessage,
  DashboardSection,
  LOAD_FAILED,
  SkeletonBar,
  queryState,
} from '@/features/dashboard/components/DashboardSection';
import { formatCount } from '@/features/dashboard/format';
import type { ApiCrewTimezones } from '@/features/dashboard/types';

const colors = [
  'var(--color-primary-600)',
  'var(--color-info-500)',
  'var(--color-primary-300)',
  'var(--color-neutral-400)',
  'var(--color-neutral-300)',
];
function label(code: string) {
  return code === 'other' ? '기타' : code === 'unset' ? '미설정' : zoneLabel(code, 'ko');
}

export function CrewRegionCard({ query }: { query: Pick<UseQueryResult<ApiCrewTimezones>, 'data' | 'isError'> }) {
  const state = queryState(query);
  return (
    <DashboardSection title='활성 크루 시간대 분포' description='진행 중 스터디 참여자'>
      {state.status === 'loading' && (
        <div className='flex min-h-32 flex-col gap-4'>
          <SkeletonBar className='h-[120px] w-[120px] self-center rounded-full' />
          <span className='sr-only'>불러오는 중</span>
        </div>
      )}
      {state.status === 'error' && <CardMessage>{LOAD_FAILED}</CardMessage>}
      {state.status === 'ok' &&
        (state.data.totalCrew === 0 ? (
          <CardMessage>활성 크루가 없습니다.</CardMessage>
        ) : (
          <RegionDonut data={state.data} />
        ))}
    </DashboardSection>
  );
}

function RegionDonut({ data }: { data: ApiCrewTimezones }) {
  const groups = data.timeZoneGroups.filter((g) => g.count > 0);
  const [expanded, setExpanded] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const detailsId = useId();
  const summaryId = useId();
  const other = groups.find((g) => g.code === 'other');
  const R = 56;
  const C = 2 * Math.PI * R;
  let offset = 0;

  return (
    <div className='flex flex-col gap-4'>
      {/* 수치는 범례가 글자로 말한다 — 도넛은 모양만 */}
      <svg viewBox='0 0 140 140' className='h-[120px] w-[120px] shrink-0 self-center -rotate-90' aria-hidden='true'>
        <circle cx='70' cy='70' r={R} fill='none' stroke='var(--color-surface-2)' strokeWidth='20' />
        {groups.map((g, i) => {
          const length = (g.count / data.totalCrew) * C;
          const slice = (
            <circle
              key={g.code}
              cx='70'
              cy='70'
              r={R}
              fill='none'
              stroke={colors[i]}
              strokeWidth='20'
              strokeDasharray={`${length} ${C - length}`}
              strokeDashoffset={-offset}
            />
          );
          offset += length;
          return slice;
        })}
      </svg>

      {/* Playground와 같이 도넛 아래에 시간대·비율·인원 목록을 표시한다. */}
      <ul className='flex min-w-0 flex-col gap-2.5'>
        {groups.map((g, i) => {
          return (
            <li key={g.code} className='relative flex items-center gap-2.5'>
              <span
                aria-hidden='true'
                className='h-2.5 w-2.5 shrink-0 rounded-full'
                style={{ background: colors[i] }}
              />
              {g.code === 'other' ? (
                <span
                  className='flex-1'
                  onMouseEnter={() => setShowSummary(true)}
                  onMouseLeave={() => setShowSummary(false)}
                >
                  <Button
                    variant='tertiary'
                    size='md'
                    className='min-h-8 min-w-0 px-0 text-fg'
                    aria-expanded={expanded}
                    aria-controls={detailsId}
                    aria-describedby={showSummary ? summaryId : undefined}
                    onFocus={() => setShowSummary(true)}
                    onBlur={() => setShowSummary(false)}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') setShowSummary(false);
                    }}
                    onClick={() => {
                      setExpanded(!expanded);
                      setShowSummary(false);
                    }}
                  >
                    기타 {expanded ? '⌃' : '⌄'}
                  </Button>
                  {showSummary && (
                    <span
                      id={summaryId}
                      role='tooltip'
                      className='absolute bottom-full left-0 z-10 mb-1 rounded-control border border-border bg-surface-raised px-3 py-2 type-label-sm shadow-lg'
                    >
                      {formatCount(g.count)}명 · {g.percentage == null ? '—' : Math.round(g.percentage) + '%'} ·{' '}
                      {g.breakdown?.length ?? 0}개 시간대
                    </span>
                  )}
                </span>
              ) : (
                <span className='min-w-0 flex-1 break-keep type-label-lg text-fg'>{label(g.code)}</span>
              )}
              <span className='tnum w-10 shrink-0 whitespace-nowrap text-right type-label-lg text-fg'>
                {g.percentage === null ? '—' : `${Math.round(g.percentage)}%`}
              </span>
              <span className='tnum w-12 shrink-0 whitespace-nowrap text-right type-label-sm text-fg-muted'>
                {formatCount(g.count)}명
              </span>
            </li>
          );
        })}
      </ul>
      {expanded && other && (
        <ul id={detailsId} className='flex flex-col gap-2 border-t border-border pt-3' aria-label='기타 시간대 상세'>
          {other.breakdown?.map((row) => (
            <li key={row.code} className='flex items-center gap-2.5 type-label-sm'>
              <span className='min-w-0 flex-1 break-keep text-fg-secondary'>{label(row.code)}</span>
              <span className='tnum w-10 shrink-0 whitespace-nowrap text-right'>
                {row.percentage == null ? '—' : Math.round(row.percentage) + '%'}
              </span>
              <span className='tnum w-12 shrink-0 whitespace-nowrap text-right text-fg-muted'>
                {formatCount(row.count)}명
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
