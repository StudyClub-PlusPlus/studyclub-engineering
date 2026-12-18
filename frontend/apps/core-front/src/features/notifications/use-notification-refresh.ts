'use client';

import { useEffect, useState } from 'react';

type Refetch = () => Promise<unknown>;

// 첫 진입은 각 쿼리가 마운트 시 다시 읽는다. 같은 화면에서 주소의 알림 번호만 바뀌면
// 쿼리가 재실행되지 않으므로, 이전 성공 결과로 읽음 처리가 되기 전에 다시 조회한다.
export function useNotificationRefresh(id: number | null, refetch: Refetch, refetchExtra?: Refetch) {
  const [checked, setChecked] = useState(id);

  useEffect(() => {
    if (id === checked) return;
    let cancelled = false;
    async function check() {
      if (id !== null) await Promise.all([refetch(), refetchExtra?.()]);
      if (!cancelled) setChecked(id);
    }
    void check();
    return () => {
      cancelled = true;
    };
  }, [id, checked, refetch, refetchExtra]);

  return id !== null && id !== checked;
}
