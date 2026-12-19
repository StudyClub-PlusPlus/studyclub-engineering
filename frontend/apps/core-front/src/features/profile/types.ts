/** PATCH /api/me 요청 바디. 여섯 항목 모두 필수 — 부분 갱신이 없다. */
export type ProfilePayload = {
  nickname: string;
  realName: string;
  /** 프리셋 코드 또는 직접 입력 원문 */
  jobTitle: string;
  countryCode: string;
  /** 표준 영문 도시 이름 */
  city: string;
  timeZone: string;
};

/** 마케팅 수신 동의 현재 값. 동의 기록이 없으면 `agreedAt` 은 null 이다. */
export type MarketingConsent = { agreed: boolean; agreedAt: string | null };
