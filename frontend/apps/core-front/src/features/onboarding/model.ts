import type { Locale } from '@studyclub/types';
import { isNamedTimeZone } from '@studyclub/utils';
import { z } from 'zod';


/** POST /accounts/onboarding 에 보낼 폼 상태 (age14Confirmed 는 별도). */
export const onboardingDraftSchema = z.object({
  realName: z.string().default(''),
  nickname: z.string(),
  jobSelection: z.string().default(''),
  jobCustom: z.string().default(''),
  countryCode: z.string().default(''),
  city: z.string().default(''),
  timeZone: z.string(),
  termsOfServiceAgreed: z.boolean(),
  privacyPolicyAgreed: z.boolean(),
  marketingAgreed: z.boolean(),
  /** 초안에 체크할 때 보인 동의 문안 버전 — 없거나 지금과 다르면 복원할 때 약관·처리방침 체크를 푼다 */
  consentVersion: z.string().optional(),
});
export type OnboardingDraft = z.infer<typeof onboardingDraftSchema>;

/**
 * 가입 화면의 이용약관·개인정보 처리방침 문안이 바뀔 때 올린다(`legal/content.ts` 개정과 함께).
 * 서버는 동의 시각과 현재 버전을 기록하므로, 옛 문안에 한 체크가 새 문안 동의로 남지 않게 초안에 함께 적는다.
 */
export const ONBOARDING_CONSENT_VERSION = '2026-12-terms-1.1-privacy-2.0';

const DRAFT_PREFIX = 'sc_onboarding_draft_';

function draftKey(accountId: number): string {
  return `${DRAFT_PREFIX}${accountId}`;
}

export function readDraft(accountId: number): OnboardingDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(draftKey(accountId));
    if (!raw) return null;
    return onboardingDraftSchema.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveDraft(accountId: number, draft: OnboardingDraft) {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(draftKey(accountId), JSON.stringify({ ...draft, consentVersion: ONBOARDING_CONSENT_VERSION }));
  } catch {
    // Storage may be disabled.
  }
}

export function clearDraft(accountId: number) {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(draftKey(accountId));
  } catch {
    // optional
  }
}

export function initialDraft(accountId: number, suggestedNickname: string | null): OnboardingDraft {
  const saved = readDraft(accountId);
  if (saved) {
    const current = saved.consentVersion === ONBOARDING_CONSENT_VERSION;
    return {
      ...saved,
      timeZone: isNamedTimeZone(saved.timeZone) ? saved.timeZone : '',
      // 입력값은 살리고, 옛 문안에 한 필수 동의 체크만 푼다
      termsOfServiceAgreed: current && saved.termsOfServiceAgreed,
      privacyPolicyAgreed: current && saved.privacyPolicyAgreed,
      consentVersion: ONBOARDING_CONSENT_VERSION,
    };
  }
  let detected = '';
  try {
    detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    detected = '';
  }
  return {
    realName: '',
    nickname: suggestedNickname?.trim() ?? '',
    jobSelection: '',
    jobCustom: '',
    countryCode: '',
    city: '',
    timeZone: isNamedTimeZone(detected) ? detected : '',
    termsOfServiceAgreed: false,
    privacyPolicyAgreed: false,
    marketingAgreed: false,
  };
}

/**
 * 닉네임 형식 검사 — 서버 NicknamePolicy 와 같은 허용 문자.
 * 도움말 기본 문구는 PDF 기준 「한글, 영문」으로 화면에 따로 둔다.
 */
const ALLOWED = /[\p{L}\p{Nd}_]/u;
const EMOJI = /\p{Extended_Pictographic}/u;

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

  const bad = violations(value);
  if (bad.length > 0) {
    if (/\s/.test(raw)) return ko ? '공백은 사용할 수 없습니다' : 'Spaces are not allowed.';
    if (bad.some((char) => EMOJI.test(char))) return ko ? '이모지는 사용할 수 없습니다' : 'Emoji are not allowed.';
    if (bad.length > 3) {
      return ko ? '사용할 수 없는 문자가 포함되어 있습니다' : 'Contains characters that are not allowed.';
    }
    const quoted = bad.map((char) => `'${char}'`).join(', ');
    return ko ? `${quoted}는 사용할 수 없는 문자입니다` : `${quoted} cannot be used.`;
  }

  if (value.length < 2) return ko ? '2자 이상 입력해 주세요' : 'Use at least 2 characters.';
  if (value.length > 20) return ko ? '20자 이내로 입력해 주세요' : 'Use 20 characters or fewer.';
  if (/^_+$/.test(value)) {
    return ko ? '밑줄만으로는 닉네임을 만들 수 없습니다' : 'Your nickname cannot be only underscores.';
  }
  if (['운영진', '관리자', 'admin'].includes(value.toLowerCase()) || value.toLowerCase().startsWith('account_')) {
    return ko ? '사용할 수 없는 닉네임입니다' : 'This nickname is reserved.';
  }
}

export const isOnboardingTimeZone = isNamedTimeZone;

/** 로그인과 동일 — next 없으면 /{locale}/my. open redirect 방지. */
export function returnPath(raw: string | null, locale: Locale): string {
  const fallback = `/${locale}/my`;
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return fallback;
  try {
    const url = new URL(raw, 'https://studyclub.invalid');
    if (url.origin !== 'https://studyclub.invalid') return fallback;
    if (!/^\/(ko|en)(\/|$)/.test(url.pathname)) return fallback;
    if (/^\/(ko|en)\/(login|onboarding)(\/|$)/.test(url.pathname)) return fallback;
    // 템플릿이 `/` 로 시작하니 결과는 항상 비어 있지 않다 — `|| fallback` 은 닿지 않는 코드였다
    return `/${locale}${url.pathname.replace(/^\/(ko|en)/, '')}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

/**
 * 가입을 마친 뒤 디스코드 연결 단계를 건너뛰고 바로 원래 작성 창으로 돌아가는 목적인가(#621 PRD).
 * 행사 신청 · 문의 작성 · 개선 의견 남기기는 건너뛴다. 일반 가입 · 스터디 신청은 디스코드 연결 선택 · 안내를 거친다.
 */
export function skipsDiscordStep(next: string): boolean {
  try {
    const url = new URL(next, 'https://studyclub.invalid');
    const path = url.pathname.replace(/^\/(ko|en)(?=\/|$)/, '').replace(/\/$/, '');
    if (/^\/events\/[^/]+$/.test(path) && url.searchParams.get('apply') === '1') return true;
    if (path === '/my/feedbacks' && url.searchParams.get('write') === '1') return true;
    return url.searchParams.get('feedback') === 'idea';
  } catch {
    return false;
  }
}

/**
 * 신청하기 → 로그인·온보딩·디스코드 연결을 거치는 동안 「이 스터디 신청서를 열 의도」를 주소에 남긴다.
 * 상세로 돌아온 뒤 ApplyButton 이 소비하고 지운다 (새로고침 때 반복 방지).
 */
export function withApplyIntent(path: string): string {
  const url = new URL(path, 'https://studyclub.invalid');
  url.searchParams.set('apply', '1');
  return `${url.pathname}${url.search}${url.hash}`;
}

/** 신청 의도만 제거하고 상세 주소는 남긴다 — 「스터디 신청할 때 하기」 복귀용. */
export function withoutApplyIntent(path: string): string {
  const url = new URL(path, 'https://studyclub.invalid');
  url.searchParams.delete('apply');
  return `${url.pathname}${url.search}${url.hash}`;
}

export { zoneOffset } from '@studyclub/utils';

/** 서버 400 `필드명: 사유` 콤마 join 을 파싱한 뒤, 리뷰 합의 문구로 필드별 안내를 만든다. */
export type OnboardingFieldErrors = {
  realName?: string;
  jobTitle?: string;
  region?: string;
  nickname?: string;
  timeZone?: string;
  consent?: string;
};

const CONSENT_FIELDS = new Set(['age14Confirmed', 'termsOfServiceAgreed', 'privacyPolicyAgreed']);

/** `"nickname: 2~20자여야 합니다, timeZone: …"` → 필드별 사용자 문구. */
export function parseOnboardingFieldErrors(errorMessage: string, locale: Locale): OnboardingFieldErrors {
  const ko = locale === 'ko';
  const result: OnboardingFieldErrors = {};
  const parts = errorMessage
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  for (const part of parts) {
    const colon = part.indexOf(':');
    if (colon < 0) continue;
    const field = part.slice(0, colon).trim();
    const reason = part.slice(colon + 1).trim();

    if (field === 'realName' && !result.realName) {
      result.realName = ko ? '이름을 확인해 주세요' : 'Check your name.';
    } else if (field === 'jobTitle' && !result.jobTitle) {
      result.jobTitle = ko ? '직군을 확인해 주세요' : 'Check your role.';
    } else if ((field === 'countryCode' || field === 'city') && !result.region) {
      result.region = ko ? '국가와 도시를 다시 선택해 주세요' : 'Select your country and city again.';
    } else if (field === 'nickname' && !result.nickname) {
      result.nickname = mapNicknameServerReason(reason, ko);
    } else if (field === 'timeZone' && !result.timeZone) {
      result.timeZone = ko ? '시간대를 다시 선택해 주세요' : 'Choose a time zone again.';
    } else if (CONSENT_FIELDS.has(field) && !result.consent) {
      // 약관·연령 오류가 여러 개여도 하단 안내는 한 번만.
      result.consent = ko ? '필수 항목을 확인해 주세요.' : 'Confirm the required items to join.';
    }
  }
  return result;
}

function mapNicknameServerReason(reason: string, ko: boolean): string {
  const lower = reason.toLowerCase();
  if (!reason || /필수|required|empty|blank/i.test(reason)) {
    return ko ? '닉네임을 입력해 주세요' : 'Enter a nickname.';
  }
  if (/2\s*~\s*20|2~20|길이|length|자여야|characters?/i.test(reason)) {
    return ko ? '닉네임은 2~20자로 입력해 주세요' : 'Use 2 to 20 characters for your nickname.';
  }
  // 「밑줄만으로…」는 문자 규칙보다 먼저 — reason 에 '밑줄'이 들어 있어도 예약/불가 쪽으로 보낸다.
  if (/사용할 수 없는|예약|reserved|밑줄만|only[_ ]?underscore/i.test(reason) || lower.includes('account_')) {
    return ko ? '사용할 수 없는 닉네임입니다' : 'This nickname is reserved.';
  }
  if (/글자|숫자|밑줄|특수|문자|character|letter|underscore|emoji|공백|space/i.test(reason)) {
    return ko ? '글자·숫자·밑줄(_)만 사용할 수 있습니다' : 'Use only letters, numbers, and underscores (_).';
  }
  return ko ? '사용할 수 없는 닉네임입니다' : 'This nickname is reserved.';
}

export function hasOnboardingFieldErrors(errors: OnboardingFieldErrors): boolean {
  return Boolean(errors.realName || errors.jobTitle || errors.region || errors.nickname || errors.timeZone || errors.consent);
}
