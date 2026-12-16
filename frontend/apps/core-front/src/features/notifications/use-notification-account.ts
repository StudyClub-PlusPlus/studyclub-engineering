'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import type { Locale } from '@studyclub/types';

import { getUser, USER_CHANGED_EVENT, type SessionUser } from '@/features/auth/auth';
import { syncPreview } from '@/features/auth/preview';

const onboardedId = (user: SessionUser | null) => (user && user.onboardingCompletedAt ? user.id : null);

/**
 * 알림을 볼 수 있는 계정 번호 — 로그인했고 온보딩을 마친 회원만. 그 밖이면 null 이라 알림 버튼을 그리지 않는다
 * (PRD §2-1 「온보딩을 마친 회원에게만 표시」). 로그아웃 · 다른 계정 로그인 · 401(`clearSession`)을 따라가 캐시 키가 바뀐다.
 */
export function useNotificationAccount(): number | null {
  const [accountId, setAccountId] = useState<number | null>(null);
  useEffect(() => {
    setAccountId(onboardedId(syncPreview()));
    const onChange = () => setAccountId(onboardedId(getUser()));
    window.addEventListener(USER_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(USER_CHANGED_EVENT, onChange);
  }, []);
  return accountId;
}

/**
 * 내 알림함 페이지용 — 위와 같이 세션 변화를 따라가고, 로그인이 없으면 로그인으로, 온보딩 전이면 온보딩으로 보낸다. 마친 뒤 돌아올
 * 곳은 `next`. 계정이 바뀌면 새 번호를 돌려줘 화면이 필터 · 모두 읽음 키를 버린다 (PR #606 리뷰).
 */
export function useNotificationInboxAccount(locale: Locale, next: string): number | null {
  const router = useRouter();
  const [accountId, setAccountId] = useState<number | null>(null);
  useEffect(() => {
    const route = (user: SessionUser | null) => {
      if (!user) {
        setAccountId(null);
        router.replace(`/${locale}/login?next=${encodeURIComponent(next)}`);
        return;
      }
      if (!user.onboardingCompletedAt) {
        setAccountId(null);
        router.replace(`/${locale}/onboarding?next=${encodeURIComponent(next)}`);
        return;
      }
      setAccountId(user.id);
    };
    route(syncPreview());
    const onChange = () => route(getUser());
    window.addEventListener(USER_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(USER_CHANGED_EVENT, onChange);
  }, [locale, next, router]);
  return accountId;
}
