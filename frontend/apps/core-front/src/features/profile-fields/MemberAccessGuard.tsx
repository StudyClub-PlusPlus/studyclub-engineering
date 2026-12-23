'use client';

import { useParams, usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { currentPath, memberEntryPath, needsProfileLookup } from './access';
import { toSessionUser } from '@/features/account/session';
import { clearSession, getUser, setUser, USER_CHANGED_EVENT } from '@/features/auth/auth';
import { IS_DEV, syncPreview } from '@/features/auth/preview';
import { fetchAccount } from '@/features/profile/repository';
import { track } from '@/lib/analytics';
import { ApiError } from '@/lib/http';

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
  // 이 화면에서 서버에 이미 물어봤는가 — 응답에 완성 여부가 없거나 실패해도 같은 화면에서 되풀이해 묻지 않는다
  const lookedUpPath = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    function check() {
      const user = IS_DEV ? syncPreview() : getUser();
      // 프로필 완성 여부를 모르는 옛 세션은 화면을 열기 전에 `GET /api/me` 로 한 번 확인한다.
      // 확인이 끝나면 세션이 채워져 이 검사가 다시 돈다(USER_CHANGED_EVENT)
      if (!IS_DEV && lookedUpPath.current !== path && needsProfileLookup(user, locale, currentPath())) {
        lookedUpPath.current = path;
        setAllowedPath(null);
        fetchAccount()
          .then((account) => {
            if (cancelled) return;
            if (getUser()?.id === account.id) setUser(toSessionUser(account, getUser()));
            else check();
          })
          .catch((error: unknown) => {
            if (cancelled) return;
            // 세션이 이미 끝났으면 로그인으로. 그 밖의 실패는 서버가 최종 판정(403)하니 화면을 막지 않고 연다
            if (error instanceof ApiError && error.status === 401) clearSession();
            else check();
          });
        return;
      }
      const entry = memberEntryPath(user, locale, currentPath());
      setAllowedPath(entry ? null : path);
      if (entry) {
        if (entry.includes('step=profile')) track({ name: 'Profile Backfill Redirected', props: { source: 'gate' } });
        router.replace(entry);
      }
    }
    check();
    window.addEventListener(USER_CHANGED_EVENT, check);
    return () => {
      cancelled = true;
      window.removeEventListener(USER_CHANGED_EVENT, check);
    };
  }, [locale, path, router]);

  return allowedPath === path ? children : null;
}
