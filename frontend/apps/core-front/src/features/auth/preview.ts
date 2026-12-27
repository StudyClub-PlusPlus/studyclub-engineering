'use client';

import { getUser, setUser, type SessionUser } from '@/features/auth/auth';

/**
 * 프로토타입 미리보기 세션 — **로컬 개발 서버에서만** 쓰인다.
 *
 * 구글 OAuth 키가 로컬에 없어 실제 로그인을 할 수 없는데, 마이페이지는 로그인해야 보이는
 * 화면이라 기획·디자인 검토를 할 방법이 없다. 개발팀이 만든 로그인 게이트는 손대지 않는다.
 */
export const IS_DEV = process.env.NODE_ENV === 'development';

/** 미리보기 세션 식별자. 실제 회원은 서버가 발급한 양수 id 를 갖는다. */
const PREVIEW_ID = 0;

export const PREVIEW_USER: SessionUser = {
  id: PREVIEW_ID,
  email: 'jiwon@example.com',
  nickname: '지원',
  picture: null,
  role: 'MEMBER',
  timeZone: 'Asia/Seoul',
  onboardingCompletedAt: '2026-01-01T00:00:00Z',
  profileCompleted: true,
};

export function isPreview(user: SessionUser | null): boolean {
  return user?.id === PREVIEW_ID;
}

/**
 * 저장된 미리보기 세션을 현재 정의로 맞춘다.
 * 예전에 열어본 브라우저에는 옛 이름이 남아 있어, 더미를 바꿔도 화면이 그대로다.
 */
export function syncPreview(): SessionUser | null {
  const u = getUser();
  if (!isPreview(u)) return u;
  if (u!.nickname !== PREVIEW_USER.nickname || u!.email !== PREVIEW_USER.email) {
    setUser(PREVIEW_USER);
    return PREVIEW_USER;
  }
  return u;
}

/** 미리보기로 들어간다 — 세션만 넣는다. 화면 데이터는 MSW(켜 둔 핸들러)나 API 가 준다. */
export function enterPreview() {
  setUser(PREVIEW_USER);
  // 미들웨어가 존재 여부만 보는 게이트 쿠키. 서버가 발급하는 진짜 토큰이 아니다.
  document.cookie = 'sc_access_token=dev-preview; path=/';
}
