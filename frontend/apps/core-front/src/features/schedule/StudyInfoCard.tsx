'use client';

import { useEffect, useRef, useState } from 'react';

import { zodResolver } from '@hookform/resolvers/zod';
import type { Study } from '@studyclub/types';
import { Button, DiscordGlyph, Textarea, IconButton, ButtonLink } from '@studyclub/ui';
import { ChevronDown, FolderOpen } from 'lucide-react';
import { useForm } from 'react-hook-form';

import { rulesSchema, type RulesValues } from './rules-schema';
import { useDisplayTimeZone } from '@/features/profile/use-display-timezone';
import { redirectIfProfileMissing, redirectIfProfileRequired } from '@/features/profile-fields/errors';
import {
  canOpenDiscord,
  canOpenDrive,
  discordUrl,
  dowOf,
  driveUrl,
  isKickoff,
  type NavigatorGroup,
} from '@/features/schedule/meetings';
import { apiMeetingsOf } from '@/features/schedule/model';
import { useStudyMeetings } from '@/features/schedule/queries';
import { regularScheduleDisplay } from '@/features/schedule/regular-schedule';
import { RegularTime } from '@/features/schedule/RegularTime';
import { saveStudyRules } from '@/features/schedule/repository';
import { track } from '@/lib/analytics';

// 규칙은 비어서 시작한다(서버 기본값 없음). 예시는 고치는 사람의 빈 칸에만 보여 실제 규칙처럼 읽히지 않게 한다
const RULES_PLACEHOLDER = '예: 각 회차 발표자는 두 명입니다. 발표 1시간, Q&A 20분입니다.';
// 클럽은 발표가 없다. 하루를 언제부터 세는지를 규칙에 적는다 (POL-0012)
const CLUB_RULES_PLACEHOLDER = '예: 하루는 새벽 4시부터 셉니다.';

export function StudyInfoCard({
  study,
  group,
  groupId,
  canEdit,
  onDirty,
  discordChannelUrl,
  driveUrlOverride,
  navigatorName,
  initialRules,
  leadingAction,
  captainName,
}: {
  study: Study;
  group: NavigatorGroup;
  groupId: number;
  canEdit: boolean;
  onDirty: (dirty: boolean) => void;
  discordChannelUrl?: string | null;
  driveUrlOverride?: string | null;
  navigatorName?: string | null;
  initialRules?: string | null;
  /** 바로가기 줄 맨 앞(「디스코드」 왼쪽)에 붙일 버튼 — 캡틴의 「백오피스 출석부」 (10-18 D4). */
  leadingAction?: React.ReactNode;
  /** 클럽 기수 — 모임 시각이 없고 네비게이터도 없어 그 자리에 캡틴을 보인다 (ST-044). undefined 면 스터디. */
  captainName?: string | null;
}) {
  const club = captainName !== undefined;
  // 휴대폰에서는 접은 채 시작한다 — 펼친 카드가 표를 첫 화면 밖으로 민다. 서버 렌더와 맞추려고 처음엔 펼쳐 두고, 붙은 뒤에 접는다
  const [open, setOpen] = useState(true);
  useEffect(() => {
    if (window.matchMedia?.('(max-width: 639px)').matches) setOpen(false);
  }, []);
  const [rulesExpanded, setRulesExpanded] = useState(false);
  const { watch, setValue, getValues, reset, handleSubmit, formState } = useForm<RulesValues>({
    defaultValues: { rules: initialRules ?? '' },
    resolver: zodResolver(rulesSchema),
  });
  const rules = watch('rules');
  const saved = formState.defaultValues?.rules ?? '';
  const setRules = (value: string) => setValue('rules', value, { shouldDirty: true, shouldValidate: true });
  /** 규칙 저장 중 · 실패 문구 — 두 번 눌러 같은 요청이 두 번 가지 않게 잠근다. */
  const [savingRules, setSavingRules] = useState(false);
  const [rulesError, setRulesError] = useState<string | null>(null);
  const rulesRef = useRef<HTMLParagraphElement>(null);
  const [rulesOverflows, setRulesOverflows] = useState(false);

  useEffect(() => {
    const el = rulesRef.current;
    if (!el || rulesExpanded) return;
    const id = requestAnimationFrame(() => {
      setRulesOverflows(el.scrollHeight > el.clientHeight);
    });
    return () => cancelAnimationFrame(id);
  }, [rules, rulesExpanded]);
  const viewerZone = useDisplayTimeZone();
  const { data: meetingData } = useStudyMeetings(Number(study.id), groupId);
  const meetings = apiMeetingsOf(meetingData, group);
  const first = meetings.find((m) => !isKickoff(m));
  // 반에 시작 시각이 없으면(백오피스에서 안 정함) 첫 정규 회차의 시각을 쓴다 — 요일과 같은 방식
  const startAt = group.startAt || first?.time || '';
  const time = regularScheduleDisplay(
    { ...group, startAt, weekdays: group.weekdays ?? (first ? [dowOf(first.date)] : []) },
    meetings,
    viewerZone,
  );
  // 네비게이터가 없으면 스터디를 연 캡틴이 맡는다 — 역할 이름으로 적는다 (POL-0001)
  const navigator = navigatorName ?? study.lead ?? '캡틴';
  const hasDiscord = discordChannelUrl != null ? !!discordChannelUrl : canOpenDiscord(study);
  const discordHref = discordChannelUrl ?? discordUrl(study);
  const hasDrive = driveUrlOverride != null ? !!driveUrlOverride : canOpenDrive(study);
  const driveHref = driveUrlOverride ?? driveUrl(study);
  const showDiscord = hasDiscord && !!discordHref;
  const showDrive = hasDrive && !!driveHref;
  const pendingLinks = [!showDiscord && '디스코드', !showDrive && '자료실'].filter(Boolean).join(' · ');

  return (
    <section className='card px-5 py-4'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <dl className='flex flex-wrap gap-x-6 gap-y-1 type-body-sm'>
          {club ? (
            <div className='flex gap-2'>
              <dt className='text-fg-muted'>캡틴</dt>
              <dd className='font-semibold text-fg'>{captainName ?? '-'}</dd>
            </div>
          ) : (
            <>
              <div className='flex min-w-0 gap-2'>
                <dt className='shrink-0 text-fg-muted'>스터디 시간</dt>
                <dd className='min-w-0 tnum font-semibold text-fg'>
                  {startAt ? <RegularTime summary={time} /> : '미정'}
                </dd>
              </div>
              <div className='flex gap-2'>
                <dt className='text-fg-muted'>네비게이터</dt>
                <dd className='font-semibold text-fg'>{navigator}</dd>
              </div>
            </>
          )}
        </dl>
        <div className='flex w-full items-center justify-between gap-1.5 sm:w-auto sm:justify-start'>
          <div className='flex flex-wrap items-center gap-1.5'>
            {leadingAction}
            {showDiscord && (
              <ButtonLink
                href={discordHref}
                external
                variant='secondary'
                size='sm'
                title={discordHref}
                leadingIcon={<DiscordGlyph />}
                onClick={() => track({ name: 'Study Discord Opened', props: { study_id: String(study.id) } })}
              >
                디스코드
              </ButtonLink>
            )}
            {showDrive && (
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
            {pendingLinks && (
              <span className='type-label-sm text-fg-muted'>{pendingLinks} 링크는 아직 준비 중입니다</span>
            )}
          </div>
          <IconButton
            variant='tertiary'
            size='sm'
            aria-label='스터디 규칙'
            aria-expanded={open}
            title={open ? '접기' : '펼치기'}
            onClick={() => setOpen((v) => !v)}
            icon={<ChevronDown className={`transition-transform${open ? ' rotate-180' : ''}`} />}
            className='ml-auto sm:ml-0'
          />
        </div>
      </div>

      <div hidden={!open} className='mt-3 border-t border-border pt-3'>
        <div className='flex items-center justify-between'>
          <h2 className='type-label-lg'>스터디 규칙</h2>
        </div>
        {canEdit ? (
          <Textarea
            aria-label='스터디 규칙'
            value={rules}
            placeholder={club ? CLUB_RULES_PLACEHOLDER : RULES_PLACEHOLDER}
            error={formState.errors.rules?.message}
            maxLength={500}
            showCount
            // 보충 전 회원은 쓰기 시작 전에 보충 입력으로 보낸다 — 다 쓴 뒤 저장이 막히면 입력을 잃는다
            onFocus={() => void redirectIfProfileMissing()}
            onChange={(e) => {
              setRules(e.target.value);
              onDirty(e.target.value !== saved);
            }}
            className='mt-2 min-h-28 resize-y bg-surface-1 type-body-sm'
          />
        ) : (
          <div className='mt-2'>
            <p
              ref={rulesRef}
              className={`whitespace-pre-line type-body-sm text-fg-secondary${rulesExpanded ? '' : ' line-clamp-4'}`}
            >
              {rules || '아직 규칙이 없습니다.'}
            </p>
            {rules && (rulesExpanded || rulesOverflows) && (
              <Button
                type='button'
                variant='tertiary'
                size='sm'
                onClick={() => setRulesExpanded((v) => !v)}
                className='mt-1'
              >
                {rulesExpanded ? '접기' : '모두 보기'}
              </Button>
            )}
          </div>
        )}
        {canEdit && rules !== saved && (
          <div className='mt-2 flex flex-wrap items-center justify-end gap-2'>
            {rulesError && (
              <p role='status' className='mr-auto type-label-sm text-error-700'>
                {rulesError}
              </p>
            )}
            <Button
              size='sm'
              variant='tertiary'
              disabled={savingRules}
              onClick={() => {
                setRulesError(null);
                reset({ rules: saved });
                onDirty(false);
              }}
            >
              변경 취소
            </Button>
            <Button
              size='sm'
              loading={savingRules}
              onClick={handleSubmit(async (values) => {
                if (savingRules || redirectIfProfileMissing()) return;
                setSavingRules(true);
                setRulesError(null);
                try {
                  await saveStudyRules(Number(study.id), groupId, values.rules);
                  reset({ rules: values.rules }, { keepValues: true });
                  onDirty(getValues('rules') !== values.rules);
                } catch (e) {
                  if (redirectIfProfileRequired(e)) return;
                  setRulesError('규칙을 저장하지 못했습니다. 다시 저장해 주세요.');
                } finally {
                  setSavingRules(false);
                }
              })}
            >
              저장
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
