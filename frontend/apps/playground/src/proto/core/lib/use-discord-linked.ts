'use client';

import { useEffect, useState } from 'react';

import { getDiscord } from './me';

/**
 * 지금 회원이 디스코드에 연결돼 있나. 서버 렌더와 첫 그림은 `false`(연결 안 됨)로 그린 뒤 브라우저 값으로 바꾼다.
 * 연결된 회원에게는 「디스코드 합류」 안내를 보이지 않는다 — 이미 들어와 있는 사람에게 같은 초대를 반복하지 않는다.
 */
export function useDiscordLinked(): boolean {
  const [linked, setLinked] = useState(false);
  useEffect(() => {
    const read = () => setLinked(Boolean(getDiscord()));
    read();
    window.addEventListener('storage', read);
    return () => window.removeEventListener('storage', read);
  }, []);
  return linked;
}
