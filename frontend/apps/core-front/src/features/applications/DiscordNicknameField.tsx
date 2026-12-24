'use client';

import { useState } from 'react';

import type { Locale } from '@studyclub/types';
import { Button, Input } from '@studyclub/ui';
import { RefreshCw } from 'lucide-react';

import { DISCORD_NICKNAME_MAX } from '@/features/applications/schema';
import { getUser } from '@/features/auth/auth';
import {
  DISCORD_LINK_READY,
  DiscordPopupError,
  refreshDiscordNickname,
  requestDiscordCode,
} from '@/features/profile/discord';
import { DISCORD_NICKNAME_EXAMPLE } from '@/features/profile/local-state';
import { ApiError } from '@/lib/http';
import { t } from '@/lib/i18n';

export const DISCORD_NICKNAME_LABEL = '[스터디클럽] 디스코드 서버 별명';

/** null 이면 알릴 것이 없다 — 지원자가 디스코드 창을 직접 닫았다 */
function refreshErrorText(e: unknown): { ko: string; en: string } | null {
  if (e instanceof DiscordPopupError) {
    if (e.reason === 'cancelled') return null;
    return {
      ko: '디스코드 창이 차단되었습니다. 팝업을 허용한 뒤 다시 눌러 주세요.',
      en: 'The Discord window was blocked. Allow pop-ups and try again.',
    };
  }
  if (e instanceof ApiError && e.status === 409) {
    return {
      ko: '연결한 디스코드 계정으로 로그인한 뒤 다시 눌러 주세요.',
      en: 'Sign in to Discord with the connected account and try again.',
    };
  }
  return {
    ko: '별명을 불러오지 못했습니다. 다시 누르거나 직접 입력해 주세요.',
    en: 'Could not load your nickname. Try again or type it in.',
  };
}

/**
 * 신청 폼의 디스코드 서버 별명 칸. 직접 입력하거나 「새로고침」 으로 디스코드에서 다시 받는다.
 * 새로고침은 디스코드 연동을 한 번 더 한다 — 서버가 별명을 읽는 길이 연동뿐이다.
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
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<{ ko: string; en: string } | null>(null);

  async function refresh() {
    const user = getUser();
    if (!user) return;
    // 팝업 차단을 피하려면 await 전에 연다
    const code = requestDiscordCode();
    setRefreshing(true);
    setRefreshError(null);
    try {
      const nick = await refreshDiscordNickname(user.id, code);
      if (nick) onChange(nick);
    } catch (e) {
      setRefreshError(refreshErrorText(e));
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div>
      <div className='flex flex-col items-end gap-2 sm:flex-row'>
        <div className='w-full min-w-0 sm:flex-1'>
          <Input
            label={DISCORD_NICKNAME_LABEL}
            required
            aria-invalid={invalid ? 'true' : undefined}
            value={current}
            maxLength={DISCORD_NICKNAME_MAX}
            labelHint={`${current.length}/${DISCORD_NICKNAME_MAX}`}
            onChange={(ev) => {
              setRefreshError(null);
              onChange(ev.target.value);
            }}
            placeholder={DISCORD_NICKNAME_EXAMPLE}
            help={t(
              {
                ko: `예) ${DISCORD_NICKNAME_EXAMPLE}. 직접 입력하거나, 디스코드에서 바꾼 별명은 「새로고침」으로 불러옵니다.`,
                en: `e.g. ${DISCORD_NICKNAME_EXAMPLE}. Type it in, or press Refresh to load the nickname you changed on Discord.`,
              },
              locale,
            )}
          />
        </div>
        {DISCORD_LINK_READY && (
          <Button variant='secondary' leadingIcon={<RefreshCw />} loading={refreshing} onClick={() => void refresh()}>
            {t({ ko: '새로고침', en: 'Refresh' }, locale)}
          </Button>
        )}
      </div>
      {refreshError && (
        <p role='alert' className='mt-2 type-label-sm text-error-700'>
          {t(refreshError, locale)}
        </p>
      )}
    </div>
  );
}
