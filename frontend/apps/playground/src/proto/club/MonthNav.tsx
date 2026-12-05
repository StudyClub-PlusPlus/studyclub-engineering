'use client';

import { IconButton } from '@studyclub/ui';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * 출석 판의 달 넘기기 — 「‹ 2026년 12월 ›」. 내 스터디룸 주간 일정의 좌우 화살표와 같은 모양.
 * 고를 수 있는 달(`months`, 오래된 것부터)만 오간다 — 크루는 참여한 달, 캡틴은 모든 달.
 * 저장 안 한 칸이 있으면 화살표를 닫는다 — 고친 것을 두고 다른 달로 가지 않게.
 */
export function MonthNav({
  months,
  value,
  onChange,
  locked = false,
  anno,
}: {
  months: string[];
  value: string;
  onChange: (month: string) => void;
  locked?: boolean;
  anno?: string;
}) {
  const i = months.indexOf(value);
  const [y, m] = value.split('-').map(Number);
  return (
    <span data-anno={anno} className='inline-flex items-center gap-1'>
      <IconButton
        variant='tertiary'
        size='sm'
        aria-label='이전 달'
        disabled={locked || i <= 0}
        onClick={() => onChange(months[i - 1])}
        icon={<ChevronLeft />}
      />
      <span className='tnum min-w-24 text-center type-label-lg text-fg' aria-live='polite'>
        {y}년 {m}월
      </span>
      <IconButton
        variant='tertiary'
        size='sm'
        aria-label='다음 달'
        disabled={locked || i < 0 || i >= months.length - 1}
        onClick={() => onChange(months[i + 1])}
        icon={<ChevronRight />}
      />
    </span>
  );
}
