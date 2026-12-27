const KEY_PREFIX = 'sc_profile_completion_draft_';

/** 회원마다 따로 둔다 — 같은 탭에서 다른 회원이 로그인해도 앞사람의 실명 · 지역이 채워지지 않게. */
function draftKey(accountId: number): string {
  return `${KEY_PREFIX}${accountId}`;
}

export type ProfileDraft = {
  realName: string;
  jobSelection: string;
  jobCustom: string;
  countryCode: string;
  city: string;
};

const FIELDS = ['realName', 'jobSelection', 'jobCustom', 'countryCode', 'city'] as const;

/** 서버 오류 · 세션 만료에도 입력하던 값을 잃지 않게 탭이 살아 있는 동안만 보관한다. */
export function readProfileDraft(accountId: number): ProfileDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const value: unknown = JSON.parse(window.sessionStorage.getItem(draftKey(accountId)) ?? 'null');
    if (!value || typeof value !== 'object') return null;
    const record = value as Record<string, unknown>;
    return FIELDS.every((field) => typeof record[field] === 'string') ? (record as unknown as ProfileDraft) : null;
  } catch {
    return null;
  }
}

export function saveProfileDraft(accountId: number, draft: ProfileDraft) {
  try {
    window.sessionStorage.setItem(draftKey(accountId), JSON.stringify(draft));
  } catch {
    // 저장소를 못 쓰면 화면 상태로만 유지한다
  }
}

export function clearProfileDraft(accountId: number) {
  try {
    window.sessionStorage.removeItem(draftKey(accountId));
  } catch {
    // optional
  }
}

/**
 * 로그아웃 · 탈퇴 — 이 탭에 남은 모든 회원의 초안을 지운다.
 * 401 로 세션만 끊긴 경우(`clearSession`)에는 부르지 않는다 — 다시 로그인하면 입력하던 값을 되살려야 해서.
 */
export function clearAllProfileDrafts() {
  if (typeof window === 'undefined') return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const key = window.sessionStorage.key(i);
      if (key?.startsWith(KEY_PREFIX)) keys.push(key);
    }
    keys.forEach((key) => window.sessionStorage.removeItem(key));
  } catch {
    // optional
  }
}
