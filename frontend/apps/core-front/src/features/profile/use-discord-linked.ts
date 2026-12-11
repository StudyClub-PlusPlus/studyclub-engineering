'use client';

import { useEffect, useState } from 'react';

import { useQuery } from '@tanstack/react-query';

import { getUser } from '@/features/auth/auth';
import { profileKeys } from '@/features/profile/queries';
import { fetchAccount } from '@/features/profile/repository';

/**
 * 로그인한 회원이 디스코드에 연결돼 있나 — GET /api/me 의 discordLinked. 신청 버튼 · 프로필과 같은 캐시를 쓴다.
 * 비로그인 · 조회 전 · 실패는 `false` — 합류 안내를 보인다(이미 합류한 사람에게 한 번 더 보이는 쪽이 덜 해롭다).
 */
export function useDiscordLinked(): boolean {
  const [userId, setUserId] = useState<number | null>(null);
  useEffect(() => setUserId(getUser()?.id ?? null), []);
  const account = useQuery({
    queryKey: profileKeys.account(userId ?? 0),
    queryFn: fetchAccount,
    enabled: userId !== null,
  });
  return account.data?.discordLinked === true;
}
