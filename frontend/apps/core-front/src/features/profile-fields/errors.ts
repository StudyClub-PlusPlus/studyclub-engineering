import type { Locale } from '@studyclub/types';

import { needsProfile, profileCompletionPath } from './access';
import { getUser, setUser } from '@/features/auth/auth';
import { track } from '@/lib/analytics';
import { ApiError } from '@/lib/http';

export function errorCodeOf(error: unknown): string | undefined {
  return error instanceof ApiError ? (error.body as { errorCode?: string } | undefined)?.errorCode : undefined;
}

export function isProfileRequired(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403 && errorCodeOf(error) === 'PROFILE_REQUIRED';
}

function localeOfPath(): Locale {
  return window.location.pathname.split('/')[1] === 'en' ? 'en' : 'ko';
}

/**
 * 회원이 직접 한 동작(버튼 · 저장 · 막힌 화면 이동)이 `PROFILE_REQUIRED` 로 막혔을 때 보충 입력으로 보낸다.
 * 화면이 알아서 부른 조회에는 쓰지 않는다 — 그러면 열어 둔 기존 일정 조회까지 막힌다.
 * 세션의 `profileCompleted` 도 서버 판정에 맞춰 내린다.
 */
export function goToProfileCompletion(next: string = `${window.location.pathname}${window.location.search}${window.location.hash}`) {
  const user = getUser();
  if (user && user.profileCompleted !== false) setUser({ ...user, profileCompleted: false });
  window.location.assign(profileCompletionPath(localeOfPath(), next));
}

/**
 * 보충 전 회원이 쓰기를 **시작하려는 시점**에 부른다 — 값을 다 입력한 뒤 저장이 막히면 입력을 잃고 이유도 모른다.
 * 보충이 필요하면 보충 입력으로 보내고 `true` 를 돌려준다(호출한 쪽은 동작을 멈춘다). 기존 일정 조회는 막지 않는다.
 */
export function redirectIfProfileMissing(): boolean {
  if (typeof window === 'undefined' || !needsProfile(getUser())) return false;
  track({ name: 'Profile Backfill Redirected', props: { source: 'action' } });
  goToProfileCompletion();
  return true;
}

/** 쓰기 요청이 `PROFILE_REQUIRED` 로 막혔을 때 — 완성 여부를 모르던 옛 세션처럼 시작 시점에 못 걸러진 경우. 보냈으면 `true`. */
export function redirectIfProfileRequired(error: unknown): boolean {
  if (typeof window === 'undefined' || !isProfileRequired(error)) return false;
  track({ name: 'Profile Backfill Redirected', props: { source: 'action' } });
  goToProfileCompletion();
  return true;
}
