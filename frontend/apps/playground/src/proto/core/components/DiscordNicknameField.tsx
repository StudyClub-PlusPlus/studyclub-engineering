'use client';

import type { Locale } from '@core/lib/content';
import { t } from '@core/lib/i18n';
import { DISCORD_NICKNAME_EXAMPLE } from '@core/lib/me';
import { Button, Input } from '@studyclub/ui';
import { RefreshCw } from 'lucide-react';

export const DISCORD_NICKNAME_LABEL = '[스터디클럽] 디스코드 서버 별명';

/**
 * 신청 폼의 디스코드 서버 별명 칸 — core-front 와 동일하게 읽기 전용 + 「새로고침」 버튼 + 안내 문구로 구성한다.
 */
export function DiscordNicknameField({
  locale = 'ko',
  stored,
  value,
  disabled,
  onRefresh,
}: {
  locale?: Locale;
  stored?: string;
  value?: string;
  disabled?: boolean;
  onRefresh?: () => void;
}) {
  const current = value ?? stored ?? '';
  return (
    <div className='flex flex-col gap-1.5'>
      <div className='flex items-end gap-2'>
        <div className='min-w-0 flex-1'>
          <Input
            label={DISCORD_NICKNAME_LABEL}
            required
            readOnly
            disabled={disabled}
            value={current}
            placeholder={t({ ko: '새로고침을 눌러 불러와 주세요', en: 'Press Refresh to load it' }, locale)}
          />
        </div>
        <Button
          type='button'
          variant='secondary'
          disabled={disabled}
          onClick={onRefresh}
          leadingIcon={<RefreshCw size={16} />}
        >
          {t({ ko: '새로고침', en: 'Refresh' }, locale)}
        </Button>
      </div>
      <p className='whitespace-pre-line type-label-sm text-fg-secondary'>
        {t(
          {
            ko: `스터디클럽 디스코드 서버의 별명입니다. 바꾸려면 디스코드에서 별명을 고친 뒤 새로고침해 주세요.\n예) ${DISCORD_NICKNAME_EXAMPLE}`,
            en: `Your nickname on the StudyClub Discord server. To change it, edit it in Discord and press Refresh.\ne.g. ${DISCORD_NICKNAME_EXAMPLE}`,
          },
          locale,
        )}
      </p>
    </div>
  );
}
