'use client';

import type { RecruitmentTimeZones } from '@studyclub/types';
import { Segmented } from '@studyclub/ui';
import {
  RECRUITMENT_REGIONS,
  recruitmentRegionLabel,
  regionOf,
  regionTimeZones,
  type RecruitmentRegion,
} from '@studyclub/utils';

/**
 * 모집 시간대 — 스터디가 **어느 나라 기준으로 진행되는지** 고른다 (언어 · 활동 시간대). 정확한 시간대를 묻지 않는다.
 * 미정 · 한국 · 미국 · 동시 넷뿐이다. 미국은 서부 · 동부를 나누지 않는다 (POL-0006). 저장 모양(mode · zones)은 그대로다.
 */
export function RecruitmentTimeZoneField({
  value,
  onChange,
  error,
}: {
  value: RecruitmentTimeZones;
  onChange: (value: RecruitmentTimeZones) => void;
  error?: string;
}) {
  return (
    <div className='flex flex-col gap-1.5'>
      <span className='type-label-lg text-neutral-800'>모집 시간대</span>
      <Segmented<RecruitmentRegion>
        mode='radio'
        aria-label='모집 시간대'
        className='self-start'
        value={regionOf(value)}
        options={RECRUITMENT_REGIONS.map((region) => ({ value: region, label: recruitmentRegionLabel(region, 'ko') }))}
        onChange={(region) => onChange(regionTimeZones(region))}
      />
      {error && (
        <p role='alert' className='type-label-sm text-error-700'>
          {error}
        </p>
      )}
    </div>
  );
}
