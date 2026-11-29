import { z } from 'zod';

import { clearHeaderZoneCookie } from '@/lib/header-zone-cookie';
import { getQueryClient } from '@/lib/query-client';

// back-office 인증 — 구글 로그인(팝업) + allowlist. 세션키 prefix=bo_ (core=sc_ 와 격리).
// 콜백 URI 는 core-front(4700) 것을 재사용 — GCP 에 redirect 하나만 등록, postMessage("*")
// 로 BO opener 에 code 전달 (zapp back-office-google-login 결정 이식). BO 는 core-front 가
// 떠 있어야 로그인 가능(compose 로컬·스테이지 항상 함께).

export const STORAGE_PREFIX = 'bo_';

export const PLATFORM = 'BACK_OFFICE';

export { ACCESS_COOKIE, REFRESH_COOKIE } from '@/lib/cookie-names';
export const USER_KEY = `${STORAGE_PREFIX}user`;

export const sessionUserSchema = z.object({
  id: z.number(),
  email: z.string(),
  nickname: z.string().nullable(),
  picture: z.string().nullable(),
  role: z.string(),
  /** 운영자 프로필 시간대 (`ACCOUNT.TIME_ZONE`). 이 필드가 생기기 전에 로그인한 세션에는 없다. */
  timeZone: z.string().nullable().optional(),
});
export type SessionUser = z.infer<typeof sessionUserSchema>;

export function buildGoogleAuthUrl(): string {
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? '';
  const redirectUri = process.env.NEXT_PUBLIC_OAUTH_REDIRECT_URI ?? '';
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    prompt: 'select_account',
    access_type: 'online',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export function isConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID);
}

export function getUser(): SessionUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(USER_KEY);
    if (raw) {
      const parsed = sessionUserSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : null;
    }
    if (process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_DEV_BYPASS_AUTH === '1') {
      return {
        id: 1,
        email: 'admin@studyclub.local',
        nickname: '로컬 관리자',
        picture: null,
        role: 'ADMIN',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function setUser(user: SessionUser): void {
  if (typeof window === 'undefined') return;
  getQueryClient().clear();
  if (getUser()?.id !== user.id) clearHeaderZoneCookie();
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
}

/** 세션 user 의 시간대만 바꾼다. 같은 사람이라 조회 캐시는 비우지 않는다. */
export function setUserTimeZone(timeZone: string | null): void {
  const user = getUser();
  if (!user || typeof window === 'undefined') return;
  window.localStorage.setItem(USER_KEY, JSON.stringify({ ...user, timeZone }));
}

export function clearSession(): void {
  if (typeof window === 'undefined') return;
  getQueryClient().clear();
  clearHeaderZoneCookie();
  window.localStorage.removeItem(USER_KEY);
}

/** 로그아웃 — localStorage 유저 제거 + 서버 라우트로 httpOnly 쿠키 제거. */
export async function logout(): Promise<void> {
  clearSession();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    await fetch('/api/auth/logout', { method: 'POST', signal: controller.signal });
  } catch {
    // 네트워크 실패·시간 초과에도 클라이언트 세션은 이미 지움. 로그인 화면에서 다시 인증할 수 있다.
  } finally {
    clearTimeout(timeout);
  }
}
