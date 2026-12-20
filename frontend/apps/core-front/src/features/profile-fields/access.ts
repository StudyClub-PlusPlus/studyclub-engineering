import type { Locale } from '@studyclub/types';

import type { SessionUser } from '@/features/auth/auth';

/** 온보딩을 마쳤는데 프로필(이름·직군·거주 지역)이 비어 있다. 판정은 서버의 `profileCompleted` 를 그대로 쓴다. */
export function needsProfile(user: Pick<SessionUser, 'onboardingCompletedAt' | 'profileCompleted'> | null | undefined) {
  return Boolean(user?.onboardingCompletedAt) && user?.profileCompleted === false;
}

/** 회원 기능을 모두 쓸 수 있다: 온보딩 완료 + 프로필 완성(모르면 완성으로 본다 — 서버가 403 으로 최종 판정). */
export function canUseMemberFeatures(user: SessionUser | null | undefined): user is SessionUser {
  return Boolean(user?.onboardingCompletedAt) && !needsProfile(user);
}

export function onboardingPath(locale: Locale, next: string): string {
  return `/${locale}/onboarding?next=${encodeURIComponent(next)}`;
}

/** 기존 회원 보충 입력. 하던 일로 돌아오도록 쿼리·해시를 포함한 원래 경로를 `next` 로 넘긴다. */
export function profileCompletionPath(locale: Locale, next: string): string {
  return `/${locale}/onboarding?step=profile&next=${encodeURIComponent(next)}`;
}

const OPEN_WHEN_INCOMPLETE: { path: RegExp; blockedQuery?: [string, string][] }[] = [
  // 마이페이지: 내 행사 · 신청 내역만 열린다. 프로필 카드는 보충 입력 안내로 바뀐다
  { path: /^my$/ },
  { path: /^my\/leave(\/.*)?$/ },
  { path: /^my\/joined$/, blockedQuery: [['feedback', 'idea']] },
  { path: /^my\/joined\/\d+$/ },
  { path: /^my\/joined\/\d+\/schedule$/, blockedQuery: [['feedback', 'idea']] },
  { path: /^my\/feedbacks$/, blockedQuery: [['write', '1']] },
  { path: /^my\/feedbacks\/[^/]+$/ },
  { path: /^events\/[^/]+$/, blockedQuery: [['apply', '1']] },
];

function isOpenForIncomplete(next: string, locale: Locale): boolean {
  const { pathname, searchParams } = new URL(next, 'https://studyclub.invalid');
  const base = `/${locale}/`;
  const path = pathname === `/${locale}` ? '' : pathname.startsWith(base) ? pathname.slice(base.length).replace(/\/$/, '') : null;
  if (path === null) return false;
  if (searchParams.get('apply') === '1' || searchParams.get('feedback') === 'idea') return false;
  return OPEN_WHEN_INCOMPLETE.some(
    (rule) => rule.path.test(path) && !rule.blockedQuery?.some(([key, value]) => searchParams.get(key) === value),
  );
}

/**
 * 회원 전용 동작을 시작할 때 거쳐야 할 화면. 지나가도 되면 null.
 * 순서는 로그인 → 온보딩 → 보충 입력이다. 끝나면 `next`(쿼리·해시 포함)로 돌아와 하던 일을 잇는다.
 */
export function memberEntryPath(user: SessionUser | null | undefined, locale: Locale, next: string): string | null {
  if (user && next.split(/[?#]/, 1)[0] === `/${locale}/my/leave`) return null;
  if (!user) return `/${locale}/login?next=${encodeURIComponent(next)}`;
  if (!user.onboardingCompletedAt) return onboardingPath(locale, next);
  if (!needsProfile(user)) return null;
  if (isOpenForIncomplete(next, locale)) return null;
  return profileCompletionPath(locale, next);
}

/** 지금 보고 있는 경로(쿼리·해시 포함). */
export function currentPath(): string {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}
