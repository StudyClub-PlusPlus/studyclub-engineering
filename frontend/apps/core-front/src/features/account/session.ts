import type { Account } from './types';
import type { SessionUser } from '@/features/auth/auth';

/** 서버 응답에서 세션에 담는 값만 고른다 — 실명·직군·지역은 세션에 두지 않고 필요할 때 `GET /api/me` 로 받는다. */
export function toSessionUser(account: Account, previous?: SessionUser | null): SessionUser {
  return {
    id: account.id,
    email: account.email,
    nickname: account.nickname,
    picture: account.picture,
    role: account.role,
    timeZone: account.timeZone,
    onboardingCompletedAt: account.onboardingCompletedAt,
    discordNickname: account.discordNickname ?? previous?.discordNickname,
    profileCompleted: account.profileCompleted,
  };
}
