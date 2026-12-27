import type { Locale } from './content';
import { isValidZone } from './schedule-timezone';
import { availableZones } from './time-zones';

export const ONBOARDING_ZONES = availableZones('');
export type OnboardingZone = string;

/** Matches POST /accounts/onboarding. No real API is called in playground. */
export type OnboardingRequest = {
  realName: string;
  nickname: string;
  jobSelection: string;
  jobCustom: string;
  countryCode: string;
  city: string;
  timeZone: string;
  termsOfServiceAgreed: boolean;
  privacyPolicyAgreed: boolean;
  marketingAgreed: boolean;
};

export const ONBOARDING_SCENARIOS = [
  'default',
  'backfill',
  'empty',
  'nickname',
  'duplicate',
  'server',
  'expired',
  'loading',
] as const;
export type OnboardingScenario = (typeof ONBOARDING_SCENARIOS)[number];
export const LOGIN_SCENARIOS = ['new', 'returning', 'backfill', 'existing', 'captain', 'cancelled', 'error'] as const;
export type LoginScenario = (typeof LOGIN_SCENARIOS)[number];

const DRAFT_PREFIX = 'playground_onboarding_draft_v2_';
const BACKFILL_DRAFT_KEY = 'playground_onboarding_backfill_draft_v1';
export const SUCCESS_KEY = 'playground_onboarding_success';

export type BackfillDraft = {
  realName: string;
  jobSelection: string;
  jobCustom: string;
  countryCode: string;
  city: string;
};

export function readBackfillDraft(): BackfillDraft | null {
  try {
    const raw = sessionStorage.getItem(BACKFILL_DRAFT_KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') return null;
    const d = value as Record<string, unknown>;
    if (
      typeof d.realName !== 'string' ||
      typeof d.jobSelection !== 'string' ||
      typeof d.jobCustom !== 'string' ||
      typeof d.countryCode !== 'string' ||
      typeof d.city !== 'string'
    ) {
      return null;
    }
    return d as BackfillDraft;
  } catch {
    return null;
  }
}

export function saveBackfillDraft(draft: BackfillDraft) {
  try {
    sessionStorage.setItem(BACKFILL_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Storage may be disabled. The current form still works in React state.
  }
}

export function clearBackfillDraft() {
  try {
    sessionStorage.removeItem(BACKFILL_DRAFT_KEY);
  } catch {
    // Preview storage is optional.
  }
}

export function readDraft(scenario: OnboardingScenario): OnboardingRequest | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_PREFIX + scenario);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') return null;
    const d = value as Record<string, unknown>;
    if (
      typeof d.realName !== 'string' ||
      typeof d.nickname !== 'string' ||
      typeof d.jobSelection !== 'string' ||
      typeof d.jobCustom !== 'string' ||
      typeof d.countryCode !== 'string' ||
      typeof d.city !== 'string' ||
      typeof d.timeZone !== 'string'
    ) {
      return null;
    }
    if (['termsOfServiceAgreed', 'privacyPolicyAgreed', 'marketingAgreed'].some((key) => typeof d[key] !== 'boolean'))
      return null;
    return d as OnboardingRequest;
  } catch {
    return null;
  }
}

export function saveDraft(scenario: OnboardingScenario, draft: OnboardingRequest) {
  try {
    sessionStorage.setItem(DRAFT_PREFIX + scenario, JSON.stringify(draft));
  } catch {
    // Storage may be disabled. The current form still works in React state.
  }
}

export function clearDrafts() {
  try {
    for (const scenario of ONBOARDING_SCENARIOS) sessionStorage.removeItem(DRAFT_PREFIX + scenario);
    sessionStorage.removeItem(BACKFILL_DRAFT_KEY);
  } catch {
    // Preview storage is optional.
  }
}

/** 기기에서 감지한 유효한 지역을 그대로 제안한다. */
export function snapToOnboardingZone(iana: string): OnboardingZone | '' {
  return isValidZone(iana) ? iana : '';
}

/** Playground의 Google 로그인 예시는 닉네임 제안값으로 Journey를 반환한다. */
export function initialDraft(scenario: OnboardingScenario, suggestedNickname: string | null = 'Journey'): OnboardingRequest {
  const saved = readDraft(scenario);
  if (saved) return { ...saved, timeZone: snapToOnboardingZone(saved.timeZone) };
  let timeZone = '';
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    /* Allow manual selection. */
  }
  const prefilled = ['server', 'expired', 'loading'].includes(scenario);
  return {
    realName: prefilled ? '서준호' : '',
    nickname:
      scenario === 'empty' || scenario === 'backfill'
        ? ''
        : scenario === 'nickname'
          ? 'Journey Park'
          : scenario === 'duplicate'
            ? 'studyclub'
            : suggestedNickname?.trim() ?? '',
    jobSelection: prefilled ? 'SWE' : '',
    jobCustom: '',
    countryCode: prefilled ? 'KR' : '',
    city: prefilled ? 'Seoul' : '',
    timeZone: scenario === 'empty' ? '' : prefilled ? 'Asia/Seoul' : snapToOnboardingZone(timeZone),
    termsOfServiceAgreed: prefilled,
    privacyPolicyAgreed: prefilled,
    marketingAgreed: false,
  };
}

/**
 * 닉네임 형식 검사 — 서버 `NicknamePolicy` 를 그대로 옮긴 것.
 *
 * **틀린 이유는 방금 친 글자로 말한다.** 「허용되지 않은 문자」라고만 하면 스무 자 중 어느 것이
 * 문제인지 찾아야 한다. 위반 문자를 따옴표로 감싸 보여주면 바로 알아본다.
 *
 * 다만 따옴표로 감쌀 수 없는 것이 둘 있다 — **공백**은 감싸도 안 보이고, **이모지**는
 * 「'😀'는 사용할 수 없는 문자입니다」가 어색하다. 둘은 문장으로 따로 뺀다.
 */
const ALLOWED = /[\p{L}\p{Nd}_]/u;
const EMOJI = /\p{Extended_Pictographic}/u;

/** 위반 문자를 앞에서부터, 중복 없이. */
function violations(value: string): string[] {
  const found: string[] = [];
  for (const char of value) {
    if (ALLOWED.test(char) || found.includes(char)) continue;
    found.push(char);
  }
  return found;
}

export function nicknameError(raw: string, locale: Locale): string | undefined {
  const value = raw.trim();
  const ko = locale === 'ko';
  if (!value) return ko ? '닉네임을 입력해 주세요' : 'Enter a nickname.';

  // 문자부터 본다 — 길이를 먼저 말하면 지우고 다시 쳐도 같은 문자를 또 넣는다.
  const bad = violations(value);
  if (bad.length > 0) {
    if (/\s/.test(raw)) return ko ? '공백은 사용할 수 없습니다' : 'Spaces are not allowed.';
    if (bad.some((char) => EMOJI.test(char))) return ko ? '이모지는 사용할 수 없습니다' : 'Emoji are not allowed.';
    if (bad.length > 3) return ko ? '사용할 수 없는 문자가 포함되어 있습니다' : 'Contains characters that are not allowed.';
    const quoted = bad.map((char) => `'${char}'`).join(', ');
    return ko ? `${quoted}는 사용할 수 없는 문자입니다` : `${quoted} cannot be used.`;
  }

  if (value.length < 2) return ko ? '2자 이상 입력해 주세요' : 'Use at least 2 characters.';
  if (value.length > 20) return ko ? '20자 이내로 입력해 주세요' : 'Use 20 characters or fewer.';
  if (/^_+$/.test(value)) return ko ? '밑줄만으로는 닉네임을 만들 수 없습니다' : 'Your nickname cannot be only underscores.';
  if (['운영진', '관리자', 'admin'].includes(value.toLowerCase()) || value.toLowerCase().startsWith('account_')) {
    return ko ? '사용할 수 없는 닉네임입니다' : 'This nickname is reserved.';
  }
}

export function isOnboardingTimeZone(value: string): value is OnboardingZone {
  return isValidZone(value);
}

/** Keep prototype return links inside the user site, never back into authentication. */
export function returnPath(raw: string | null, locale: Locale): string {
  const fallback = `/proto/core/${locale}`;
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return fallback;
  try {
    const url = new URL(raw, 'https://playground.invalid');
    if (url.origin !== 'https://playground.invalid' || !/^\/proto\/core\/(ko|en)(\/|$)/.test(url.pathname))
      return fallback;
    if (/^\/proto\/core\/(ko|en)\/(login|onboarding)(\/|$)/.test(url.pathname)) return fallback;
    return url.pathname.replace(/^\/proto\/core\/(ko|en)/, `/proto/core/${locale}`) + url.search + url.hash;
  } catch {
    return fallback;
  }
}

/** 스터디 상세는 apply=1을 받아 디스코드 연결을 확인한 뒤 신청서를 연다. */
export function afterSignupPath(raw: string, locale: Locale): string {
  const next = returnPath(raw, locale);
  const { pathname, searchParams } = new URL(next, 'https://playground.invalid');
  const base = `/proto/core/${locale}`;
  const path = pathname.slice(base.length);
  const application = /^\/(events|studies)\/[^/]+$/.test(path) && searchParams.get('apply') === '1';
  const feedback = path === '/my/feedbacks' && searchParams.get('write') === '1';
  const idea =
    /^\/(?:studies(?:\/[^/]+)?|my\/saved|my\/joined(?:\/\d+\/schedule(?:\/.*)?)?)$/.test(path) &&
    searchParams.get('feedback') === 'idea';
  if (application || feedback || idea) return next;
  return `${base}/onboarding?step=discord&next=${encodeURIComponent(next)}`;
}
