import type { Locale } from '@studyclub/types';

// core-front 인증 — 구글 로그인(팝업) + 세션(localStorage + 쿠키).
// 세션키 prefix 는 앱별 상수(core=sc_) — BO(bo_)와 격리해 localhost 쿠키 domain 공유 오염 방지.
// (zapp back-office-google-login spec 의 세션키 격리 함정 이식)

export const STORAGE_PREFIX = 'sc_';
export const PLATFORM = 'CORE';

export const ACCESS_COOKIE = `${STORAGE_PREFIX}access_token`;
export const REFRESH_COOKIE = `${STORAGE_PREFIX}refresh_token`;
const USER_KEY = `${STORAGE_PREFIX}user`;
export const SESSION_CHANGE = 'sc-session-change';

export type SessionUser = {
  id: number;
  email: string;
  nickname: string | null;
  realName?: string | null;
  jobTitle?: string | null;
  countryCode?: string | null;
  city?: string | null;
  picture: string | null;
  role: string;
  timeZone?: string | null;
  onboardingCompletedAt?: string | null;
};

/**
 * 이미 온보딩을 마친 기존 회원 중 이름·직군·지역(국가·도시)이 비어 있으면
 * 강제 보충 입력 화면으로 보낸다.
 */
export function needsProfileBackfill(user: SessionUser | null | undefined): boolean {
  if (!user || !user.onboardingCompletedAt) return false;
  return [user.realName, user.jobTitle, user.countryCode, user.city].some((value) => !value?.trim());
}

export function canUseMemberFeatures(user: SessionUser | null): user is SessionUser {
  return Boolean(user?.onboardingCompletedAt) && !needsProfileBackfill(user);
}

export function canViewRegistrations(user: SessionUser | null): user is SessionUser {
  return Boolean(user?.onboardingCompletedAt);
}

function isExistingActivity(next: string, locale: Locale): boolean {
  const { pathname, searchParams } = new URL(next, 'https://playground.invalid');
  const base = `/proto/core/${locale}/`;
  if (!pathname.startsWith(base) || searchParams.get('apply') === '1' || searchParams.get('feedback') === 'idea') {
    return false;
  }
  const path = pathname.slice(base.length);
  return path === 'my/joined' || /^my\/joined\/\d+\/schedule$/.test(path) || /^events\/[^/]+$/.test(path);
}

/** 회원 전용 동작을 시작할 때 필요한 화면을 돌려준다. 완료 후에는 기존 쿼리와 해시까지 복원한다. */
export function memberEntryPath(user: SessionUser | null, locale: Locale, next: string): string | null {
  if (user && next.split(/[?#]/, 1)[0] === `/proto/core/${locale}/my/leave`) return null;
  if (canUseMemberFeatures(user)) return null;
  if (needsProfileBackfill(user) && isExistingActivity(next, locale)) return null;
  const step = user ? 'onboarding' : 'login';
  const query = new URLSearchParams();
  if (needsProfileBackfill(user)) query.set('scenario', 'backfill');
  query.set('next', next);
  return `/proto/core/${locale}/${step}?${query}`;
}

export function currentMemberEntry(locale: Locale, intent?: [string, string]): string | null {
  const url = new URL(window.location.href);
  if (intent) url.searchParams.set(...intent);
  return memberEntryPath(getUser(), locale, url.pathname + url.search + url.hash);
}

/** 브라우저에서 구글 OAuth authorize URL (팝업으로 연다). */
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

// --- client session (localStorage) ---
export function getUser(): SessionUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as SessionUser) : null;
  } catch {
    return null;
  }
}

export function setUser(user: SessionUser): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
  window.dispatchEvent(new Event(SESSION_CHANGE));
}

export function clearSession(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(USER_KEY);
  window.dispatchEvent(new Event(SESSION_CHANGE));
}

/** 로그아웃 — localStorage 유저 제거 + 서버 라우트로 httpOnly 쿠키 제거. */
export async function logout(): Promise<void> {
  clearSession();
  try {
    await fetch('/api/auth/logout', { method: 'POST' });
  } catch {
    // 네트워크 실패해도 클라이언트 세션은 이미 지움
  }
}
