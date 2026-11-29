'use client';

import { useState } from 'react';

import { recruitmentLocationLabel } from '@studyclub/utils';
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
  return code === 'other' ? '기타' : code === 'unset' ? '미설정' : recruitmentLocationLabel(code, 'ko');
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
  const [preview, setPreview] = useState(false);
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
            <li key={g.code} className='flex items-center gap-2.5'>
              <span
                aria-hidden='true'
                className='h-2.5 w-2.5 shrink-0 rounded-full'
                style={{ background: colors[i] }}
              />
              {/* 지역 이름과 시간대는 한 덩어리다 */}
              <span className='min-w-0 flex-1 break-keep type-label-lg text-fg'>
                {g.code === 'other' ? (
                  <button
                    // ui-native: 같은 범례 글꼴의 기타 항목이 hover, focus 및 클릭으로 지역 내역을 연다.
                    type='button'
                    className='font-[inherit] underline decoration-dotted'
                    aria-expanded={expanded || preview}
                    onMouseEnter={() => setPreview(true)}
                    onMouseLeave={() => setPreview(false)}
                    onFocus={() => setPreview(true)}
                    onBlur={() => setPreview(false)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setPreview(false);
                        setExpanded(false);
                      }
                    }}
                    onClick={() => {
                      setPreview(false);
                      setExpanded(!expanded);
                    }}
                  >
                    기타
                  </button>
                ) : (
                  label(g.code)
                )}
              </span>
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
      {(expanded || preview) && (
        <ul className='w-full rounded-control bg-surface-2 p-3 type-label-sm' aria-label='기타 지역 상세'>
          {groups
            .find((g) => g.code === 'other')
            ?.breakdown?.map((row) => (
              <li key={row.code} className='flex justify-between gap-3'>
                <span>{label(row.code)}</span>
                <span>
                  {row.count}명 · {row.percentage == null ? '—' : Math.round(row.percentage) + '%'}
                </span>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
