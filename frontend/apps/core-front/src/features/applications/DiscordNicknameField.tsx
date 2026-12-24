'use client';

import type { Locale } from '@studyclub/types';
import { Input } from '@studyclub/ui';

import { DISCORD_NICKNAME_MAX } from '@/features/applications/schema';
import { DISCORD_NICKNAME_EXAMPLE } from '@/features/profile/local-state';
import { t } from '@/lib/i18n';

export const DISCORD_NICKNAME_LABEL = '[스터디클럽] 디스코드 서버 별명';

/**
 * 신청 폼의 디스코드 서버 별명 칸.
 * 계정에 값이 있으면(연동할 때 디스코드에서 받아 둔 값) 그 값으로 채우고, 지원자가 고칠 수 있다.
 * MAX 100 — ACCOUNT.DISCORD_NICKNAME VARCHAR(100)
 */
export function DiscordNicknameField({
  locale,
  value,
  invalid,
  onChange,
}: {
  locale: Locale;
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
      // 계정 별명이 채워지면 자리 표시가 안 보여 예시를 칸 아래에 둔다
      helper={t({ ko: `예) ${DISCORD_NICKNAME_EXAMPLE}`, en: `e.g. ${DISCORD_NICKNAME_EXAMPLE}` }, locale)}
    />
  );
}
