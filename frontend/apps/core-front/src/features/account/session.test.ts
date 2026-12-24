// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import { toSessionUser } from './session';
import type { Account } from './types';
import { getUser } from '@/features/auth/auth';
import { socialLoginResponseSchema } from '@/features/auth/response-schema';

const account = {
  id: 7,
  email: 'crew@example.com',
  nickname: '크루',
  picture: null,
  role: 'MEMBER',
  timeZone: 'Asia/Seoul',
  onboardingCompletedAt: '2026-01-01T00:00:00Z',
  profileCompleted: true,
  realName: '홍길동',
  jobTitle: '백엔드',
  countryCode: 'KR',
  city: 'Seoul',
  discordNickname: '홍길동/백엔드/서울',
} as unknown as Account;

afterEach(() => window.localStorage.clear());

// 디스코드 서버 별명은 실명·직군·도시를 합친 값이다 — 실명·직군·지역을 브라우저에 두지 않는 규칙과 같이 세션에도 두지 않는다
describe('세션에 담는 값 (리뷰 5)', () => {
  it('서버 응답에서 세션을 만들 때 디스코드 별명을 담지 않는다', () => {
    const user = toSessionUser(account);

    expect(user).not.toHaveProperty('discordNickname');
    expect(JSON.stringify(user)).not.toContain('홍길동');
    expect(JSON.stringify(user)).not.toContain('백엔드');
  });

  it('로그인 응답에 별명이 와도 세션 모양에서 걸러진다', () => {
    const parsed = socialLoginResponseSchema.parse({
      accessToken: 'token',
      account: { id: 7, email: 'crew@example.com', nickname: null, picture: null, role: 'MEMBER', discordNickname: '홍길동/백엔드/서울' },
    });

    expect(parsed.account).not.toHaveProperty('discordNickname');
  });

  it('이전 버전이 저장해 둔 세션에서도 읽을 때 별명이 사라진다', () => {
    window.localStorage.setItem(
      'sc_user',
      JSON.stringify({ id: 7, email: 'crew@example.com', nickname: '크루', picture: null, role: 'MEMBER', discordNickname: '홍길동/백엔드/서울' }),
    );

    expect(getUser()).not.toHaveProperty('discordNickname');
  });
});
