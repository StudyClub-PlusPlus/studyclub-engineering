'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';

import { OnboardingConsent } from '@core/components/OnboardingConsent';
import { OnboardingDiscord } from '@core/components/OnboardingDiscord';
import { ProfileBackfillConsent } from '@core/components/ProfileConsent';
import { JobField, RealNameField, RegionField } from '@core/components/ProfileExtraFields';
import { getUser, needsProfileBackfill, setUser } from '@core/lib/auth';
import type { Locale } from '@core/lib/content';
import { hasDiscordParticipation } from '@core/lib/discord-preview';
import {
  getDiscord,
  getTimeZone,
  resetMemberData,
  setDiscord,
  setMarketing,
  setTimeZone,
  type DiscordLink,
} from '@core/lib/me';
import { checkNicknameAvailability } from '@core/lib/nickname-availability';
import {
  afterSignupPath,
  clearBackfillDraft,
  clearDrafts,
  initialDraft,
  isOnboardingTimeZone,
  nicknameError,
  ONBOARDING_SCENARIOS,
  readBackfillDraft,
  returnPath,
  saveBackfillDraft,
  saveDraft,
  SUCCESS_KEY,
  type OnboardingRequest,
  type OnboardingScenario,
} from '@core/lib/onboarding';
import { countryCodeForTimeZone, findCountry, jobError, realNameError, regionError, resolveJobCode, splitStoredJob } from '@core/lib/profile-fields';
import { Button, Input, TimeZoneField } from '@studyclub/ui';
import { AlertCircle, ArrowRight, Check } from 'lucide-react';

import { BACKFILL_SPEC, SPEC } from './spec';
import { ScreenSpecRegistrar } from '@/proto/annotate';

export default function OnboardingPage() {
  return (
    <Suspense fallback={<div className='min-h-[80vh]' />}>
      <OnboardingScreen />
    </Suspense>
  );
}

function OnboardingScreen() {
  const { locale: param } = useParams();
  const locale: Locale = param === 'en' ? 'en' : 'ko';
  const search = useSearchParams();
  const router = useRouter();
  const next = returnPath(search.get('next'), locale);
  const discordStep = search.get('step') === 'discord';
  const forcedPreview = search.has('scenario');
  const candidate = search.get('scenario');
  const scenario = ONBOARDING_SCENARIOS.find((value) => value === candidate) ?? 'default';
  const [ready, setReady] = useState(false);
  const [backfillMode, setBackfillMode] = useState(scenario === 'backfill');

  useEffect(() => {
    if (discordStep) {
      setBackfillMode(false);
      setReady(true);
      return;
    }
    const current = getUser();
    if (scenario === 'backfill') {
      // 단독 미리보기에서도 저장 전 탈퇴 절차를 확인할 수 있도록 동일한 예시 회원을 쓴다.
      if (!current && !search.has('next')) {
        setUser({
          id: -1001,
          email: 'crew@example.com',
          nickname: locale === 'ko' ? '해솔' : 'Journey',
          picture: null,
          role: 'MEMBER',
          timeZone: getTimeZone(),
          onboardingCompletedAt: '2026-09-01T00:00:00Z',
        });
      } else if (!current) {
        router.replace(`/proto/core/${locale}/login?next=${encodeURIComponent(next)}`);
        return;
      }
      setBackfillMode(true);
      setReady(true);
      return;
    }
    if (!forcedPreview && current?.onboardingCompletedAt) {
      if (needsProfileBackfill(current)) {
        setBackfillMode(true);
        setReady(true);
      } else {
        router.replace(next);
      }
      return;
    }
    setBackfillMode(false);
    setReady(true);
  }, [discordStep, forcedPreview, locale, next, router, scenario, search]);

  if (discordStep) return <OnboardingDiscord locale={locale} next={next} />;

  if (backfillMode) {
    return (
      <div className='min-h-[80vh] bg-surface-1 px-4 pb-24 pt-8 sm:px-6 sm:pt-12'>
        <ScreenSpecRegistrar spec={BACKFILL_SPEC} />
        <div className='mx-auto max-w-[540px]'>
          {ready ? (
            <ProfileBackfillForm key={`backfill:${search.get('reset') ?? ''}:${locale}`} locale={locale} next={next} />
          ) : (
            <div
              aria-busy='true'
              role='status'
              className='rounded-card border border-border bg-bg p-8 type-body-sm text-fg-muted'
            >
              {locale === 'ko' ? '프로필 정보를 확인하고 있어요…' : 'Loading your profile…'}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className='min-h-[80vh] bg-surface-1 px-4 pb-24 pt-8 sm:px-6 sm:pt-12'>
      <ScreenSpecRegistrar spec={SPEC} />
      <div className='mx-auto max-w-[540px]'>
        <header className='mb-7 text-center' data-anno='1'>
          <div className='mb-4 inline-flex items-center gap-1.5 rounded-full bg-brand-subtle px-3 py-1.5 type-label-sm text-primary-700'>
            <Check size={13} aria-hidden='true' />
            {locale === 'ko' ? 'Google 계정 연결 완료' : 'Google account connected'}
          </div>
          <h1 className='break-keep type-headline-lg sm:type-headline-lg'>
            {locale === 'ko' ? 'StudyClub에 오신 것을 환영해요' : 'Welcome to StudyClub'}
          </h1>
        </header>
        {ready ? (
          <OnboardingForm
            key={`${scenario}:${search.get('reset') ?? ''}:${locale}`}
            locale={locale}
            scenario={scenario}
            next={next}
          />
        ) : (
          <div
            aria-busy='true'
            role='status'
            className='rounded-card border border-border bg-bg p-8 type-body-sm text-fg-muted'
          >
            {locale === 'ko' ? '가입 정보를 확인하고 있어요…' : 'Loading your profile…'}
          </div>
        )}
      </div>
    </div>
  );
}

/** 온보딩 개편 전 이미 가입한 회원을 위한 강제 보충 입력 화면(이름 · 직군 · 거주 지역). */
function ProfileBackfillForm({ locale, next }: { locale: Locale; next: string }) {
  const ko = locale === 'ko';
  const router = useRouter();
  const current = getUser();
  const nickname = current?.nickname || (ko ? '해솔' : 'Journey');
  // 직접 연 예시 화면은 빈 양식으로 시작하고, 실제 보충 입력에서는 이미 저장한 값·임시 저장값을 유지한다.
  const saved = needsProfileBackfill(current) ? current : null;
  const restored = readBackfillDraft();
  const [discord, setDiscordState] = useState<DiscordLink>(() => getDiscord());
  const job = splitStoredJob(saved?.jobTitle);
  const [realName, setRealNameValue] = useState(() => restored?.realName ?? saved?.realName ?? '');
  const [jobSelection, setJobSelection] = useState(() => restored?.jobSelection ?? job.selection);
  const [jobCustom, setJobCustom] = useState(() => restored?.jobCustom ?? job.custom);
  const [countryCode, setCountryCodeValue] = useState(
    () =>
      findCountry(restored?.countryCode)?.code ??
      findCountry(saved?.countryCode)?.code ??
      countryCodeForTimeZone(current?.timeZone ?? getTimeZone()),
  );
  const [city, setCityValue] = useState(() => {
    const candidate = restored?.city ?? saved?.city ?? '';
    return regionError(countryCode, candidate, locale) ? '' : candidate;
  });
  const [privacyAgreed, setPrivacyAgreed] = useState(false);
  const [discordAgreed, setDiscordAgreed] = useState(false);
  const [unlinkBlocked, setUnlinkBlocked] = useState(false);
  const [unlinkedNotice, setUnlinkedNotice] = useState(false);
  const [problem, setProblem] = useState<'server' | 'expired' | null>(null);
  const [touched, setTouched] = useState(false);
  const [nameTouched, setNameTouched] = useState(false);
  const [pending, setPending] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    saveBackfillDraft({ realName, jobSelection, jobCustom, countryCode, city });
  }, [realName, jobSelection, jobCustom, countryCode, city]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const nameErr = realNameError(realName, locale);
  const roleErr = jobError(jobSelection, jobCustom, locale);
  const regionErr = regionError(countryCode, city, locale);
  const consentsValid = privacyAgreed && (!discord || discordAgreed);
  const valid = !nameErr && !roleErr && !regionErr && consentsValid;
  const disabled = pending || problem === 'expired';

  function handleDisconnectDiscord() {
    if (hasDiscordParticipation()) {
      setUnlinkBlocked(true);
      return;
    }
    setUnlinkBlocked(false);
    setDiscord(null);
    setDiscordState(null);
    setDiscordAgreed(false);
    setUnlinkedNotice(true);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouched(true);
    if (!valid || disabled) return;
    setPending(true);
    setProblem(null);
    const trimmedName = realName.trim();
    const jobCode = resolveJobCode(jobSelection, jobCustom);
    timer.current = setTimeout(() => {
      setPending(false);
      const base = getUser();
      if (!base) {
        saveBackfillDraft({ realName, jobSelection, jobCustom, countryCode, city });
        setProblem('expired');
        return;
      }
      setUser({
        ...base,
        onboardingCompletedAt: base.onboardingCompletedAt ?? new Date().toISOString(),
        realName: trimmedName,
        jobTitle: jobCode,
        countryCode,
        city,
      });
      clearBackfillDraft();
      router.replace(next);
    }, 600);
  }

  return (
    <>
      <header className='mb-7 text-center' data-anno='1'>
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
          <p className='font-semibold text-success-700'>
            {ko ? '디스코드 연결이 해제되었어요.' : 'Discord has been disconnected.'}
          </p>
          <p className='mt-1 break-keep text-fg-secondary'>
            {ko
              ? '이제 개인정보 추가 수집·이용 동의만으로 계속 이용할 수 있어요. 이미 디스코드 서버에 설정된 별명은 자동으로 삭제되지 않습니다.'
              : 'You can continue with just the additional personal information agreement. Any nickname already set on the Discord server is not removed automatically.'}
          </p>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        noValidate
        aria-label={ko ? '추가 프로필 정보 입력' : 'Complete missing profile details'}
        className='rounded-card border border-border bg-bg p-5 shadow-xs sm:p-8'
      >
        {problem && (
          <div
            role='alert'
            className='mb-6 rounded-control border border-error-600/20 bg-error-50 p-4 type-body-sm text-error-700'
          >
            <div className='flex items-start gap-2'>
              <AlertCircle size={17} className='mt-0.5 shrink-0' />
              <p>
                {problem === 'expired'
                  ? ko
                    ? '로그인 시간이 만료됐어요. 다시 로그인하면 입력하던 내용을 이어서 작성할 수 있어요.'
                    : 'Your session has expired. Log in again to continue where you left off.'
                  : ko
                    ? '저장하지 못했어요. 입력한 내용은 유지됐으니 다시 시도해 주세요.'
                    : 'We couldn’t save your details. Your entries are still here. Please try again.'}
              </p>
            </div>
            {problem === 'expired' && (
              <Link
                onClick={() => saveBackfillDraft({ realName, jobSelection, jobCustom, countryCode, city })}
                href={`/proto/core/${locale}/login?scenario=backfill&next=${encodeURIComponent(next)}`}
                className='mt-3 inline-flex font-semibold underline underline-offset-4'
              >
                {ko ? '다시 로그인' : 'Log in again'} <ArrowRight size={15} className='ml-1' />
              </Link>
            )}
          </div>
        )}

        <fieldset disabled={disabled} className='min-w-0 space-y-6' data-anno='2'>
          <legend className='sr-only'>{ko ? '이름, 직군, 거주 지역' : 'Name, role, and location'}</legend>

          <RealNameField
            id='backfill-real-name'
            value={realName}
            onChange={setRealNameValue}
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
            onCountryChange={setCountryCodeValue}
            onCityChange={setCityValue}
            locale={locale}
            disabled={disabled}
            error={touched ? regionErr : undefined}
          />
        </fieldset>

        <div className='mt-6 space-y-5' data-anno='3'>
          <ProfileBackfillConsent
            locale={locale}
            discordLinked={Boolean(discord)}
            privacyAgreed={privacyAgreed}
            discordAgreed={discordAgreed}
            onPrivacyChange={setPrivacyAgreed}
            onDiscordChange={setDiscordAgreed}
            disabled={disabled}
            error={
              touched && !consentsValid
                ? ko
                  ? '필수 동의 항목을 확인해 주세요.'
                  : 'Please agree to the required terms.'
                : undefined
            }
          />
          {unlinkBlocked && (
            <div role='alert' className='rounded-control bg-error-50 p-3 type-body-sm text-error-700'>
              <p className='leading-relaxed'>
                {ko
                  ? '참여 중인 모든 스터디의 참여를 중단한 뒤 다시 시도해 주세요.'
                  : 'Please leave all active studies before disconnecting Discord.'}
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
            {pending
              ? ko
                ? '저장 중…'
                : 'Saving…'
              : problem === 'server'
                ? ko
                  ? '다시 시도'
                  : 'Try again'
                : ko
                  ? '입력 완료'
                  : 'Complete'}
          </Button>
        </div>
      </form>
      <div className='mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 px-1' data-anno='4'>
        <Link
          href={{ pathname: `/proto/core/${locale}/my/leave`, query: { next } }}
          className='inline-flex min-h-9 items-center type-label-sm text-fg-muted underline-offset-4 hover:text-fg-secondary hover:underline'
        >
          {ko ? '회원 탈퇴' : 'Delete account'}
        </Link>
        {discord && (
          <>
            <span aria-hidden='true' className='type-label-sm text-fg-muted'>
              ·
            </span>
            <button
              // ui-native: 카드 하단 회원 탈퇴 링크와 나란히 두는 보조 텍스트 액션
              type='button'
              onClick={handleDisconnectDiscord}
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

function OnboardingForm({ locale, scenario, next }: { locale: Locale; scenario: OnboardingScenario; next: string }) {
  const ko = locale === 'ko';
  const router = useRouter();
  const [draft, setDraft] = useState<OnboardingRequest>(() => initialDraft(scenario));
  const [touched, setTouched] = useState(['empty', 'nickname'].includes(scenario));
  const [nameTouched, setNameTouched] = useState(false);
  const [nicknameTouched, setNicknameTouched] = useState(false);
  const [composing, setComposing] = useState(false);
  const [problem, setProblem] = useState<'server' | 'expired' | null>(
    scenario === 'server' ? 'server' : scenario === 'expired' ? 'expired' : null,
  );
  const [pending, setPending] = useState(scenario === 'loading');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submitting = useRef(false);

  useEffect(() => {
    saveDraft(scenario, draft);
  }, [draft, scenario]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function update<K extends keyof OnboardingRequest>(field: K, value: OnboardingRequest[K]) {
    setDraft((previous) => ({ ...previous, [field]: value }));
  }

  const [nickStatus, setNickStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'error'>('idle');
  const nickAbort = useRef<AbortController | null>(null);
  const trimmedNick = draft.nickname.trim();
  const nickFormatError = composing ? undefined : nicknameError(draft.nickname, locale);

  useEffect(() => {
    nickAbort.current?.abort();
    if (composing || nickFormatError) {
      setNickStatus('idle');
      return;
    }
    const controller = new AbortController();
    nickAbort.current = controller;
    setNickStatus('checking');
    const debounce = setTimeout(() => {
      checkNicknameAvailability(trimmedNick, controller.signal)
        .then((result) => setNickStatus(result.available ? 'available' : 'taken'))
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setNickStatus('error');
        });
    }, 400);
    return () => {
      clearTimeout(debounce);
      controller.abort();
    };
  }, [trimmedNick, composing, nickFormatError]);

  const [ageConfirmed, setAgeConfirmed] = useState(['server', 'expired', 'loading'].includes(scenario));
  const requiredAgreed = ageConfirmed && draft.termsOfServiceAgreed && draft.privacyPolicyAgreed;

  const nameErr = realNameError(draft.realName, locale);
  const roleErr = jobError(draft.jobSelection, draft.jobCustom, locale);
  const regionErr = regionError(draft.countryCode, draft.city, locale);
  const valid =
    !nameErr &&
    !nicknameError(draft.nickname, locale) &&
    nickStatus !== 'taken' &&
    !roleErr &&
    !regionErr &&
    isOnboardingTimeZone(draft.timeZone) &&
    requiredAgreed;

  const nickLine: { text: string; tone: 'muted' | 'error' | 'ok' } = !trimmedNick
    ? touched || nicknameTouched
      ? { text: ko ? '닉네임을 입력해 주세요' : 'Enter a nickname.', tone: 'error' }
      : {
          text: ko ? '2~20자 · 한글, 영문, 숫자, 밑줄(_)' : '2 to 20 characters · Korean, letters, numbers, underscore (_)',
          tone: 'muted',
        }
    : nickFormatError
      ? { text: nickFormatError, tone: 'error' }
      : nickStatus === 'checking'
        ? { text: ko ? '확인 중입니다' : 'Checking…', tone: 'muted' }
        : nickStatus === 'available'
          ? { text: ko ? '사용할 수 있는 닉네임입니다' : 'This nickname is available', tone: 'ok' }
          : nickStatus === 'taken'
            ? { text: ko ? '이미 사용중인 닉네임입니다' : 'This nickname is taken', tone: 'error' }
            : nickStatus === 'error'
              ? {
                  text: ko ? '확인하지 못했습니다. 다시 시도해 주세요' : 'Could not check. Try again',
                  tone: 'muted',
                }
              : {
                  text: ko ? '2~20자 · 한글, 영문, 숫자, 밑줄(_)' : '2 to 20 characters · Korean, letters, numbers, underscore (_)',
                  tone: 'muted',
                };

  const [awaitingCheck, setAwaitingCheck] = useState(false);
  const disabled = pending || problem === 'expired';

  const sendRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (!awaitingCheck || nickStatus === 'checking') return;
    if (nickStatus === 'taken') {
      setAwaitingCheck(false);
      document.getElementById('onboarding-nickname')?.focus();
      return;
    }
    setAwaitingCheck(false);
    sendRef.current();
  }, [awaitingCheck, nickStatus]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    send();
  }

  sendRef.current = send;

  function send() {
    if (submitting.current || disabled) return;
    setTouched(true);
    if (!valid || composing) return;
    if (nickStatus === 'checking') {
      setAwaitingCheck(true);
      return;
    }
    setAwaitingCheck(false);
    submitting.current = true;
    setPending(true);
    setProblem(null);
    timer.current = setTimeout(() => {
      submitting.current = false;
      setPending(false);
      if (draft.nickname.trim().toLowerCase() === 'studyclub') {
        document.getElementById('onboarding-nickname')?.focus();
        return;
      }
      const trimmedRealName = draft.realName.trim();
      const jobCode = resolveJobCode(draft.jobSelection, draft.jobCustom);
      resetMemberData();
      setTimeZone(draft.timeZone, 'crew@example.com');
      setMarketing(draft.marketingAgreed);
      setUser({
        id: -1001,
        email: 'crew@example.com',
        nickname: draft.nickname.trim(),
        realName: trimmedRealName,
        jobTitle: jobCode,
        countryCode: draft.countryCode,
        city: draft.city,
        picture: null,
        role: 'MEMBER',
        timeZone: draft.timeZone,
        onboardingCompletedAt: new Date().toISOString(),
      });
      clearDrafts();
      try {
        sessionStorage.setItem(SUCCESS_KEY, JSON.stringify({ nickname: draft.nickname.trim(), locale }));
      } catch {
        /* Optional toast. */
      }
      router.replace(afterSignupPath(next, locale));
    }, 900);
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label={ko ? '회원가입 정보' : 'Complete your profile'}
      className='rounded-card border border-border bg-bg p-5 shadow-xs sm:p-8'
    >
      {problem && (
        <div
          data-anno='9'
          role='alert'
          className='mb-6 rounded-control border border-error-600/20 bg-error-50 p-4 type-body-sm text-error-700'
        >
          <div className='flex items-start gap-2'>
            <AlertCircle size={17} className='mt-0.5 shrink-0' />
            <p>
              {problem === 'expired'
                ? ko
                  ? '로그인 시간이 만료됐어요. 다시 로그인하면 입력하던 내용을 이어서 작성할 수 있어요.'
                  : 'Your session has expired. Log in again to continue where you left off.'
                : ko
                  ? '저장하지 못했어요. 입력한 내용은 유지됐으니 다시 시도해 주세요.'
                  : 'We couldn’t save your details. Your entries are still here. Please try again.'}
            </p>
          </div>
          {problem === 'expired' && (
            <Link
              onClick={() => saveDraft('default', draft)}
              href={`/proto/core/${locale}/login?scenario=returning&next=${encodeURIComponent(next)}`}
              className='mt-3 inline-flex font-semibold underline underline-offset-4'
            >
              {ko ? '다시 로그인' : 'Log in again'} <ArrowRight size={15} className='ml-1' />
            </Link>
          )}
        </div>
      )}

      <fieldset disabled={disabled} className='min-w-0 space-y-5'>
        <legend className='sr-only'>{ko ? '기본 정보와 약관 동의' : 'Profile details and agreements'}</legend>

        <RealNameField
          id='onboarding-real-name'
          annotation='2'
          value={draft.realName}
          onChange={(value) => update('realName', value)}
          onBlur={() => setNameTouched(true)}
          locale={locale}
          disabled={disabled}
          error={touched || nameTouched || draft.realName.trim() ? nameErr : undefined}
        />

        <div data-anno='3'>
          <Input
            id='onboarding-nickname'
            name='nickname'
            label={ko ? '닉네임' : 'Nickname'}
            required
            autoComplete='nickname'
            placeholder={ko ? '닉네임을 입력해 주세요' : 'Choose a nickname'}
            value={draft.nickname}
            onChange={(event) => update('nickname', event.target.value)}
            onBlur={() => setNicknameTouched(true)}
            onCompositionStart={() => setComposing(true)}
            onCompositionEnd={() => setComposing(false)}
            aria-invalid={nickLine.tone === 'error'}
            labelHint={`${draft.nickname.trim().length}/20`}
            className={`h-12 ${nickLine.tone === 'error' ? 'border-error-600 focus:border-error-600' : ''}`}
            aria-describedby='nickname-help'
          />
          <p
            id='nickname-help'
            role={nickLine.tone === 'error' ? 'alert' : undefined}
            className={`mt-1.5 flex items-center gap-1.5 type-label-sm ${
              nickLine.tone === 'ok' ? 'text-success-700' : nickLine.tone === 'error' ? 'text-error-700' : 'text-fg-muted'
            }`}
          >
            {nickLine.tone === 'ok' && <Check size={13} aria-hidden='true' />}
            {nickLine.text}
          </p>
        </div>

        <JobField
          id='onboarding-job'
          annotation='4'
          selection={draft.jobSelection}
          custom={draft.jobCustom}
          onSelectionChange={(value) => update('jobSelection', value)}
          onCustomChange={(value) => update('jobCustom', value)}
          locale={locale}
          disabled={disabled}
          error={touched || draft.jobSelection ? roleErr : undefined}
        />

        <RegionField
          id='onboarding-region'
          annotation='5'
          countryCode={draft.countryCode}
          city={draft.city}
          onCountryChange={(value) => update('countryCode', value)}
          onCityChange={(value) => update('city', value)}
          onSuggestedTimeZone={(zone) => update('timeZone', zone)}
          locale={locale}
          disabled={disabled}
          error={touched ? regionErr : undefined}
        />

        <TimeZoneField
          annotation='6'
          prioritizeCountries
          value={draft.timeZone}
          onChange={(value) => update('timeZone', value)}
          locale={locale}
          disabled={disabled}
          error={
            touched && !isOnboardingTimeZone(draft.timeZone)
              ? ko
                ? '시간대를 선택해 주세요.'
                : 'Choose a time zone.'
              : undefined
          }
        />

        <section className='border-t border-border pt-6' data-anno='7'>
          <h2 className='mb-4 type-title-md'>{ko ? '약관 동의' : 'Terms and agreements'}</h2>
          {!ko && (
            <p role='note' className='mb-4 rounded-control bg-surface-1 px-3 py-2.5 type-label-sm text-fg-muted'>
              The documents below are currently available in Korean. English versions have not been provided yet.
            </p>
          )}
          <OnboardingConsent
            locale={locale}
            disabled={disabled}
            values={{
              age: ageConfirmed,
              terms: draft.termsOfServiceAgreed,
              privacy: draft.privacyPolicyAgreed,
              marketing: draft.marketingAgreed,
            }}
            onChange={(key, value) => {
              if (key === 'age') {
                setAgeConfirmed(value);
                return;
              }
              update(
                key === 'terms' ? 'termsOfServiceAgreed' : key === 'privacy' ? 'privacyPolicyAgreed' : 'marketingAgreed',
                value,
              );
            }}
            error={
              (touched || scenario === 'empty') && !requiredAgreed
                ? ko
                  ? '필수 항목을 확인해 주세요.'
                  : 'Confirm the required items to join.'
                : undefined
            }
          />
        </section>
      </fieldset>

      <div className='mt-7' data-anno='8'>
        <Button
          type='submit'
          size='lg'
          className='w-full'
          disabled={!valid || composing || problem === 'expired'}
          loading={pending || awaitingCheck}
          trailingIcon={!pending ? <ArrowRight size={17} aria-hidden='true' /> : undefined}
        >
          {pending
            ? ko
              ? '가입 처리 중…'
              : 'Joining…'
            : problem === 'server'
              ? ko
                ? '다시 시도'
                : 'Try again'
              : ko
                ? '가입 완료'
                : 'Complete sign-up'}
        </Button>
      </div>
    </form>
  );
}
