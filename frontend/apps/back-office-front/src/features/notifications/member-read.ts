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

export function useMemberNotificationRead(loaded: boolean) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const sent = useRef<number | null>(null);
  const id = parseNotificationParam(params.get('notification'));

  useEffect(() => {
    if (!loaded || id === null || sent.current === id) return;
    sent.current = id;
    void markMemberNotificationRead(id).catch(() => undefined);

    // 응답을 기다렸다가 이전 주소로 이동하면 그사이 바꾼 탭과 필터가 되돌아간다.
    const rest = new URLSearchParams(params.toString());
    rest.delete('notification');
    const query = rest.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [loaded, id, params, pathname, router]);
}
