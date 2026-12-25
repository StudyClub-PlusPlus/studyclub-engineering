'use client';

import { useEffect, useRef, useState } from 'react';

import { DISCORD_NICKNAME_MAX } from '@core/lib/apply-validation';
import { getDiscordOutcome } from '@core/lib/discord-preview';
import { DISCORD_NICKNAME_EXAMPLE, getDiscordNickname } from '@core/lib/me';
import { Button, Input } from '@studyclub/ui';
import { RefreshCw } from 'lucide-react';

export const DISCORD_NICKNAME_LABEL = '[스터디클럽] 디스코드 서버 별명';

/**
 * 신청 폼의 디스코드 서버 별명. 직접 입력하거나 「새로고침」 으로 다시 불러온다.
 * 새로고침은 디스코드를 다시 연동한다 — 창을 닫으면 조용히 두고, 실패하면 칸 아래에 알린다.
 * MAX 100 — ACCOUNT.DISCORD_NICKNAME VARCHAR(100)
 *
 * TODO(api): 새로고침 = POST /api/me/discord/link 뒤 GET /api/me
 */
export function DiscordNicknameField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  function refresh() {
    setRefreshing(true);
    setFailed(false);
    timer.current = setTimeout(() => {
      setRefreshing(false);
      const outcome = getDiscordOutcome();
      if (outcome === 'success') onChange(getDiscordNickname() ?? DISCORD_NICKNAME_EXAMPLE);
      else setFailed(outcome === 'error');
    }, 600);
  }

  return (
    <div>
      <div className='flex flex-col items-end gap-2 sm:flex-row'>
        <div className='w-full min-w-0 sm:flex-1'>
          <Input
            label={DISCORD_NICKNAME_LABEL}
            required
            value={value}
            maxLength={DISCORD_NICKNAME_MAX}
            labelHint={`${value.length}/${DISCORD_NICKNAME_MAX}`}
            onChange={(ev) => {
              setFailed(false);
              onChange(ev.target.value);
            }}
            placeholder={DISCORD_NICKNAME_EXAMPLE}
            help={`예) ${DISCORD_NICKNAME_EXAMPLE}. 직접 입력하거나, 디스코드에서 바꾼 별명은 「새로고침」으로 불러옵니다.`}
          />
        </div>
        <Button variant='secondary' leadingIcon={<RefreshCw />} loading={refreshing} onClick={refresh}>
          새로고침
        </Button>
      </div>
      {failed && (
        <p role='alert' className='mt-2 type-label-sm text-error-700'>
          별명을 불러오지 못했습니다. 다시 누르거나 직접 입력해 주세요.
        </p>
      )}
    </div>
  );
}
