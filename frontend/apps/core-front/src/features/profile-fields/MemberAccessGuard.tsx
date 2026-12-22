'use client';

import { useParams, usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';

import { currentPath, memberEntryPath } from './access';
import { getUser, USER_CHANGED_EVENT } from '@/features/auth/auth';
import { IS_DEV, syncPreview } from '@/features/auth/preview';
import { track } from '@/lib/analytics';

/**
 * 하위 화면이 개인 데이터를 읽기 전에 로그인 → 온보딩 → 보충 입력 순서로 확인한다.
 * 프로필이 비어도 열려 있는 화면(내 스터디룸 일정 읽기 · 내 행사 · 문의 목록 · 탈퇴)은 지나간다.
 * 막힌 화면으로 직접 들어온 것이므로 보충 입력으로 보내도 된다(자동 조회가 아니라 화면 이동이다).
 */
export function MemberAccessGuard({ children }: { children: ReactNode }) {
  const { locale: param } = useParams();
  const locale = param === 'en' ? 'en' : 'ko';
  const path = usePathname();
  const router = useRouter();
  const [allowedPath, setAllowedPath] = useState<string | null>(null);

  useEffect(() => {
    function check() {
      const entry = memberEntryPath(IS_DEV ? syncPreview() : getUser(), locale, currentPath());
      setAllowedPath(entry ? null : path);
      if (entry) {
        if (entry.includes('step=profile')) track({ name: 'Profile Backfill Redirected', props: { source: 'gate' } });
        router.replace(entry);
      }
    }
    check();
    window.addEventListener(USER_CHANGED_EVENT, check);
    return () => window.removeEventListener(USER_CHANGED_EVENT, check);
  }, [locale, path, router]);

  return allowedPath === path ? children : null;
}
