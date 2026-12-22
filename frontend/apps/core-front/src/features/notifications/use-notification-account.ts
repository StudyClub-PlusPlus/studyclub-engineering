'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import type { Locale } from '@studyclub/types';
import { useQueryClient } from '@tanstack/react-query';

import { clearInboxViews } from './inbox-view';
import { notificationKeys } from './queries';
import { getUser, STORAGE_PREFIX, USER_CHANGED_EVENT, type SessionUser } from '@/features/auth/auth';
import { syncPreview } from '@/features/auth/preview';

function sameScope(previous: SessionUser | null, next: SessionUser | null) {
  return previous?.id === next?.id && previous?.role === next?.role &&
    Boolean(previous?.onboardingCompletedAt) === Boolean(next?.onboardingCompletedAt);
}

function useSession(inbox = false) {
  const client = useQueryClient();
  const [user, setUser] = useState<SessionUser | null>();
  useEffect(() => {
    let current = syncPreview();
    setUser(current);
    const onChange = () => {
      const next = getUser();
      if (sameScope(current, next)) return;
      if (current) {
        client.removeQueries({ queryKey: notificationKeys.account(current.id) });
        clearInboxViews(current.id);
        if (inbox) window.scrollTo({ top: 0, behavior: 'instant' });
      }
      current = next;
      setUser(next);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === `${STORAGE_PREFIX}user`) onChange();
    };
    window.addEventListener(USER_CHANGED_EVENT, onChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(USER_CHANGED_EVENT, onChange);
      window.removeEventListener('storage', onStorage);
    };
  }, [client, inbox]);
  return user;
}

// 역할은 화면 수명만 구분한다. 접근 가능한 필터는 서버의 availableCategories 로 결정한다.
export function useNotificationSession() {
  const user = useSession();
  return user?.onboardingCompletedAt ? user : null;
}

export function useNotificationAccount(): number | null {
  return useNotificationSession()?.id ?? null;
}

export function useNotificationInboxAccount(locale: Locale, next: string) {
  const router = useRouter();
  const user = useSession(true);
  useEffect(() => {
    if (user === undefined || user?.onboardingCompletedAt) return;
    const route = user ? 'onboarding' : 'login';
    router.replace(`/${locale}/${route}?next=${encodeURIComponent(next)}`);
  }, [locale, next, router, user]);
  // 다른 탭에서 로그인한 직후 storage 이벤트보다 버튼 클릭이 먼저 올 수 있다.
  return user?.onboardingCompletedAt
    ? { id: user.id, role: user.role, isCurrent: () => sameScope(user, getUser()) }
    : null;
}
