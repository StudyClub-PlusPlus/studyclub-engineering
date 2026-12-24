'use client';

import { DISCORD_NICKNAME_MAX } from '@core/lib/apply-validation';
import { DISCORD_NICKNAME_EXAMPLE, getDiscordNickname } from '@core/lib/me';
import { Button, Input } from '@studyclub/ui';
import { RefreshCw } from 'lucide-react';

export const DISCORD_NICKNAME_LABEL = '[스터디클럽] 디스코드 서버 별명';

/**
 * 신청 폼의 디스코드 서버 별명. 직접 입력하거나 「새로고침」 으로 다시 불러온다.
 * MAX 100 — ACCOUNT.DISCORD_NICKNAME VARCHAR(100)
 *
 * TODO(api): 새로고침 = POST /api/me/discord/link 뒤 GET /api/me
 */
export function DiscordNicknameField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className='flex flex-col items-end gap-2 sm:flex-row'>
      <div className='w-full min-w-0 sm:flex-1'>
        <Input
          label={DISCORD_NICKNAME_LABEL}
          required
          value={value}
          maxLength={DISCORD_NICKNAME_MAX}
          labelHint={`${value.length}/${DISCORD_NICKNAME_MAX}`}
          onChange={(ev) => onChange(ev.target.value)}
          placeholder={DISCORD_NICKNAME_EXAMPLE}
          help={`예) ${DISCORD_NICKNAME_EXAMPLE}. 직접 입력하거나, 디스코드에서 바꾼 별명은 「새로고침」으로 불러옵니다.`}
        />
      </div>
      <Button
        variant='secondary'
        leadingIcon={<RefreshCw />}
        onClick={() => onChange(getDiscordNickname() ?? DISCORD_NICKNAME_EXAMPLE)}
      >
        새로고침
      </Button>
    </div>
  );
}
