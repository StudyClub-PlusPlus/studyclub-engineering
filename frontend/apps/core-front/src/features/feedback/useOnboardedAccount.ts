'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import type { Locale } from '@studyclub/types';

import { getUser } from '@/features/auth/auth';
import { IS_DEV, syncPreview } from '@/features/auth/preview';
import { memberEntryPath } from '@/features/profile-fields/access';

/**
 * 내 문의는 로그인 · 온보딩을 마친 계정만 쓴다 (스펙 「온보딩 전 계정은 쓰지 못한다」).
 * 서버 미들웨어가 로그인을 먼저 막고, 여기서는 세션이 없으면 로그인으로, 온보딩 전이면 온보딩으로, 프로필이 비었으면 보충 입력으로 보낸다
 * — 마이페이지 화면들과 같은 순서다. 둘 다 마친 뒤 돌아올 곳은 `next`(쿼리 포함).
 *
 * 확인을 마치면 계정 번호를, 그 전이나 다른 곳으로 보냈으면 undefined 를 돌려준다.
 */
export function useOnboardedAccount(locale: Locale, next: string): number | undefined {
  const router = useRouter();
  const [accountId, setAccountId] = useState<number>();

  useEffect(() => {
    const u = IS_DEV ? syncPreview() : getUser();
    // 로그인 → 온보딩 → 보충 입력 순서. 기존 문의 목록 · 상세는 보충 전에도 열려 있고, 새 문의 작성(?write=1)은 막혀 있다
    const entry = memberEntryPath(u, locale, next);
    if (entry || !u) {
      router.replace(entry ?? `/${locale}/login?next=${encodeURIComponent(next)}`);
      return;
    }
    setAccountId(u.id);
  }, [locale, next, router]);

  return accountId;
}
