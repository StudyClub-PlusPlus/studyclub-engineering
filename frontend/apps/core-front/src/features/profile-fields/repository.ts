import { accountSchema } from '@/features/account/response-schema';
import type { Account } from '@/features/account/types';
import { http } from '@/lib/http';

/** POST /api/me/profile-completion — 기존 회원 보충 입력. 닉네임·시간대는 받지 않는다. */
export type ProfileCompletionPayload = {
  realName: string;
  jobTitle: string;
  countryCode: string;
  city: string;
  additionalPrivacyAgreed: boolean;
  /** 디스코드 연동 회원만 보낸다. 서버가 연동 여부로 필수 여부를 판정한다 */
  thirdPartyTransferAgreed?: boolean;
};

export function completeProfile(payload: ProfileCompletionPayload): Promise<Account> {
  return http('/api/me/profile-completion', accountSchema, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}
