'use client';

import { useEffect, useState } from 'react';

import { getUser, USER_CHANGED_EVENT } from '@/features/auth/auth';
import { syncPreview } from '@/features/auth/preview';

/**
 * 알림을 볼 수 있는 계정 번호 — 로그인했고 온보딩을 마친 회원만. 그 밖이면 null 이라 알림 버튼을 그리지 않는다
 * (PRD §2-1 「온보딩을 마친 회원에게만 표시」). 로그아웃 · 다른 계정 로그인을 따라가 캐시 키가 바뀐다.
 */
export function useNotificationAccount(): number | null {
  const [accountId, setAccountId] = useState<number | null>(null);
  useEffect(() => {
    const read = (user = getUser()) => setAccountId(user && user.onboardingCompletedAt ? user.id : null);
    read(syncPreview());
    const onChange = () => read();
    window.addEventListener(USER_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(USER_CHANGED_EVENT, onChange);
  }, []);
  return accountId;
}
