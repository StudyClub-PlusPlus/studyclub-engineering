'use client';

import { Input } from '@studyclub/ui';

import { DISCORD_NICKNAME_MAX } from '@/features/applications/schema';
import { DISCORD_NICKNAME_EXAMPLE } from '@/features/profile/local-state';

export const DISCORD_NICKNAME_LABEL = '[스터디클럽] 디스코드 서버 별명';

/**
 * 신청 폼의 디스코드 서버 별명 칸.
 * 계정에 값이 있으면(연동할 때 디스코드에서 받아 둔 값) 그 값으로 채우고, 지원자가 고칠 수 있다.
 * MAX 100 — ACCOUNT.DISCORD_NICKNAME VARCHAR(100)
 */
export function DiscordNicknameField({
  value,
  invalid,
  onChange,
}: {
  value?: string;
  invalid?: boolean;
  onChange: (value: string) => void;
}) {
  const current = value ?? '';
  return (
    <Input
      label={DISCORD_NICKNAME_LABEL}
      required
      aria-invalid={invalid ? 'true' : undefined}
      value={current}
      maxLength={DISCORD_NICKNAME_MAX}
      labelHint={`${current.length}/${DISCORD_NICKNAME_MAX}`}
      onChange={(ev) => onChange(ev.target.value)}
      placeholder={DISCORD_NICKNAME_EXAMPLE}
    />
  );
}
