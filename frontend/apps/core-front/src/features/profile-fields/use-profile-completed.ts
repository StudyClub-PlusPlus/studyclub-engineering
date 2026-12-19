'use client';

import { useEffect, useState } from 'react';

import { needsProfile } from './access';
import { getUser, USER_CHANGED_EVENT } from '@/features/auth/auth';

/**
 * 세션 기준 프로필 완성 여부. 막힌 API 를 자동으로 부르는 쿼리의 `enabled` 에 쓴다.
 * 서버에서는 true 다 — 쿼리는 서버에서 돌지 않는다. 브라우저는 첫 렌더부터 세션을 읽어 막힌 API 를 한 번도 부르지 않는다.
 */
export function useProfileCompleted(): boolean {
  const [completed, setCompleted] = useState(() => typeof window === 'undefined' || !needsProfile(getUser()));
  useEffect(() => {
    const read = () => setCompleted(!needsProfile(getUser()));
    read();
    window.addEventListener(USER_CHANGED_EVENT, read);
    return () => window.removeEventListener(USER_CHANGED_EVENT, read);
  }, []);
  return completed;
}
