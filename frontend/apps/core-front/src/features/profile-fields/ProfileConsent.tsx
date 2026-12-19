'use client';

import Link from 'next/link';
import { useState } from 'react';

import type { Locale } from '@studyclub/types';
import { Button, Checkbox, Modal } from '@studyclub/ui';
import { ArrowRight, ChevronRight } from 'lucide-react';

import { profileCompletionPath } from './access';

const DISCORD_NICKNAME_NOTICE = {
  ko: '디스코드에 연결하면 서버 별명과 참여 중이거나 완주한 스터디 화면에 이름·직군·도시가 표시돼요.',
  en: 'When you connect Discord, your name, role, and city appear in your Discord server nickname and on the pages of studies you’re participating in or have completed.',
};

type ConsentDetailKind = 'privacy' | 'discord';

/**
 * 기존 회원 보충 입력용 구분 동의.
 *
 * - 미연결 회원: 추가 수집·이용 동의(제15조) 1개만 표시한다.
 * - 기연동 회원: 저장 즉시 Discord(미국)로 별명이 전송·공개되므로
 *   추가 수집·이용 동의와 제3자 제공·국외 이전 동의(제17조·제28조의8)를 구분해 받는다.
 */
export function ProfileBackfillConsent({
  locale,
  discordLinked,
  privacyAgreed,
  discordAgreed,
  onPrivacyChange,
  onDiscordChange,
  disabled,
  error,
}: {
  locale: Locale;
  discordLinked: boolean;
  privacyAgreed: boolean;
  discordAgreed: boolean;
  onPrivacyChange: (agreed: boolean) => void;
  onDiscordChange: (agreed: boolean) => void;
  disabled?: boolean;
  error?: string;
}) {
  const ko = locale === 'ko';
  const linked = discordLinked;
  const [reading, setReading] = useState<ConsentDetailKind | null>(null);
  const all = privacyAgreed && (!linked || discordAgreed);

  function setAll(next: boolean) {
    onPrivacyChange(next);
    if (linked) onDiscordChange(next);
  }

  return (
    <section className='border-t border-border pt-5' aria-label={ko ? '필수 동의' : 'Required agreements'}>
      {linked && (
        <label className='mb-1 flex cursor-pointer items-center gap-3 rounded-card border border-border-strong px-4 py-3 transition hover:border-brand has-[:checked]:border-brand has-[:checked]:bg-brand-subtle'>
          <Checkbox
            id='backfill-consent-all'
            checked={all}
            disabled={disabled}
            onChange={(event) => setAll(event.target.checked)}
            label=''
            className='[&_span]:hidden'
            aria-label={ko ? '전체 동의' : 'Agree to all'}
          />
          <span className='type-label-lg text-fg'>{ko ? '전체 동의' : 'Agree to all'}</span>
        </label>
      )}

      <div className='divide-y divide-border'>
        <div className={`flex items-start gap-3 py-3 ${linked ? 'pl-[17px] pr-[9px]' : ''}`}>
          <Checkbox
            id='backfill-consent-privacy'
            checked={privacyAgreed}
            disabled={disabled}
            onChange={(event) => onPrivacyChange(event.target.checked)}
            aria-required
            aria-invalid={Boolean(error) && !privacyAgreed}
            label=''
            className='mt-0.5 [&_span]:hidden'
            aria-label={ko ? '개인정보 추가 수집·이용 동의' : 'Collection and use of additional personal information'}
          />
          <div className='min-w-0 flex-1'>
            <div className='flex items-center justify-between gap-2'>
              <label htmlFor='backfill-consent-privacy' className='min-w-0 flex-1 cursor-pointer break-keep type-label-lg'>
                <span className='mr-1.5 font-semibold text-brand'>{ko ? '[필수]' : '[Required]'}</span>
                {ko ? '개인정보 추가 수집·이용 동의' : 'Collection and use of additional personal information'}
              </label>
              <Button
                type='button'
                variant='tertiary'
                size='sm'
                className='-my-1.5 shrink-0'
                trailingIcon={<ChevronRight />}
                onClick={() => setReading('privacy')}
              >
                {ko ? '보기' : 'Read'}
              </Button>
            </div>
          </div>
        </div>

        {linked && (
          <div className='flex items-start gap-3 py-3 pl-[17px] pr-[9px]'>
            <Checkbox
              id='backfill-consent-discord'
              checked={discordAgreed}
              disabled={disabled}
              onChange={(event) => onDiscordChange(event.target.checked)}
              aria-required
              aria-invalid={Boolean(error) && !discordAgreed}
              label=''
              className='mt-0.5 [&_span]:hidden'
              aria-label={ko ? '개인정보 제3자 제공 및 국외 이전 동의' : 'Third-party sharing and cross-border transfer'}
            />
            <div className='min-w-0 flex-1'>
              <div className='flex items-center justify-between gap-2'>
                <label htmlFor='backfill-consent-discord' className='min-w-0 flex-1 cursor-pointer break-keep type-label-lg'>
                  <span className='mr-1.5 font-semibold text-brand'>{ko ? '[필수]' : '[Required]'}</span>
                  {ko ? '개인정보 제3자 제공 및 국외 이전 동의' : 'Third-party sharing and cross-border transfer'}
                </label>
                <Button
                  type='button'
                  variant='tertiary'
                  size='sm'
                  className='-my-1.5 shrink-0'
                  trailingIcon={<ChevronRight />}
                  onClick={() => setReading('discord')}
                >
                  {ko ? '보기' : 'Read'}
                </Button>
              </div>
              <p className='mt-1 break-keep type-label-sm text-fg-muted'>
                {ko
                  ? '디스코드 서버 별명과 참여 중이거나 완주한 스터디 화면에 이름·직군·도시가 표시돼요.'
                  : 'Your name, role, and city appear in your Discord server nickname and on the pages of studies you’re participating in or have completed.'}
              </p>
            </div>
          </div>
        )}
      </div>

      {error && (
        <p role='alert' className='mt-2 type-label-sm text-error-700'>
          {error}
        </p>
      )}

      <ConsentDetailModal
        kind={reading}
        locale={locale}
        onClose={() => setReading(null)}
        onAgree={(kind) => {
          if (kind === 'privacy') onPrivacyChange(true);
          else onDiscordChange(true);
          setReading(null);
        }}
      />
    </section>
  );
}

/**
 * 디스코드 연결 직전(가입 완료 후 · 스터디 신청 게이트 · 마이페이지 연결 모달) 공통 동의 항목.
 */
export function DiscordTransferConsentRow({
  id,
  locale,
  agreed,
  onChange,
  disabled,
}: {
  id: string;
  locale: Locale;
  agreed: boolean;
  onChange: (agreed: boolean) => void;
  disabled?: boolean;
}) {
  const ko = locale === 'ko';
  const [open, setOpen] = useState(false);

  return (
    <div className='rounded-control border border-border bg-surface-1 px-3.5 py-3'>
      <div className='flex items-start gap-3'>
        <Checkbox
          id={id}
          checked={agreed}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          aria-required
          label=''
          className='mt-0.5 [&_span]:hidden'
          aria-label={ko ? '개인정보 제3자 제공 및 국외 이전 동의' : 'Third-party sharing and cross-border transfer'}
        />
        <div className='min-w-0 flex-1'>
          <div className='flex items-center justify-between gap-2'>
            <label htmlFor={id} className='min-w-0 flex-1 cursor-pointer break-keep type-label-lg'>
              <span className='mr-1.5 font-semibold text-brand'>{ko ? '[필수]' : '[Required]'}</span>
              {ko ? '개인정보 제3자 제공 및 국외 이전 동의' : 'Third-party sharing and cross-border transfer'}
            </label>
            <Button
              type='button'
              variant='tertiary'
              size='sm'
              className='-my-1.5 shrink-0'
              trailingIcon={<ChevronRight />}
              onClick={() => setOpen(true)}
            >
              {ko ? '보기' : 'Read'}
            </Button>
          </div>
          <p className='mt-1 break-keep type-label-sm text-fg-muted'>
            {DISCORD_NICKNAME_NOTICE[locale]}
          </p>
        </div>
      </div>

      <ConsentDetailModal
        kind={open ? 'discord' : null}
        locale={locale}
        onClose={() => setOpen(false)}
        onAgree={() => {
          onChange(true);
          setOpen(false);
        }}
      />
    </div>
  );
}

/**
 * 법정 고지 동의서 상세 모달.
 * 개인정보 보호법 제22조 제3항·시행령 제17조 제3항에 따라
 * 제공·이전받는 자, 이용 목적, 보유·이용 기간을 본문 대비 20% 이상 크고 굵게 강조한다.
 */
function ConsentDetailModal({
  kind,
  locale,
  onClose,
  onAgree,
}: {
  kind: ConsentDetailKind | null;
  locale: Locale;
  onClose: () => void;
  onAgree: (kind: ConsentDetailKind) => void;
}) {
  const ko = locale === 'ko';
  const title =
    kind === 'privacy'
      ? ko
        ? '개인정보 추가 수집·이용 동의 (필수)'
        : 'Collection and use of additional personal information'
      : ko
        ? '개인정보 제3자 제공 및 국외 이전 동의 (필수)'
        : 'Third-party sharing and cross-border transfer';

  return (
    <Modal
      open={kind !== null}
      onClose={onClose}
      size='lg'
      title={title}
      footer={
        <>
          <Button variant='secondary' onClick={onClose}>
            {ko ? '닫기' : 'Close'}
          </Button>
          <Button onClick={() => kind && onAgree(kind)}>{ko ? '동의하고 닫기' : 'Agree and close'}</Button>
        </>
      }
    >
      <div lang='ko' className='max-h-[60vh] space-y-3 overflow-auto overscroll-contain pr-1 text-sm leading-relaxed'>
        {!ko && (
          <p role='note' className='rounded-control bg-surface-1 px-3 py-2 text-xs text-fg-muted'>
            The consent notice below is currently provided in Korean.
          </p>
        )}
        {kind === 'privacy' ? <PrivacyAdditionBody /> : kind === 'discord' ? <DiscordTransferBody /> : null}
      </div>
    </Modal>
  );
}

function PrivacyAdditionBody() {
  return (
    <>
      <p className='text-fg-secondary'>
        스터디클럽은 원활한 회원 확인과 스터디 운영을 위해 아래 개인정보를 추가로 수집·이용합니다.
      </p>
      <div className='overflow-x-auto rounded-control border border-border'>
        <table className='w-full border-collapse text-left text-sm'>
          <tbody className='divide-y divide-border'>
            <tr>
              <th className='w-32 bg-surface-1 p-3 align-top font-semibold text-fg'>수집·이용 목적</th>
              <td className='p-3 text-fg'>회원 확인, 스터디 운영·구성 및 지역 기반 서비스 제공</td>
            </tr>
            <tr>
              <th className='bg-surface-1 p-3 align-top font-semibold text-fg'>수집 항목</th>
              <td className='p-3 text-fg'>이름(실명), 직군, 거주 지역(국가·도시)</td>
            </tr>
            <tr>
              <th className='bg-surface-1 p-3 align-top font-semibold text-fg'>보유 및 이용 기간</th>
              <td className='p-3'>
                <span className='block text-lg font-bold leading-snug text-fg'>회원 탈퇴 시 즉시 파기</span>
              </td>
            </tr>
            <tr>
              <th className='bg-surface-1 p-3 align-top font-semibold text-fg'>거부 권리 및 불이익</th>
              <td className='p-3 text-fg-secondary'>
                동의를 거부할 권리가 있습니다. 다만 필수 항목에 동의하지 않으면 스터디 신청·마이페이지 등 회원 서비스 이용이 제한되며, 하단에서 회원 탈퇴를 진행할 수 있습니다.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className='text-xs text-fg-muted'>
        ※ 웹사이트 공개 화면에서는 닉네임을 사용하며, 실명·직군·거주 지역은 본인 마이페이지와 캡틴 전용 운영 화면에서 확인할 수 있습니다. 디스코드를 연동하면 디스코드 서버 별명과 참여 중이거나 완주한 스터디 화면(출석부·일정·발표자·네비게이터 등)에 이름·직군·도시가 표시됩니다.
      </p>
    </>
  );
}

function DiscordTransferBody() {
  return (
    <>
      <p className='text-fg-secondary'>
        스터디클럽 디스코드 서버 별명 자동 설정과 참여자 확인을 위해 아래 정보가 국외 제3자에게 제공·이전됩니다.
      </p>
      <div className='overflow-x-auto rounded-control border border-border'>
        <table className='w-full border-collapse text-left text-sm'>
          <tbody className='divide-y divide-border'>
            <tr>
              <th className='w-32 bg-surface-1 p-3 align-top font-semibold text-fg'>제공·이전받는 자</th>
              <td className='p-3'>
                <span className='block text-lg font-bold leading-snug text-fg'>Discord Inc. (미국)</span>
                <span className='mt-0.5 block text-xs text-fg-muted'>
                  연락처: privacy@discord.com · 정책: discord.com/privacy
                </span>
              </td>
            </tr>
            <tr>
              <th className='bg-surface-1 p-3 align-top font-semibold text-fg'>이전 국가 · 일시 및 방법</th>
              <td className='p-3 text-fg'>미국 / 디스코드 연동 시 및 프로필 저장·수정 시 정보통신망을 통한 전송</td>
            </tr>
            <tr>
              <th className='bg-surface-1 p-3 align-top font-semibold text-fg'>제공·이전 항목</th>
              <td className='p-3 text-fg'>
                이름(실명), 직군(코드 또는 직접 입력값), 거주 도시명{' '}
                <span className='text-fg-muted'>(서버 별명 이름/직군/도시 조합)</span>
              </td>
            </tr>
            <tr>
              <th className='bg-surface-1 p-3 align-top font-semibold text-fg'>이용 목적</th>
              <td className='p-3'>
                <span className='block text-lg font-bold leading-snug text-fg'>
                  스터디클럽 디스코드 서버 별명 자동 설정·동기화 및 참여자 확인
                </span>
              </td>
            </tr>
            <tr>
              <th className='bg-surface-1 p-3 align-top font-semibold text-fg'>공개 범위</th>
              <td className='p-3 text-fg'>
                설정된 서버 별명(이름/직군/도시)은 <strong>스터디클럽 디스코드 서버 참여 회원</strong>과{' '}
                <strong>참여 중이거나 완주한 스터디 화면(출석부·일정·발표자·네비게이터 등, 같은 스터디 참여자)</strong>에 표시됩니다.
              </td>
            </tr>
            <tr>
              <th className='bg-surface-1 p-3 align-top font-semibold text-fg'>보유 및 이용 기간</th>
              <td className='space-y-1.5 p-3'>
                <span className='block text-lg font-bold leading-snug text-fg'>
                  디스코드 연동 해제 또는 회원 탈퇴 시까지 (클럽의 자동 동기화 중단)
                </span>
                <p className='text-xs text-fg-muted'>
                  연동 해제나 회원 탈퇴 시 클럽의 별명 자동 동기화는 중단되지만,{' '}
                  <strong className='text-fg'>이미 디스코드 서버에 설정된 별명은 자동으로 삭제되지 않으며</strong>{' '}
                  회원이 디스코드에서 직접 변경하거나 서버를 탈퇴할 때까지 남습니다. Discord 서비스 내 정보 처리는 Discord 개인정보처리방침에 따릅니다.
                </p>
              </td>
            </tr>
            <tr>
              <th className='bg-surface-1 p-3 align-top font-semibold text-fg'>거부 방법·절차 및 효과</th>
              <td className='p-3 text-fg-secondary'>
                동의를 거부할 수 있으며, 거부 시 디스코드 연동 및 디스코드에서 진행되는 스터디 참여가 제한됩니다. 기연동 회원은 보충 입력 하단의{' '}
                <strong className='text-fg'>디스코드 연결 해제</strong>(참여 중 스터디 없을 때)로 해제한 뒤 웹사이트를 계속 이용할 수 있고, 연동 후 철회는{' '}
                <strong className='text-fg'>마이페이지 → 디스코드 연결 해제</strong> 또는 contact@studyclub.life로 요청할 수 있습니다.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
}

/** 보충 입력 전 읽기 전용으로 열린 내 스터디룸·일정 화면 상단의 짧은 안내 줄. */
export function ProfileBackfillBanner({ locale, next }: { locale: Locale; next: string }) {
  const ko = locale === 'ko';
  return (
    <div
      role='note'
      className='mt-4 flex flex-wrap items-center justify-between gap-2 rounded-control border border-border bg-surface-1 px-4 py-2.5 type-body-sm text-fg-secondary'
    >
      <p className='break-keep'>
        {ko
          ? '이름·직군·지역을 입력하면 출석·발표 신청·일정 편집·캘린더 연동까지 이용할 수 있어요.'
          : 'Add your name, role, and location to unlock attendance, presenter sign-ups, editing, and calendar sync.'}
      </p>
      <Link
        href={profileCompletionPath(locale, next)}
        className='inline-flex shrink-0 items-center gap-1 type-label-md font-semibold text-brand underline-offset-4 hover:underline'
      >
        {ko ? '프로필 완성하기' : 'Complete profile'}
        <ArrowRight size={14} aria-hidden='true' />
      </Link>
    </div>
  );
}
