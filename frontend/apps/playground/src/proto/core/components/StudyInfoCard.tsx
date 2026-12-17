'use client';

import { useId, useState, type ReactNode } from 'react';

import { RulesEditor } from '@core/components/RulesEditor';
import { DiscordGlyph, cx, Button, IconButton, ButtonLink } from '@studyclub/ui';
import { ChevronDown, FolderOpen } from 'lucide-react';

/** 정보 카드의 바로가기 — 아이콘과 이름만 보이고 새 창으로 연다. 주소는 가리키면 보인다. */
/**
 * 스터디 정보 카드 — 구글 시트 머리(스터디 시간 · 네비게이터 · 디스코드 · 자료실)와 스터디 규칙.
 *
 * 사용자 사이트 스터디 일정(내 분반)과 백오피스 일정 탭(고른 반)이 같은 카드를 쓴다.
 * 무엇을 보일지는 부르는 쪽이 정한다 — 카드는 받은 값을 그릴 뿐이다.
 *
 * 번호는 `anno` 하나를 받아 카드 · `-1` 규칙 · `-2` 접기 · `-3` 시간 수정으로 붙인다.
 * `leadingAction` 은 오른쪽 바로가기 줄의 맨 앞(「디스코드」 왼쪽)에 붙는다 — 사용자 사이트 캡틴의 「백오피스 출석부」.
 */
export function StudyInfoCard({
  time,
  onEditTime,
  navigator,
  leadLabel = '네비게이터',
  leadingAction,
  discordHref,
  driveHref,
  rulesKey,
  rulesPlaceholder,
  showPendingLinks = false,
  canEdit,
  onDirtyChange,
  anno,
  className,
}: {
  /** 정규 시간. 사용자 사이트는 프로필 시간과 설명 버튼을 함께 넘긴다. 없으면 칸을 두지 않는다(클럽 — 모임 시각이 없다). */
  time?: ReactNode;
  /** 있으면 스터디 시간 옆에 「수정」을 둔다 — 백오피스 일정 탭만. */
  onEditTime?: () => void;
  /** 네비게이터 이름. 비었으면 부르는 쪽이 「미지정」 등으로 넘긴다. undefined 면 칸을 두지 않는다(클럽 — 네비게이터가 없다). */
  navigator?: string;
  /** `navigator` 칸의 이름표 — 클럽은 네비게이터가 없어 「캡틴」 */
  leadLabel?: string;
  /** 바로가기 줄 맨 앞(「디스코드」 왼쪽)에 붙일 버튼. */
  leadingAction?: ReactNode;
  /** 비면 그 버튼을 두지 않는다. */
  discordHref?: string;
  driveHref?: string;
  /** 분반 규칙의 저장 키. */
  rulesKey: string;
  /** 빈 규칙 칸의 예시. 없으면 스터디의 발표 규칙 예시 */
  rulesPlaceholder?: string;
  /** 빈 주소를 「… 링크는 아직 준비 중입니다」로 알린다 — 사용자 사이트만. 백오피스는 그 주소를 고치는 곳이다 */
  showPendingLinks?: boolean;
  canEdit: boolean;
  onDirtyChange: (dirty: boolean) => void;
  anno: string;
  className?: string;
}) {
  /** 카드 접기 — 처음엔 펼친다. 접으면 머리 줄(시간 · 네비게이터 · 바로가기)만 남는다. */
  const [expanded, setExpanded] = useState(true);
  const bodyId = useId();
  const pendingLinks = [!discordHref && '디스코드', !driveHref && '자료실'].filter(Boolean).join(' · ');

  return (
    <section data-anno={anno} className={cx('card px-5 py-4', className)}>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <dl className='flex flex-wrap items-center gap-x-6 gap-y-1 type-body-sm'>
          {time !== undefined && (
            <div className='flex min-w-0 items-center gap-2'>
              <dt className='shrink-0 text-fg-muted'>스터디 시간</dt>
              <dd className='min-w-0 tnum font-semibold text-fg'>{time}</dd>
              {onEditTime && (
                <dd>
                  <Button
                    type='button'
                    variant='tertiary'
                    size='sm'
                    data-anno={`${anno}-3`}
                    aria-label='스터디 시간 수정'
                    onClick={onEditTime}
                  >
                    수정
                  </Button>
                </dd>
              )}
            </div>
          )}
          {navigator !== undefined && (
            <div className='flex items-center gap-2'>
              <dt className='text-fg-muted'>{leadLabel}</dt>
              <dd className='font-semibold text-fg'>{navigator}</dd>
            </div>
          )}
        </dl>
        {/* 시트 머리에 적어 두던 두 주소. 참가자·운영자에게만 보이는 화면이라 그대로 연다 (share 09-30) */}
        <div className='flex flex-wrap gap-1.5'>
          {leadingAction}
          {discordHref && (
            <ButtonLink
              href={discordHref}
              external
              variant='secondary'
              size='sm'
              title={discordHref}
              leadingIcon={<DiscordGlyph />}
            >
              디스코드
            </ButtonLink>
          )}
          {driveHref && (
            <ButtonLink
              href={driveHref}
              external
              variant='secondary'
              size='sm'
              title={driveHref}
              leadingIcon={<FolderOpen strokeWidth={1.75} aria-hidden />}
            >
              자료실
            </ButtonLink>
          )}
          {showPendingLinks && pendingLinks && (
            <span className='self-center type-label-sm text-fg-muted'>{pendingLinks} 링크는 아직 준비 중입니다</span>
          )}
          <IconButton
            variant='tertiary'
            size='sm'
            data-anno={`${anno}-2`}
            aria-expanded={expanded}
            aria-controls={bodyId}
            aria-label='스터디 규칙'
            title={expanded ? '접기' : '펼치기'}
            onClick={() => setExpanded((v) => !v)}
            icon={<ChevronDown className={cx('transition-transform', expanded && 'rotate-180')} />}
          />
        </div>
      </div>

      {/* 접어도 본문을 지우지 않고 숨긴다 — aria-controls 가 가리킬 곳이 늘 있고, 저장하지 않은 글도 남는다 */}
      <div id={bodyId} hidden={!expanded} data-anno={`${anno}-1`} className='mt-3 border-t border-border pt-3'>
        <RulesEditor
          storeKey={rulesKey}
          canEdit={canEdit}
          onDirtyChange={onDirtyChange}
          placeholder={rulesPlaceholder}
        />
      </div>
    </section>
  );
}
