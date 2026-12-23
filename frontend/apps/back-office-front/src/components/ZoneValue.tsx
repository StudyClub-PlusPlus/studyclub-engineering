'use client';

import { Flash, type FlashProps } from '@studyclub/ui';

import { useZoneFlashKey } from '@/lib/zone-flash';

/** 헤더 표시 시간대로 계산해 그리는 값. 시간대를 바꾸면 빛난다. */
export function ZoneValue({ when = true, ...rest }: Omit<FlashProps, 'flashKey'> & { when?: boolean }) {
  const flashKey = useZoneFlashKey();
  return <Flash {...rest} flashKey={when ? flashKey : null} />;
}
