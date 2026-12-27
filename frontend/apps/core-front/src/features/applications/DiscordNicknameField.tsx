'use client';

import { useId } from 'react';

import type { Locale } from '@studyclub/types';
import { Button, Input } from '@studyclub/ui';
import { RefreshCw } from 'lucide-react';

import { DISCORD_NICKNAME_MAX } from '@/features/applications/schema';
import { DISCORD_NICKNAME_EXAMPLE } from '@/features/profile/local-state';
import { t } from '@/lib/i18n';

export const DISCORD_NICKNAME_LABEL = '[스터디클럽] 디스코드 서버 별명';

export function DiscordNicknameField({
  locale,
  value,
  invalid,
  refreshing,
  error,
  onChange,
  onRefresh,
}: {
  locale: Locale;
  value?: string;
  invalid?: boolean;
  refreshing?: boolean;
  /** 새로고침 실패 문구. 있으면 안내 대신 보인다 */
  error?: string | null;
  onChange: (value: string) => void;
  onRefresh: () => void;
}) {
  const current = value ?? '';
  const hintId = useId();
  return (
    <div className='flex flex-col gap-1.5'>
      <div className='flex items-end gap-2'>
        <div className='min-w-0 flex-1'>
          <Input
            label={DISCORD_NICKNAME_LABEL}
            aria-describedby={hintId}
            required
            maxLength={DISCORD_NICKNAME_MAX}
            labelHint={`${current.length}/${DISCORD_NICKNAME_MAX}`}
            onChange={(event) => onChange(event.target.value)}
            aria-invalid={invalid ? 'true' : undefined}
            value={current}
            placeholder={DISCORD_NICKNAME_EXAMPLE}
          />
        </div>
        <Button variant='secondary' onClick={onRefresh} loading={refreshing} leadingIcon={<RefreshCw size={16} />}>
          {t({ ko: '새로고침', en: 'Refresh' }, locale)}
        </Button>
      </div>
      {error ? (
        <p id={hintId} role='alert' className='type-label-sm text-error-700'>
          {error}
        </p>
      ) : (
        <p id={hintId} className='type-label-sm text-fg-secondary'>
          {t(
            {
              ko: `직접 입력하거나 새로고침으로 프로필 별명을 다시 불러올 수 있어요. 예) ${DISCORD_NICKNAME_EXAMPLE}`,
              en: `Enter a nickname or press Refresh to reload it from your profile. e.g. ${DISCORD_NICKNAME_EXAMPLE}`,
            },
            locale,
          )}
        </p>
      )}
    </div>
  );
}
