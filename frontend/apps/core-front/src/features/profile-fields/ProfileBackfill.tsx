'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import type { Locale } from '@studyclub/types';
import { Button } from '@studyclub/ui';
import {
  countryCodeForTimeZone,
  findCountry,
  jobError,
  realNameError,
  regionError,
  resolveJobCode,
  splitStoredJob,
} from '@studyclub/utils';
import { AlertCircle, ArrowRight } from 'lucide-react';

import { clearProfileDraft, readProfileDraft, saveProfileDraft } from './draft';
import { errorCodeOf } from './errors';
import { ProfileBackfillConsent } from './ProfileConsent';
import { JobField, RealNameField, RegionField } from './ProfileFields';
import { completeProfile } from './repository';
import { toSessionUser } from '@/features/account/session';
import type { Account } from '@/features/account/types';
import { clearSession, getUser, setUser, USER_CHANGED_EVENT } from '@/features/auth/auth';
import { unlinkDiscord } from '@/features/profile/discord';
import { fetchAccount } from '@/features/profile/repository';
import { track } from '@/lib/analytics';
import { afterAnalyticsReady } from '@/lib/analytics-privacy-state';
import { ApiError } from '@/lib/http';

/**
 * 기존 회원 보충 입력. 이름 · 직군 · 거주 지역과 추가 동의를 한 번에 저장한다.
 * 닉네임 · 시간대 · 이미 한 약관 동의는 다시 묻지 않는다. 연동 여부는 서버가 정본이라 `GET /api/me` 로 받는다.
 */
export function ProfileBackfill({ locale, next }: { locale: Locale; next: string }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    fetchAccount()
      .then((value) => {
        if (cancelled) return;
        if (!value.onboardingCompletedAt) {
          router.replace(`/${locale}/onboarding?next=${encodeURIComponent(next)}`);
        } else if (value.profileCompleted) {
          const user = getUser();
          if (user) setUser(toSessionUser(value, user));
          router.replace(next);
        } else setAccount(value);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 401) {
          clearSession();
          router.replace(
            `/${locale}/login?next=${encodeURIComponent(`/${locale}/onboarding?step=profile&next=${encodeURIComponent(next)}`)}`,
          );
          return;
        }
        setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [locale, next, router]);

  const ko = locale === 'ko';
  if (loadFailed) {
    return (
      <div role='alert' className='rounded-card border border-border bg-bg p-8 type-body-sm text-error-700'>
        {ko ? '프로필 정보를 불러오지 못했어요. 새로고침해 주세요.' : 'Could not load your profile. Please refresh.'}
      </div>
    );
  }
  if (!account) {
    return (
      <div aria-busy='true' role='status' className='rounded-card border border-border bg-bg p-8 type-body-sm text-fg-muted'>
        {ko ? '프로필 정보를 확인하고 있어요…' : 'Loading your profile…'}
      </div>
    );
  }
  return <ProfileBackfillForm locale={locale} next={next} account={account} />;
}

function ProfileBackfillForm({ locale, next, account }: { locale: Locale; next: string; account: Account }) {
  const ko = locale === 'ko';
  const router = useRouter();
  const restored = useRef(readProfileDraft(account.id)).current;
  const storedJob = splitStoredJob(account.jobTitle);
  const [linked, setLinked] = useState(Boolean(account.discordLinked));
  const [realName, setRealName] = useState(restored?.realName ?? account.realName ?? '');
  const [jobSelection, setJobSelection] = useState(restored?.jobSelection ?? storedJob.selection);
  const [jobCustom, setJobCustom] = useState(restored?.jobCustom ?? storedJob.custom);
  const [countryCode, setCountryCode] = useState(
    () =>
      findCountry(restored?.countryCode)?.code ??
      findCountry(account.countryCode)?.code ??
      countryCodeForTimeZone(account.timeZone),
  );
  const [city, setCity] = useState(() => {
    const candidate = restored?.city ?? account.city ?? '';
    return regionError(countryCode, candidate, locale) ? '' : candidate;
  });
  const [privacyAgreed, setPrivacyAgreed] = useState(false);
  const [discordAgreed, setDiscordAgreed] = useState(false);
  const [touched, setTouched] = useState(false);
  const [nameTouched, setNameTouched] = useState(false);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<'server' | 'expired' | 'input' | 'account' | null>(null);
  const [unlinkBlocked, setUnlinkBlocked] = useState(false);
  const [unlinkedNotice, setUnlinkedNotice] = useState(false);
  const submitting = useRef(false);

  useEffect(() => {
    saveProfileDraft(account.id, { realName, jobSelection, jobCustom, countryCode, city });
  }, [account.id, realName, jobSelection, jobCustom, countryCode, city]);

  const nameErr = realNameError(realName, locale);
  const roleErr = jobError(jobSelection, jobCustom, locale);
  const regionErr = regionError(countryCode, city, locale);
  const consentsValid = privacyAgreed && (!linked || discordAgreed);
  const valid = !nameErr && !roleErr && !regionErr && consentsValid;
  const disabled = pending || problem === 'expired' || problem === 'account';

  /** 화면을 연 뒤 다른 탭에서 로그인 계정이 바뀌었는가 — 그렇다면 이 화면의 입력과 동의는 현재 회원의 것이 아니다 */
  function loginChanged(): boolean {
    const current = getUser();
    if (!current || current.id === account.id) return false;
    setProblem('account');
    return true;
  }

  useEffect(() => {
    const check = () => {
      const current = getUser();
      if (current && current.id !== account.id) setProblem('account');
    };
    window.addEventListener(USER_CHANGED_EVENT, check);
    window.addEventListener('storage', check);
    return () => {
      window.removeEventListener(USER_CHANGED_EVENT, check);
      window.removeEventListener('storage', check);
    };
  }, [account.id]);

  async function disconnectDiscord() {
    if (loginChanged()) return;
    setUnlinkBlocked(false);
    try {
      await unlinkDiscord(account.id);
      setLinked(false);
      setDiscordAgreed(false);
      setUnlinkedNotice(true);
    } catch (error) {
      if (errorCodeOf(error) === 'DISCORD_UNLINK_BLOCKED') setUnlinkBlocked(true);
      else if (error instanceof ApiError && error.status === 401) setProblem('expired');
      else setProblem('server');
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouched(true);
    if (!valid || disabled || submitting.current) return;
    if (loginChanged()) return;
    submitting.current = true;
    setPending(true);
    setProblem(null);
    try {
      const saved = await completeProfile({
        realName: realName.trim(),
        jobTitle: resolveJobCode(jobSelection, jobCustom),
        countryCode,
        city,
        additionalPrivacyAgreed: true,
        ...(linked ? { thirdPartyTransferAgreed: true } : {}),
      });
      setUser(toSessionUser(saved, getUser()));
      clearProfileDraft(account.id);
      // setUser 가 분석 전송을 잠시 멈춘다 — 바로 track 하면 사라진다. 같은 회원이고 허용 확인이 끝난 뒤 한 번 보낸다
      afterAnalyticsReady(
        () => getUser()?.id === account.id,
        () => track({ name: 'Profile Backfill Completed', props: { discord_linked: linked } }),
      );
      router.replace(next);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setProblem('expired');
      else if (error instanceof ApiError && error.status === 400) setProblem('input');
      else setProblem('server');
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  const nickname = account.nickname ?? '';
  const alertText =
    problem === 'account'
      ? ko
        ? '다른 탭에서 로그인한 계정이 바뀌었어요. 저장하지 않았어요. 화면을 새로 불러와 현재 계정으로 다시 입력해 주세요.'
        : 'The account signed in on another tab has changed. Nothing was saved. Reload to continue with the current account.'
      : problem === 'expired'
      ? ko
        ? '로그인 시간이 만료됐어요. 다시 로그인하면 입력하던 내용을 이어서 작성할 수 있어요.'
        : 'Your session has expired. Log in again to continue where you left off.'
      : problem === 'input'
        ? ko
          ? '입력한 내용을 확인해 주세요.'
          : 'Please check what you entered.'
        : problem === 'server'
          ? ko
            ? '저장하지 못했어요. 입력한 내용은 유지됐으니 다시 시도해 주세요.'
            : 'We couldn’t save your details. Your entries are still here. Please try again.'
          : null;

  return (
    <>
      <header className='mb-7 text-center'>
        <h1 className='break-keep type-headline-lg'>
          {ko ? `${nickname}님, 프로필을 완성해 주세요` : `Complete your profile, ${nickname}`}
        </h1>
        <p className='mt-2.5 break-keep type-body-sm text-fg-secondary'>
          {ko
            ? '원활한 스터디 운영을 위해 이름·직군·지역 입력이 필요해요.'
            : 'Please add your name, role, and location to continue.'}
        </p>
      </header>

      {unlinkedNotice && (
        <div role='status' className='mb-4 rounded-card border border-border bg-bg p-4 type-body-sm shadow-xs'>
          <p className='font-semibold text-success-700'>{ko ? '디스코드 연결이 해제되었어요.' : 'Discord has been disconnected.'}</p>
          <p className='mt-1 break-keep text-fg-secondary'>
            {ko
              ? '이제 개인정보 추가 수집·이용 동의만으로 계속 이용할 수 있어요. 이미 디스코드 서버에 설정된 별명은 자동으로 삭제되지 않습니다.'
              : 'You can continue with just the additional personal information agreement. Any nickname already set on the Discord server is not removed automatically.'}
          </p>
        </div>
      )}

      <form
        onSubmit={submit}
        noValidate
        aria-label={ko ? '추가 프로필 정보 입력' : 'Complete missing profile details'}
        className='rounded-card border border-border bg-bg p-5 shadow-xs sm:p-8'
      >
        {alertText && (
          <div role='alert' className='mb-6 rounded-control border border-error-600/20 bg-error-50 p-4 type-body-sm text-error-700'>
            <div className='flex items-start gap-2'>
              <AlertCircle size={17} className='mt-0.5 shrink-0' />
              <p>{alertText}</p>
            </div>
            {problem === 'account' && (
              <Button type='button' variant='secondary' size='sm' className='mt-3' onClick={() => window.location.reload()}>
                {ko ? '화면 새로 불러오기' : 'Reload'}
              </Button>
            )}
            {problem === 'expired' && (
              <Link
                onClick={() => saveProfileDraft(account.id, { realName, jobSelection, jobCustom, countryCode, city })}
                href={`/${locale}/login?next=${encodeURIComponent(`/${locale}/onboarding?step=profile&next=${encodeURIComponent(next)}`)}`}
                className='mt-3 inline-flex font-semibold underline underline-offset-4'
              >
                {ko ? '다시 로그인' : 'Log in again'} <ArrowRight size={15} className='ml-1' />
              </Link>
            )}
          </div>
        )}

        <fieldset disabled={disabled} className='min-w-0 space-y-6'>
          <legend className='sr-only'>{ko ? '이름, 직군, 거주 지역' : 'Name, role, and location'}</legend>
          <RealNameField
            id='backfill-real-name'
            value={realName}
            onChange={setRealName}
            onBlur={() => setNameTouched(true)}
            locale={locale}
            disabled={disabled}
            error={touched || nameTouched || realName.trim() ? nameErr : undefined}
          />
          <JobField
            id='backfill-job'
            selection={jobSelection}
            custom={jobCustom}
            onSelectionChange={setJobSelection}
            onCustomChange={setJobCustom}
            locale={locale}
            disabled={disabled}
            error={touched || jobSelection ? roleErr : undefined}
          />
          <RegionField
            id='backfill-region'
            countryCode={countryCode}
            city={city}
            onCountryChange={setCountryCode}
            onCityChange={setCity}
            locale={locale}
            disabled={disabled}
            error={touched ? regionErr : undefined}
          />
        </fieldset>

        <div className='mt-6 space-y-5'>
          <ProfileBackfillConsent
            locale={locale}
            discordLinked={linked}
            privacyAgreed={privacyAgreed}
            discordAgreed={discordAgreed}
            onPrivacyChange={setPrivacyAgreed}
            onDiscordChange={setDiscordAgreed}
            disabled={disabled}
            error={touched && !consentsValid ? (ko ? '필수 동의 항목을 확인해 주세요.' : 'Please agree to the required terms.') : undefined}
          />
          {unlinkBlocked && (
            <div role='alert' className='rounded-control bg-error-50 p-3 type-body-sm text-error-700'>
              <p className='leading-relaxed'>
                {ko ? '참여 중인 모든 스터디의 참여를 중단한 뒤 다시 시도해 주세요.' : 'Please leave all active studies before disconnecting Discord.'}
                <br />
                {ko
                  ? '참여 중단은 디스코드 또는 contact@studyclub.life로 캡틴에게 문의해 주세요.'
                  : 'Contact a captain on Discord or at contact@studyclub.life to leave a study.'}
              </p>
            </div>
          )}
          <Button
            type='submit'
            size='lg'
            className='w-full'
            disabled={!valid || problem === 'expired'}
            loading={pending}
            trailingIcon={!pending ? <ArrowRight size={17} aria-hidden='true' /> : undefined}
          >
            {pending ? (ko ? '저장 중…' : 'Saving…') : problem === 'server' || problem === 'input' ? (ko ? '다시 시도' : 'Try again') : ko ? '입력 완료' : 'Complete'}
          </Button>
        </div>
      </form>

      <div className='mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 px-1'>
        <Link
          href={`/${locale}/my/leave?next=${encodeURIComponent(next)}`}
          className='inline-flex min-h-9 items-center type-label-sm text-fg-muted underline-offset-4 hover:text-fg-secondary hover:underline'
        >
          {ko ? '회원 탈퇴' : 'Delete account'}
        </Link>
        {linked && (
          <>
            <span aria-hidden='true' className='type-label-sm text-fg-muted'>·</span>
            <button
              // ui-native: 카드 하단 회원 탈퇴 링크와 나란히 두는 보조 텍스트 액션
              type='button'
              onClick={() => void disconnectDiscord()}
              className='inline-flex min-h-9 cursor-pointer items-center type-label-sm text-fg-secondary underline-offset-4 hover:text-fg hover:underline'
            >
              {ko ? '디스코드 연결 해제' : 'Disconnect Discord'}
            </button>
          </>
        )}
      </div>
    </>
  );
}
