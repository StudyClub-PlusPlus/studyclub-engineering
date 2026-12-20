import type { Locale } from '@studyclub/types';

import { profileCompletionPath } from './access';
import { getUser, setUser } from '@/features/auth/auth';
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
