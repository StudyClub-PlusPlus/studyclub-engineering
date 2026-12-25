import type { Locale } from '@studyclub/types';

import type { SessionUser } from '@/features/auth/auth';
import { returnPath } from '@/features/onboarding/model';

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

/**
 * 보충 입력 전용 주소(`/{locale}/onboarding?step=profile&next=…`)이면 안쪽 `next` 를 `returnPath` 로 다시 검증해 돌려주고, 아니면 null.
 * `returnPath` 는 `/onboarding` 주소를 거절한다 — 보충 중 세션이 만료돼 로그인으로 보낼 때만 이 한 가지 모양을 예외로 받아,
 * 로그인 뒤 같은 회원이 보충 입력을 이어 가게 한다. 다른 `/onboarding` 주소와 바깥 주소는 그대로 거절한다.
 */
export function profileStepTarget(raw: string | null, locale: Locale): string | null {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return null;
  try {
    const url = new URL(raw, 'https://studyclub.invalid');
    if (url.origin !== 'https://studyclub.invalid') return null;
    if (!/^\/(ko|en)\/onboarding\/?$/.test(url.pathname) || url.searchParams.get('step') !== 'profile') return null;
    return returnPath(url.searchParams.get('next'), locale);
  } catch {
    return null;
  }
}

/** 로그인 뒤 하던 일의 주소. 보충 입력 전용 주소면 그 안의 원래 목적지(보충은 `memberEntryPath` 가 다시 거친다), 아니면 `returnPath`. */
export function loginReturnTarget(raw: string | null, locale: Locale): string {
  return profileStepTarget(raw, locale) ?? returnPath(raw, locale);
}

/**
 * 탈퇴 화면을 나가는 곳. 보충 입력에서 `?next=` 를 달고 들어왔으면 작성 중이던 보충 입력으로 돌아가고(저장하면 원래 하던 일로 이어진다),
 * 마이페이지에서 들어왔으면 지금처럼 마이페이지다.
 */
export function leaveExitPath(locale: Locale, rawNext: string | null): string {
  if (!rawNext) return `/${locale}/my`;
  return profileCompletionPath(locale, returnPath(rawNext, locale));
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

/**
 * 보충 입력 판정 전에 서버에 한 번 물어봐야 하는 세션인가. 이 기능을 내보내기 전부터 로그인해 둔 세션은 `profileCompleted` 가 없어
 * 그대로 통과하고, 보충이 필요한 회원도 막힌 화면을 열었다가 403 에 걸린다. 보충 전에 열려 있는 화면(기존 일정 · 내 행사 · 문의 목록 · 탈퇴)은
 * 묻지 않고 그대로 연다.
 */
export function needsProfileLookup(user: SessionUser | null | undefined, locale: Locale, next: string): boolean {
  if (!user?.onboardingCompletedAt || user.profileCompleted !== undefined) return false;
  if (next.split(/[?#]/, 1)[0] === `/${locale}/my/leave`) return false;
  return !isOpenForIncomplete(next, locale);
}

/** 지금 보고 있는 경로(쿼리·해시 포함). */
export function currentPath(): string {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}
