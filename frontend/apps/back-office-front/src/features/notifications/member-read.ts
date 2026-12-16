'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';

import { z } from 'zod';

import { http } from '@/lib/http';

const readSchema = z.object({ notificationId: z.number(), readAt: z.string(), unreadCount: z.number() });

/** 회원 웹 알림 개별 읽음 — 사용자 사이트와 같은 API 를 백오피스 로그인 쿠키로 부른다 (spec 「N24 백오피스 읽음 호출 경계」). */
export function markMemberNotificationRead(notificationId: number) {
  return http(`/api/me/notifications/${notificationId}/read`, readSchema, { method: 'PUT' });
}

function parseNotificationParam(value: string | null): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * 담당 캡틴 새 신청 알림(N24)에서 온 신청자 탭 — 신청자 목록을 **정상으로 불러온 뒤** 그 알림을 한 번 읽음으로 하고, 결과와
 * 상관없이 주소의 `notification` 을 지운다(새로고침 재호출 방지). 목록이 실패했으면 부르지 않는다. 읽음 실패(401 · 403 · 404 ·
 * 네트워크)는 화면에 알리지 않는다 — 운영 화면을 막지 않는다 (spec · tasks T078).
 */
export function useMemberNotificationRead(loaded: boolean) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const sent = useRef<number | null>(null);
  const id = parseNotificationParam(params.get('notification'));

  useEffect(() => {
    if (!loaded || id === null || sent.current === id) return;
    sent.current = id;
    void markMemberNotificationRead(id)
      .catch(() => undefined)
      .finally(() => {
        const rest = new URLSearchParams(params.toString());
        rest.delete('notification');
        const query = rest.toString();
        router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
      });
    // 같은 알림은 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, id]);
}
