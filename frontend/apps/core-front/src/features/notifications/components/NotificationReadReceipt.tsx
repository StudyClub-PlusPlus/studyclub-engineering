'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef } from 'react';

import { parseNotificationParam } from '../notification-param';
import { useMarkNotificationRead } from '../queries';
import { useNotificationAccount } from '../use-notification-account';

function Mark({ id }: { id: number }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const accountId = useNotificationAccount();
  const { mutate: markRead } = useMarkNotificationRead(accountId);
  const sent = useRef<number | null>(null);

  useEffect(() => {
    if (accountId === null || sent.current === id) return;
    sent.current = id;
    // 응답을 기다렸다가 이전 주소를 복원하면 그 사이에 사용자가 바꾼 탭이나 필터를 덮어쓴다.
    markRead(id);
    const rest = new URLSearchParams(params.toString());
    rest.delete('notification');
    if (rest.get('registration') === '1') rest.delete('registration');
    const query = rest.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [id, accountId, markRead, params, pathname, router]);

  return null;
}

// 알림에서 온 길(`?notification=`)일 때만 읽음 부품을 그린다 — 그 밖의 방문에는 아무 일도 하지 않는다
function Receipt() {
  const id = parseNotificationParam(useSearchParams().get('notification'));
  return id === null ? null : <Mark id={id} />;
}

/**
 * 알림 목적지 읽음 (spec 「개별 읽음 · 프론트엔드 사용처」, tasks T076). 목적지 화면이 **데이터를 정상으로 그린 자리에만** 둔다 —
 * 조회 실패 · 권한 없음 화면에는 두지 않으므로 그때는 읽음이 되지 않는다 (POL-0013 §6).
 */
export function NotificationReadReceipt() {
  return (
    <Suspense fallback={null}>
      <Receipt />
    </Suspense>
  );
}
