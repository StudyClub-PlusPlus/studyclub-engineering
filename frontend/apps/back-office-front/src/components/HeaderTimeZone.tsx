'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { Button, TimeZoneField } from '@studyclub/ui';

import { HEADER_ZONE_COOKIE } from '@/lib/header-zone-cookie';
import { useDisplayTimeZone, saveDisplayTimeZone, useIsDisplayTimeZoneLocked } from '@/lib/use-display-timezone';
import { useMemberTimeZones } from '@/lib/use-member-time-zones';

export function HeaderTimeZone() {
  const zone = useDisplayTimeZone();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    const entry = HEADER_ZONE_COOKIE + '=' + encodeURIComponent(zone);
    if (document.cookie.split('; ').includes(entry)) return;
    document.cookie = entry + '; Path=/; SameSite=Lax';
    if (pathname === '/studies') router.refresh();
  }, [zone, pathname, router]);
  const candidates = useMemberTimeZones(true);
  const locked = useIsDisplayTimeZoneLocked();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  async function select(value: string) {
    setSaving(true);
    setError('');
    try {
      await saveDisplayTimeZone(value);
    } catch {
      setError('시간대를 저장하지 못했어요. 다시 선택해 주세요.');
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className='flex min-w-0 max-w-full flex-wrap items-center gap-2'>
      {candidates.isError && (
        <Button variant='tertiary' size='sm' onClick={() => void candidates.refetch()}>
          회원 시간대 다시 불러오기
        </Button>
      )}
      <div className='w-48 max-w-full'>
        <TimeZoneField
          value={zone}
          onChange={select}
          locale='ko'
          label='백오피스 표시 시간대'
          hideLabel
          required={false}
          size='sm'
          allowedZones={candidates.data ?? []}
          allowWorldwide
          disabled={saving || locked}
          error={error || undefined}
        />
      </div>
    </div>
  );
}
