'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { zodResolver } from '@hookform/resolvers/zod';
import type { Locale } from '@studyclub/types';
import { TimeZoneField, Button, Input } from '@studyclub/ui';
import { jobError, realNameError, regionError, resolveJobCode } from '@studyclub/utils';
import { AlertCircle, ArrowRight, Check } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';

import { toSessionUser } from '@/features/account/session';
import {
  getLoginMethod,
  getSuggestedNickname,
  getUser,
  logout,
  setSuggestedNickname,
  setUser,
} from '@/features/auth/auth';
import {
  clearDraft,
  hasOnboardingFieldErrors,
  initialDraft,
  isOnboardingTimeZone,
  nicknameError,
  parseOnboardingFieldErrors,
  returnPath,
  saveDraft,
  skipsDiscordStep,
  type OnboardingDraft,
  type OnboardingFieldErrors,
} from '@/features/onboarding/model';
import { OnboardingConsent } from '@/features/onboarding/OnboardingConsent';
import { OnboardingDiscord } from '@/features/onboarding/OnboardingDiscord';
import { completeOnboarding } from '@/features/onboarding/repository';
import { makeOnboardingSchema, type OnboardingFormValues } from '@/features/onboarding/schema';
import { checkNicknameAvailability } from '@/features/profile/nickname-repository';
import { subscribeToUserChanges } from '@/features/profile/use-display-timezone';
import { needsProfile, profileCompletionPath } from '@/features/profile-fields/access';
import { ProfileBackfill } from '@/features/profile-fields/ProfileBackfill';
import { JobField, RealNameField, RegionField } from '@/features/profile-fields/ProfileFields';
import { readGaClientId, track, trackSignUp } from '@/lib/analytics';
import { afterAnalyticsReady } from '@/lib/analytics-privacy-state';
import { ApiError } from '@/lib/http';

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
  const profileStep = search.get('step') === 'profile';
  const [ready, setReady] = useState(false);
  const [accountId, setAccountId] = useState<number | null>(null);

  useEffect(() => {
    if (discordStep) {
      setReady(true);
      return;
    }
    const user = getUser();
    if (!user) {
      const here = profileStep
        ? profileCompletionPath(locale, next)
        : `/${locale}/onboarding?next=${encodeURIComponent(next)}`;
      router.replace(`/${locale}/login?next=${encodeURIComponent(here)}`);
      return;
    }
    // 분기 순서: 온보딩 완료 여부 → 프로필 완성 여부
    if (profileStep) {
      if (!user.onboardingCompletedAt) {
        router.replace(`/${locale}/onboarding?next=${encodeURIComponent(next)}`);
        return;
      }
      setReady(true);
      return;
    }
    if (user.onboardingCompletedAt) {
      router.replace(needsProfile(user) ? profileCompletionPath(locale, next) : next);
      return;
    }
    setAccountId(user.id);
    setReady(true);
  }, [discordStep, profileStep, locale, next, router]);

  if (discordStep) return <OnboardingDiscord locale={locale} next={next} />;

  if (profileStep) {
    return (
      <div className='min-h-[80vh] bg-surface-1 px-4 pb-24 pt-8 sm:px-6 sm:pt-12'>
        <div className='mx-auto max-w-[540px]'>
          {ready ? <ProfileBackfill locale={locale} next={next} /> : null}
        </div>
      </div>
    );
  }

  return (
    <div className='min-h-[80vh] bg-surface-1 px-4 pb-24 pt-8 sm:px-6 sm:pt-12'>
      <div className='mx-auto max-w-[540px]'>
        <header className='mb-7 text-center'>
          <div className='mb-4 inline-flex items-center gap-1.5 rounded-full bg-brand-subtle px-3 py-1.5 type-label-sm text-primary-700'>
            <Check size={13} aria-hidden='true' />
            {locale === 'ko' ? 'Google 계정 연결 완료' : 'Google account connected'}
          </div>
          <h1 className='break-keep type-headline-lg sm:type-headline-lg'>
            {locale === 'ko' ? 'StudyClub에 오신 것을 환영해요' : 'Welcome to StudyClub'}
          </h1>
        </header>
        {ready && accountId != null ? (
          <OnboardingForm key={accountId} locale={locale} next={next} accountId={accountId} />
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

function OnboardingForm({ locale, next, accountId }: { locale: Locale; next: string; accountId: number }) {
  const ko = locale === 'ko';
  const router = useRouter();
  const schema = makeOnboardingSchema(locale);
  const { control, setValue, handleSubmit } = useForm<OnboardingFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { ...initialDraft(accountId, getSuggestedNickname()), ageConfirmed: false },
  });
  const values = useWatch({ control });
  const { ageConfirmed, draft } = useMemo(() => {
    const { ageConfirmed, ...draft } = values as OnboardingFormValues;
    return { ageConfirmed, draft };
  }, [values]);
  const [touched, setTouched] = useState(false);
  const [composing, setComposing] = useState(false);
  const [accountChanged, setAccountChanged] = useState(false);
  const [problem, setProblem] = useState<'expired' | 'input' | 'server' | null>(null);
  const [fieldErrors, setFieldErrors] = useState<OnboardingFieldErrors>({});
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const startTime = useRef(Date.now());
  const conflictCount = useRef(0);
  const prevRequiredAgreed = useRef(false);

  // 다른 탭의 로그인은 공유되지만 이 탭의 초안과 동의는 처음 폼을 연 계정에 속한다.
  const checkAccount = useCallback(() => {
    const current = getUser();
    if (current?.id === accountId) return true;
    if (current) setAccountChanged(true);
    else setProblem('expired');
    return false;
  }, [accountId]);

  useEffect(() => subscribeToUserChanges(checkAccount), [checkAccount]);

  useEffect(() => {
    saveDraft(accountId, draft);
  }, [accountId, draft]);

  function update(field: Exclude<keyof OnboardingDraft, 'consentVersion'>, value: OnboardingDraft[Exclude<keyof OnboardingDraft, 'consentVersion'>]) {
    setValue(field, value, { shouldDirty: true });
    if (field === 'realName') {
      setFieldErrors((previous) => ({ ...previous, realName: undefined }));
    } else if (field === 'jobSelection' || field === 'jobCustom') {
      setFieldErrors((previous) => ({ ...previous, jobTitle: undefined }));
    } else if (field === 'countryCode' || field === 'city') {
      setFieldErrors((previous) => ({ ...previous, region: undefined }));
    } else if (field === 'nickname') {
      setFieldErrors((previous) => ({ ...previous, nickname: undefined }));
    } else if (field === 'timeZone') {
      setFieldErrors((previous) => ({ ...previous, timeZone: undefined }));
    } else if (field === 'termsOfServiceAgreed' || field === 'privacyPolicyAgreed' || field === 'marketingAgreed') {
      setFieldErrors((previous) => ({ ...previous, consent: undefined }));
    }
  }

  useEffect(() => {
    track({ name: 'Onboarding Started', props: { suggested_nickname: getSuggestedNickname() !== null } });
  }, []);

  const [nickStatus, setNickStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'error'>('idle');
  const nickAbort = useRef<AbortController | null>(null);
  const trimmedNick = draft.nickname.trim();
  const nickFormatError = composing ? undefined : nicknameError(draft.nickname, locale);

  useEffect(() => {
    nickAbort.current?.abort();
    if (composing || nickFormatError || !trimmedNick) {
      setNickStatus('idle');
      return;
    }
    const controller = new AbortController();
    nickAbort.current = controller;
    setNickStatus('checking');
    const timer = setTimeout(() => {
      checkNicknameAvailability(trimmedNick, controller.signal)
        .then((result) => setNickStatus(result.available ? 'available' : 'taken'))
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          if (err instanceof ApiError && err.status === 401) {
            setProblem('expired');
            return;
          }
          setNickStatus('error');
        });
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmedNick, composing, nickFormatError]);

  const requiredAgreed = ageConfirmed && draft.termsOfServiceAgreed && draft.privacyPolicyAgreed;
  const [nameTouched, setNameTouched] = useState(false);
  const nameErr = realNameError(draft.realName, locale);
  const roleErr = jobError(draft.jobSelection, draft.jobCustom, locale);
  const regionErr = regionError(draft.countryCode, draft.city, locale);

  useEffect(() => {
    if (requiredAgreed && !prevRequiredAgreed.current) {
      track({
        name: 'Onboarding Consents Agreed',
        props: {
          terms_agreed: draft.termsOfServiceAgreed,
          privacy_agreed: draft.privacyPolicyAgreed,
          marketing_agreed: draft.marketingAgreed,
        },
      });
    }
    prevRequiredAgreed.current = requiredAgreed;
  }, [requiredAgreed, draft.termsOfServiceAgreed, draft.privacyPolicyAgreed, draft.marketingAgreed]);

  const valid = schema.safeParse({ ...draft, ageConfirmed }).success && nickStatus !== 'taken';

  /** 서버 닉네임 오류가 있으면 초록「사용 가능」을 빨간 오류로 교체한다. */
  const nickLine: { text: string; tone: 'muted' | 'error' | 'ok' } = fieldErrors.nickname
    ? { text: fieldErrors.nickname, tone: 'error' }
    : !trimmedNick
      ? touched
        ? { text: ko ? '닉네임을 입력해 주세요' : 'Enter a nickname.', tone: 'error' }
        : {
            text: ko
              ? '2~20자 · 한글, 영문, 숫자, 밑줄(_)'
              : '2 to 20 characters · Korean, letters, numbers, underscore (_)',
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
                    text: ko
                      ? '2~20자 · 한글, 영문, 숫자, 밑줄(_)'
                      : '2 to 20 characters · Korean, letters, numbers, underscore (_)',
                    tone: 'muted',
                  };

  const timeZoneError =
    fieldErrors.timeZone ??
    (touched && !isOnboardingTimeZone(draft.timeZone)
      ? ko
        ? '시간대를 다시 선택해 주세요'
        : 'Choose a time zone again.'
      : undefined);

  const consentError =
    fieldErrors.consent ??
    (touched && !requiredAgreed
      ? ko
        ? '필수 항목을 확인해 주세요.'
        : 'Confirm the required items to join.'
      : undefined);

  const [awaitingCheck, setAwaitingCheck] = useState(false);
  const disabled = pending || accountChanged || problem === 'expired';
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
    setTouched(true);
    void handleSubmit(send)();
  }

  sendRef.current = () => {
    void handleSubmit(send)();
  };

  async function send() {
    if (submitting.current || disabled) return;
    setTouched(true);
    if (!valid || composing) return;
    if (nickStatus === 'checking') {
      setAwaitingCheck(true);
      return;
    }
    setAwaitingCheck(false);
    if (!checkAccount()) return;
    submitting.current = true;
    setPending(true);
    setProblem(null);
    setFieldErrors({});
    try {
      track({
        name: 'Onboarding Nickname Submitted',
        props: {
          used_suggested_name: getSuggestedNickname() !== null && draft.nickname.trim() === getSuggestedNickname(),
          nickname_length: draft.nickname.trim().length,
        },
      });
      const account = await completeOnboarding({
        age14Confirmed: ageConfirmed,
        termsOfServiceAgreed: draft.termsOfServiceAgreed,
        privacyPolicyAgreed: draft.privacyPolicyAgreed,
        marketingAgreed: draft.marketingAgreed,
        realName: draft.realName.trim(),
        nickname: draft.nickname.trim(),
        jobTitle: resolveJobCode(draft.jobSelection, draft.jobCustom),
        countryCode: draft.countryCode,
        city: draft.city,
        timeZone: draft.timeZone,
        gaClientId: readGaClientId(),
      });
      if (!checkAccount()) return;
      if (account.id !== accountId) {
        setAccountChanged(true);
        return;
      }
      setUser(toSessionUser(account));
      setSuggestedNickname(null);
      clearDraft(accountId);
      // 온보딩 최초 완료 = 가입 확정 (서버 user.registered 와 같은 지점)
      afterAnalyticsReady(
        () => getUser()?.id === account.id,
        () => {
          trackSignUp(getLoginMethod());
          track({
            name: 'Onboarding Completed',
            props: {
              time_to_complete_sec: Math.round((Date.now() - startTime.current) / 1000),
              marketing_agreed: draft.marketingAgreed,
            },
          });
        },
      );
      // 가입 완료와 디스코드 연결은 독립 — 일반 가입 · 스터디 신청은 연결 단계로 보내고,
      // 행사 신청 · 문의 작성 · 개선 의견은 디스코드 단계 없이 바로 원래 작성 창으로 돌아간다 (DSC-03, #621)
      router.replace(
        skipsDiscordStep(next) ? next : `/${locale}/onboarding?step=discord&next=${encodeURIComponent(next)}`,
      );
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setProblem('expired');
          setFieldErrors({});
        } else if (err.status === 409) {
          conflictCount.current += 1;
          track({ name: 'Onboarding Nickname Conflict', props: { attempt_count: conflictCount.current } });
          setNickStatus('taken');
          setFieldErrors({ nickname: ko ? '이미 사용중인 닉네임입니다' : 'This nickname is taken' });
          document.getElementById('onboarding-nickname')?.focus();
        } else if (err.status === 400) {
          const parsed = parseOnboardingFieldErrors(err.message, locale);
          setFieldErrors(parsed);
          setProblem('input');
          if (parsed.nickname) {
            setNickStatus('idle');
            document.getElementById('onboarding-nickname')?.focus();
          }
        } else {
          setProblem('server');
          setFieldErrors({});
        }
      } else {
        setProblem('server');
        setFieldErrors({});
      }
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  if (accountChanged) {
    return (
      <div role='alert' className='rounded-card border border-border bg-bg p-5 type-body-sm sm:p-8'>
        <p>
          {ko
            ? '로그인한 계정이 바뀌었어요. 화면을 새로 불러와 현재 계정으로 다시 입력해 주세요.'
            : 'Your signed-in account has changed. Reload the page and enter your details for the current account.'}
        </p>
        <Button type='button' variant='secondary' size='sm' className='mt-3' onClick={() => window.location.reload()}>
          {ko ? '화면 새로 불러오기' : 'Reload'}
        </Button>
      </div>
    );
  }

  const topAlertText =
    problem === 'expired'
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
    <form
      onSubmit={submit}
      noValidate
      aria-label={ko ? '회원가입 정보' : 'Complete your profile'}
      className='rounded-card border border-border bg-bg p-5 shadow-xs sm:p-8'
    >
      {topAlertText && (
        <div
          role='alert'
          className='mb-6 rounded-control border border-error-600/20 bg-error-50 p-4 type-body-sm text-error-700'
        >
          <div className='flex items-start gap-2'>
            <AlertCircle size={17} className='mt-0.5 shrink-0' />
            <p className=''>{topAlertText}</p>
          </div>
          {problem === 'expired' && (
            <Link
              onClick={() => {
                saveDraft(accountId, draft);
                void logout();
              }}
              href={`/${locale}/login?next=${encodeURIComponent(`/${locale}/onboarding?next=${encodeURIComponent(next)}`)}`}
              className='mt-3 inline-flex font-semibold underline underline-offset-4'
            >
              {ko ? '다시 로그인' : 'Log in again'} <ArrowRight size={15} className='ml-1' />
            </Link>
          )}
        </div>
      )}

      <fieldset disabled={disabled} className='min-w-0 space-y-6'>
        <legend className='sr-only'>{ko ? '기본 정보와 약관 동의' : 'Profile details and agreements'}</legend>
        <RealNameField
          id='onboarding-real-name'
          value={draft.realName}
          onChange={(value) => update('realName', value)}
          onBlur={() => setNameTouched(true)}
          locale={locale}
          disabled={disabled}
          error={fieldErrors.realName ?? (touched || nameTouched || draft.realName.trim() ? nameErr : undefined)}
        />

        <div>
          <Input
            id='onboarding-nickname'
            name='nickname'
            label={ko ? '닉네임' : 'Nickname'}
            required
            autoComplete='nickname'
            placeholder={ko ? '함께 사용할 이름을 입력해 주세요' : 'Choose a name for the community'}
            value={draft.nickname}
            onChange={(event) => update('nickname', event.target.value)}
            onBlur={() => {
              setTouched(true);
              setComposing(false);
            }}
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
            className={`mt-2 flex items-center gap-1.5 type-label-sm ${
              nickLine.tone === 'ok'
                ? 'text-success-700'
                : nickLine.tone === 'error'
                  ? 'text-error-700'
                  : 'text-fg-muted'
            }`}
          >
            {nickLine.tone === 'ok' && <Check size={13} aria-hidden='true' />}
            {nickLine.text}
          </p>
        </div>

        <JobField
          id='onboarding-job'
          selection={draft.jobSelection}
          custom={draft.jobCustom}
          onSelectionChange={(value) => update('jobSelection', value)}
          onCustomChange={(value) => update('jobCustom', value)}
          locale={locale}
          disabled={disabled}
          error={fieldErrors.jobTitle ?? (touched || draft.jobSelection ? roleErr : undefined)}
        />

        <RegionField
          id='onboarding-region'
          countryCode={draft.countryCode}
          city={draft.city}
          onCountryChange={(value) => update('countryCode', value)}
          onCityChange={(value) => update('city', value)}
          onSuggestedTimeZone={(zone) => update('timeZone', zone)}
          locale={locale}
          disabled={disabled}
          error={fieldErrors.region ?? (touched ? regionErr : undefined)}
        />

        <TimeZoneField
          value={draft.timeZone}
          onChange={(value) => update('timeZone', value)}
          locale={locale}
          disabled={disabled}
          error={timeZoneError}
        />

        <section className='border-t border-border pt-6'>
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
                setValue('ageConfirmed', value, { shouldDirty: true });
                setFieldErrors((previous) => ({ ...previous, consent: undefined }));
                return;
              }
              update(
                key === 'terms'
                  ? 'termsOfServiceAgreed'
                  : key === 'privacy'
                    ? 'privacyPolicyAgreed'
                    : 'marketingAgreed',
                value,
              );
            }}
            error={consentError}
          />
        </section>
      </fieldset>

      <div className='mt-7'>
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
            : problem === 'input' || problem === 'server' || hasOnboardingFieldErrors(fieldErrors)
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
