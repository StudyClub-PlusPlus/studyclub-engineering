/**
 * 신청서를 쓰다가 로그인 · 온보딩 · 보충 입력 · 디스코드 연동으로 나가야 할 때 쓰던 내용을 잠시 보관한다.
 * 같은 탭에서 신청 흐름(`?apply=1`)으로 돌아와 폼을 열면 한 번 복원하고 지운다.
 */
export type ApplyDraft = {
  agreed: boolean;
  days: string[];
  discordNickname: string;
  answers: Record<string, string | string[]>;
  otherSelected: Record<string, boolean>;
  otherTexts: Record<string, string>;
};

const KEY_PREFIX = 'sc_apply_draft_';

/** 회원마다 따로 둔다 — 같은 탭에서 다른 회원이 로그인해도 앞사람이 쓰던 신청서 답이 복원되지 않게. */
const key = (accountId: number, studyId: number) => `${KEY_PREFIX}${accountId}_${studyId}`;

export function saveApplyDraft(accountId: number, studyId: number, draft: ApplyDraft) {
  try {
    // 디스코드 별명에는 이름·직군·도시가 들어 있다 — 초안에 두지 않고 폼을 다시 열 때 서버 값을 받는다
    window.sessionStorage.setItem(key(accountId, studyId), JSON.stringify({ ...draft, discordNickname: '' }));
  } catch {
    // 저장소를 못 쓰면 이어 쓰지 못할 뿐 신청 흐름은 그대로 간다
  }
}

/** 읽으면서 지운다 — 한 번 복원하면 끝이다. */
export function takeApplyDraft(accountId: number, studyId: number): ApplyDraft | null {
  try {
    const raw = window.sessionStorage.getItem(key(accountId, studyId));
    if (!raw) return null;
    window.sessionStorage.removeItem(key(accountId, studyId));
    const value = JSON.parse(raw) as Partial<ApplyDraft> | null;
    if (!value || typeof value !== 'object' || !Array.isArray(value.days)) return null;
    return {
      agreed: Boolean(value.agreed),
      days: value.days.filter((day): day is string => typeof day === 'string'),
      discordNickname: '',
      answers: value.answers && typeof value.answers === 'object' ? value.answers : {},
      otherSelected: value.otherSelected && typeof value.otherSelected === 'object' ? value.otherSelected : {},
      otherTexts: value.otherTexts && typeof value.otherTexts === 'object' ? value.otherTexts : {},
    };
  } catch {
    return null;
  }
}

/** 로그아웃 · 탈퇴 — 이 탭에 남은 모든 회원의 신청서 초안을 지운다. */
export function clearAllApplyDrafts() {
  if (typeof window === 'undefined') return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const name = window.sessionStorage.key(i);
      if (name?.startsWith(KEY_PREFIX)) keys.push(name);
    }
    keys.forEach((name) => window.sessionStorage.removeItem(name));
  } catch {
    // optional
  }
}
