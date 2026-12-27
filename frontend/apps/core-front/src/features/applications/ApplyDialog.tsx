'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';

import { zodResolver } from '@hookform/resolvers/zod';
import type { ApiStudyApplicationForm } from '@studyclub/mock/msw';
import { type ApplicationQuestionType, type MemberRegion } from '@studyclub/types';
import type { Locale, Study } from '@studyclub/types';
import { Button, ButtonLink, Checkbox, HelpPopover, Modal } from '@studyclub/ui';
import { categoriesOf } from '@studyclub/utils';
import { CalendarClock, ExternalLink } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import type { z } from 'zod';

import { FormHeaderCard, QuestionFillView, formCardClass } from '@/features/applications/ApplicationFormUi';
import { DiscordNicknameField } from '@/features/applications/DiscordNicknameField';
import { saveApplyDraft, takeApplyDraft } from '@/features/applications/draft';
import { keepUnchangedQuestions, sameQuestions } from '@/features/applications/form-changes';
import { useStudyApplicationForm, useSubmitApplication } from '@/features/applications/queries';
import { AVAILABLE_DAYS, makeApplySchema, normalizeSingleLine } from '@/features/applications/schema';
import { addApplication, getApplication } from '@/features/applications/storage';
import { StudyIntro } from '@/features/applications/StudyIntro';
import { clearSession, getUser } from '@/features/auth/auth';
import { formatEventInstant } from '@/features/events/format';
import { useMyStudies } from '@/features/my-studies/queries';
import { syncDiscordNickname } from '@/features/profile/discord';
import { getRegion } from '@/features/profile/local-state';
import { useDisplayTimeZone } from '@/features/profile/use-display-timezone';
import { studyTimezoneLabel } from '@/features/studies/recruit';
import { track } from '@/lib/analytics';
import { ApiError } from '@/lib/http';
import { m, t } from '@/lib/i18n';

const FORM_CHANGED = {
  ko: '신청 폼이 변경되었어요. 바뀐 질문을 확인한 뒤 다시 신청해 주세요.',
  en: 'The application form has changed. Review the updated questions and apply again.',
};

function StudyFormHeader({
  study,
  form,
  locale,
}: {
  study: Study;
  form: ApiStudyApplicationForm | null;
  locale: Locale;
}) {
  const cats = categoriesOf(study);
  const schedule = form?.schedule ? form.schedule : t({ ko: '일정 미정', en: 'Schedule TBD' }, locale);
  const viewer = useDisplayTimeZone();
  const deadline =
    study.deadlineLabel ?? (form?.recruitDeadline ? formatEventInstant(form.recruitDeadline, viewer, locale) : null);
  const deadlineLabel = deadline
    ? t({ ko: `${deadline}까지 모집`, en: `Apply by ${deadline}` }, locale)
    : t({ ko: '모집 기한 미정', en: 'Deadline TBD' }, locale);

  return (
    <div>
      <FormHeaderCard
        title={form?.title ?? t(study.title, locale)}
        summary={form?.description ?? t(study.summary, locale)}
        aside={cats.join(' · ')}
      />
      <section className={`${formCardClass()} mt-3`}>
        <dl className='flex flex-col gap-2 type-body-sm'>
          <div className='flex items-start gap-2'>
            <dt className='shrink-0 font-semibold text-fg'>
              {t({ ko: '모집 시간대', en: 'Recruiting time zone' }, locale)}
            </dt>
            <dd className='text-fg-secondary'>{studyTimezoneLabel(study, locale)}</dd>
          </div>
          <div className='flex items-start gap-2'>
            <dt className='shrink-0 font-semibold text-fg'>{m('common.schedule', locale)}</dt>
            <dd className='flex items-center gap-1.5 text-fg-secondary'>
              <CalendarClock size={13} strokeWidth={1.75} className='shrink-0' />
              {schedule}
            </dd>
          </div>
          <div className='flex items-start gap-2'>
            <dt className='shrink-0 font-semibold text-fg'>{m('detail.deadline', locale)}</dt>
            <dd className='text-fg-secondary'>{deadlineLabel}</dd>
          </div>
        </dl>
        {form?.detail && <StudyIntro detail={form.detail} locale={locale} />}
      </section>
    </div>
  );
}

export function ApplyDialog({
  study,
  locale,
  open,
  onClose,
  onSubmitted,
  onDeadline,
  onRequireDiscord,
  onRequireStep,
  onWithdrawn,
}: {
  study: Study;
  locale: Locale;
  open: boolean;
  onClose: () => void;
  onSubmitted: () => void;
  onDeadline?: (label: string) => void;
  onRequireDiscord?: () => void;
  /** 401 로그인 · 403 `ONBOARDING_REQUIRED` 가입 온보딩 · 403 `PROFILE_REQUIRED` 보충 입력으로 보낸다 */
  onRequireStep?: (step: 'login' | 'onboarding' | 'profile') => void;
  onWithdrawn?: () => void;
}) {
  const {
    data: formData,
    isLoading,
    isFetching,
    isError: formError,
    refetch: refetchForm,
  } = useStudyApplicationForm(study.study_id, open);
  const form = formData ?? null;
  const formLoading = isLoading || isFetching;

  const submitMutation = useSubmitApplication(study.study_id);
  const saving = submitMutation.isPending;
  const submitting = useRef(false);

  // 묻는지는 서버가 정한다 (클럽은 묻지 않는다)
  const fixedSchedule = form && (form.scheduleConfirmRequired ?? Boolean(form.schedule)) ? form.schedule : null;
  const extraQuestions = useMemo(
    () =>
      (form?.questions ?? []).map((q) => ({
        ...q,
        type: q.type.toLowerCase() as ApplicationQuestionType,
      })),
    [form?.questions],
  );
  const askDays = form?.askAvailableDays !== false;

  const applySchema = useMemo(
    () =>
      makeApplySchema({
        extraQuestions,
        hasFixedSchedule: Boolean(fixedSchedule),
        locale,
      }),
    [extraQuestions, fixedSchedule, locale],
  );

  const [myRegion, setMyRegion] = useState<MemberRegion>('KR');
  useEffect(() => setMyRegion(getRegion()), [open]);

  type FormInput = z.input<typeof applySchema>;
  type FormValues = z.output<typeof applySchema>;
  const { control, setValue, getValues, reset, handleSubmit } = useForm<FormInput, unknown, FormValues>({
    resolver: zodResolver(applySchema),
    defaultValues: { agreed: false, days: [], discordNickname: '', answers: {}, otherSelected: {}, otherTexts: {} },
    shouldFocusError: false,
  });
  const values = useWatch({ control });
  const {
    agreed = false,
    days = [],
    discordNickname: draftNick = '',
    answers = {},
    otherSelected = {},
    otherTexts = {},
  } = values as FormValues;
  const [error, setError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const sessionNotice = useRef<HTMLDivElement>(null);
  // 401 뒤에는 로그인 정보가 비어 있을 수 있어, 답을 쓴 회원 번호를 창을 열 때 잡아 둔다
  const ownerId = useRef<number | null>(null);
  const router = useRouter();
  const { data: myStudies } = useMyStudies(done ? getUser()?.id : undefined);
  const relation = myStudies?.find((s) => s.study_id === study.study_id)?.relation;
  const myStudiesTab = relation === 'UPCOMING' ? 'upcoming' : relation === 'ONGOING' ? 'active' : 'all';
  const myStudiesHref = `/${locale}/my/joined?status=${myStudiesTab}`;
  const [invalidKey, setInvalidKey] = useState<string | null>(null);
  const [attention, setAttention] = useState(0);
  const [refreshingNick, setRefreshingNick] = useState(false);
  // 초기 조회나 새로고침을 기다리는 동안 지원자가 별명을 고쳤으면 그 응답은 버린다.
  const nicknameRevision = useRef(0);
  const [nickError, setNickError] = useState<string | null>(null);
  const shownQuestions = useRef<ApiStudyApplicationForm['questions'] | null>(null);

  const dialogOpenTracked = useRef(false);

  useEffect(() => {
    if (open && form && !dialogOpenTracked.current) {
      dialogOpenTracked.current = true;
      track({
        name: 'Study Apply Dialog Opened',
        props: {
          study_id: String(study.study_id),
          has_fixed_schedule: form.scheduleConfirmRequired ?? !!form.schedule,
          my_region: myRegion,
        },
      });
    }
    if (!open) dialogOpenTracked.current = false;
  }, [open, form, myRegion, study.study_id]);

  useEffect(() => {
    if (!open || days.length === 0) return;
    const timer = setTimeout(() => {
      track({
        name: 'Study Apply Slots Selected',
        props: {
          study_id: String(study.study_id),
          selected_slots_count: days.length,
          selected_days: days,
          region: myRegion,
        },
      });
    }, 500);
    return () => clearTimeout(timer);
  }, [days, open, myRegion, study.study_id]);

  const discordRef = useRef<HTMLElement>(null);
  const scheduleRef = useRef<HTMLElement>(null);
  const daysRef = useRef<HTMLElement>(null);
  const questionRefs = useRef<Record<string, HTMLElement | null>>({});

  function cardClass(key: string) {
    return invalidKey === key
      ? 'apply-invalid rounded-xl border-2 border-error-600 bg-error-50 px-6 py-5'
      : formCardClass();
  }

  function fieldOf(key: string | null) {
    if (!key) return null;
    if (key === 'discord') return discordRef.current;
    if (key === 'schedule') return scheduleRef.current;
    if (key === 'days') return daysRef.current;
    return questionRefs.current[key] ?? null;
  }

  function markInvalid(key: string, message: string) {
    setInvalidKey(key);
    setAttention((n) => n + 1);
    setError(message);
  }

  function clearInvalid(key: string) {
    setError(null);
    setInvalidKey((cur) => (cur === key ? null : cur));
  }

  function FieldHint({ field }: { field: string }) {
    if (invalidKey !== field || !error) return null;
    return (
      <p role='alert' className='mt-2 type-label-sm text-error-700'>
        {error}
      </p>
    );
  }

  useEffect(() => {
    if (!open || !invalidKey) return;
    const el = fieldOf(invalidKey);
    if (!el) return;
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const id = window.setTimeout(() => {
      const control =
        el.querySelector<HTMLElement>('input:not([disabled]), textarea:not([disabled]), select:not([disabled])') ??
        el.querySelector<HTMLElement>('button:not([disabled])');
      (control ?? el).focus({ preventScroll: true });
    }, 280);
    return () => window.clearTimeout(id);
  }, [invalidKey, attention, open]);

  useEffect(() => {
    if (!open) return;
    // 온보딩 · 보충 입력 · 연동을 거쳐 돌아왔으면 쓰던 내용을 한 번 복원한다
    const draftOwner = getUser();
    ownerId.current = draftOwner?.id ?? null;
    const restored = draftOwner ? takeApplyDraft(draftOwner.id, study.study_id) : null;
    reset(
      restored ?? {
        agreed: false,
        days: [],
        discordNickname: '',
        answers: {},
        otherSelected: {},
        otherTexts: {},
      },
    );
    setNickError(null);
    setRefreshingNick(false);
    // 이름·직군·도시가 포함된 별명은 세션이나 초안에 저장하지 않는다.
    if (draftOwner) {
      const revision = ++nicknameRevision.current;
      void syncDiscordNickname(draftOwner.id).then((nick) => {
        if (nick && revision === nicknameRevision.current && getUser()?.id === draftOwner.id) {
          setValue('discordNickname', nick);
        }
      });
    }
    setError(null);
    setInvalidKey(null);
    setAttention(0);
    setSubmitError(null);
    setSessionExpired(false);
    setDone(false);
    shownQuestions.current = null;
    return () => {
      nicknameRevision.current += 1;
    };
  }, [open, reset, setValue, study.study_id]);

  // 폼을 다시 읽었더니(409 뒤) 질문이 바뀌었으면 바뀌지 않은 질문의 답만 남긴다
  useEffect(() => {
    if (!open || !form) return;
    const previous = shownQuestions.current;
    shownQuestions.current = form.questions;
    if (!previous || sameQuestions(previous, form.questions)) return;
    const answersBefore = getValues('answers') ?? {};
    const answersAfter = keepUnchangedQuestions(previous, form.questions, answersBefore);
    setValue('answers', answersAfter);
    setValue('otherSelected', keepUnchangedQuestions(previous, form.questions, getValues('otherSelected') ?? {}));
    setValue('otherTexts', keepUnchangedQuestions(previous, form.questions, getValues('otherTexts') ?? {}));
    if (Object.keys(answersAfter).length < Object.keys(answersBefore).length) setSubmitError(t(FORM_CHANGED, locale));
  }, [open, form, getValues, setValue, locale]);

  function close(silent = false) {
    if (!done && !silent) {
      track({
        name: 'Study Apply Dialog Dismissed',
        props: {
          study_id: String(study.study_id),
          interaction_step: agreed ? 'schedule' : days.length > 0 ? 'slots' : 'idle',
        },
      });
    }
    reset({ agreed: false, days: [], discordNickname: '', answers: {}, otherSelected: {}, otherTexts: {} });
    setError(null);
    setInvalidKey(null);
    setAttention(0);
    setSubmitError(null);
    setSessionExpired(false);
    if (done) onSubmitted();
    setDone(false);
    onClose();
  }

  useEffect(() => {
    if (sessionExpired) sessionNotice.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }, [sessionExpired]);

  function keepDraft() {
    if (ownerId.current !== null)
      saveApplyDraft(ownerId.current, study.study_id, getValues() as Parameters<typeof saveApplyDraft>[2]);
  }

  function login() {
    keepDraft();
    close(true);
    clearSession();
    onRequireStep?.('login');
  }

  // window.open 에 'noopener' 를 주면 늘 null 이 돌아와 차단됐는지 알 수 없다
  function openMyStudies(e: MouseEvent<HTMLAnchorElement>) {
    e.preventDefault();
    const opened = window.open(myStudiesHref, '_blank');
    if (opened) opened.opener = null;
    else router.push(myStudiesHref);
  }

  /** 새로고침 — 프로필로 만든 서버 별명을 서버에서 다시 읽는다. 연동은 더 이상 별명을 덮어쓰지 않으므로 팝업을 열지 않는다 */
  async function refreshNickname() {
    const user = getUser();
    if (!user || refreshingNick) return;
    const revision = ++nicknameRevision.current;
    setRefreshingNick(true);
    setNickError(null);
    try {
      const nick = await syncDiscordNickname(user.id);
      if (revision !== nicknameRevision.current || getUser()?.id !== user.id) return;
      if (nick) {
        clearInvalid('discord');
        setValue('discordNickname', nick, { shouldDirty: true });
      } else {
        setNickError(
          t(
            {
              ko: '별명을 불러오지 못했습니다. 다시 시도하거나 직접 입력해 주세요.',
              en: 'Could not load your nickname. Try again or type it in.',
            },
            locale,
          ),
        );
      }
    } finally {
      if (revision === nicknameRevision.current) setRefreshingNick(false);
    }
  }

  function toggleDay(key: string) {
    clearInvalid('days');
    setValue('days', days.includes(key) ? days.filter((x) => x !== key) : [...days, key], { shouldDirty: true });
  }

  async function submitValid({
    discordNickname: draftNick,
    days,
    answers,
    otherSelected,
    otherTexts,
    agreed,
  }: FormValues) {
    if (saving || submitting.current) return;
    if (getApplication(study.id)) {
      onSubmitted();
      return;
    }

    submitting.current = true;
    setError(null);
    setInvalidKey(null);
    setSubmitError(null);
    setSessionExpired(false);
    const normalizedNick = normalizeSingleLine(draftNick);

    track({
      name: 'Study Apply Submitted',
      props: {
        study_id: String(study.study_id),
        study_title_ko: study.title.ko,
        study_category: study.category ?? '',
        study_status: study.status,
        has_fixed_schedule: !!fixedSchedule,
        selected_slots_count: days.length,
        region: myRegion,
        schedule_confirmed: agreed,
      },
    });

    try {
      const finalAnswers: Record<string, string | string[]> = {};
      for (const q of extraQuestions) {
        if (q.type === 'checkbox') {
          const selected = Array.isArray(answers[q.id]) ? [...(answers[q.id] as string[])] : [];
          if (otherSelected[q.id] && otherTexts[q.id]?.trim()) {
            selected.push(normalizeSingleLine(otherTexts[q.id]));
          }
          if (selected.length > 0) {
            finalAnswers[q.id] = selected;
          }
        } else if (q.type === 'radio' && otherSelected[q.id]) {
          finalAnswers[q.id] = normalizeSingleLine(otherTexts[q.id]);
        } else if (answers[q.id] !== undefined && answers[q.id] !== '') {
          finalAnswers[q.id] = answers[q.id];
        }
      }

      const reqBody: {
        discordNickname: string;
        availableDays: string[];
        answers: Record<string, string | string[]>;
        scheduleAgreed?: boolean;
        questionVersion?: string;
      } = {
        discordNickname: normalizedNick,
        availableDays: askDays ? days : [],
        answers: finalAnswers,
      };
      if (fixedSchedule) reqBody.scheduleAgreed = agreed;
      if (form?.questionVersion) reqBody.questionVersion = form.questionVersion;

      await submitMutation.mutateAsync(reqBody);

      addApplication({
        studyId: study.id,
        appliedAt: new Date().toISOString().slice(0, 10),
        status: 'pending',
        region: myRegion,
        cells: days,
      });
      setDone(true);
      track({
        name: 'Study Apply Completed',
        props: {
          study_id: String(study.study_id),
          study_title_ko: study.title.ko,
          study_category: study.category ?? '',
          study_status: study.status,
          apply_type: 'internal',
        },
      });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 403) {
          // 403 은 셋이다: 온보딩 미완료 · 프로필 미완성 · 디스코드 미연동. 상태 코드가 아니라 errorCode 로 가른다
          const code = (err.body as { errorCode?: string } | undefined)?.errorCode;
          keepDraft();
          close(true);
          if (code === 'ONBOARDING_REQUIRED' || code === 'PROFILE_REQUIRED') {
            onRequireStep?.(code === 'ONBOARDING_REQUIRED' ? 'onboarding' : 'profile');
            return;
          }
          onRequireDiscord?.();
          return;
        }

        if (err.status === 409) {
          if ((err.body as { errorCode?: string } | undefined)?.errorCode === 'APPLICATION_FORM_CHANGED') {
            setSubmitError(t(FORM_CHANGED, locale));
            void refetchForm();
            return;
          }

          if ((err.body as { errorCode?: string } | undefined)?.errorCode === 'STUDY_WITHDRAWN') {
            close(true);
            onWithdrawn?.();
            return;
          }

          if (err.message.includes('이미 신청')) {
            addApplication({
              studyId: study.id,
              appliedAt: new Date().toISOString().slice(0, 10),
              status: 'pending',
              region: myRegion,
              cells: days,
            });
            onSubmitted();
            return;
          }

          if (err.message.includes('이미 참여')) {
            setSubmitError(
              t({ ko: '이미 참여 중인 스터디입니다.', en: 'You are already participating in this study.' }, locale),
            );
            return;
          }

          if (err.message.includes('정원')) {
            const label = t({ ko: '정원 마감', en: 'Full' }, locale);
            close(true);
            onDeadline?.(label);
            return;
          }

          const label = t({ ko: '모집 마감', en: 'Recruiting closed' }, locale);
          close(true);
          onDeadline?.(label);
          return;
        }
      }

      track({
        name: 'Study Apply Failed',
        props: {
          study_id: String(study.study_id),
          error_type: err instanceof ApiError ? 'server' : 'network',
          validation_field: null,
        },
      });
      if (err instanceof ApiError && err.status === 401) {
        setSessionExpired(true);
        return;
      }
      setSubmitError(
        err instanceof ApiError && err.message
          ? err.message
          : t({ ko: '신청하지 못했습니다. 다시 시도해 주세요.', en: 'Application failed. Please try again.' }, locale),
      );
    } finally {
      submitting.current = false;
    }
  }

  const submit = handleSubmit(submitValid, (errors) => {
    // Schema issues follow the displayed card order, including dynamic questions.
    const first = Object.entries(errors)[0];
    if (!first) return;
    const [key, issue] = first;
    if (issue && 'message' in issue && typeof issue.message === 'string') markInvalid(key, issue.message);
  });

  return (
    <Modal
      open={open}
      onClose={saving ? () => {} : () => close()}
      size='lg'
      title={
        done
          ? t({ ko: '스터디 신청 완료', en: 'Application submitted' }, locale)
          : t({ ko: '스터디 신청', en: 'Apply to study' }, locale)
      }
      footer={
        done ? (
          <>
            <ButtonLink variant='secondary' href={`/${locale}/studies`} linkAs={Link} onClick={() => close()}>
              {t({ ko: '스터디 목록', en: 'Study list' }, locale)}
            </ButtonLink>
            <ButtonLink
              href={myStudiesHref}
              external
              trailingIcon={<ExternalLink />}
              aria-label={t({ ko: '내 스터디 (새 창)', en: 'My study room (opens in a new window)' }, locale)}
              onClick={openMyStudies}
            >
              {t({ ko: '내 스터디', en: 'My study room' }, locale)}
            </ButtonLink>
          </>
        ) : (
          <>
            <Button variant='secondary' onClick={() => close()} disabled={saving}>
              {t({ ko: '취소', en: 'Cancel' }, locale)}
            </Button>
            <Button onClick={submit} loading={saving} disabled={!form || formLoading || formError}>
              {t({ ko: '신청', en: 'Apply' }, locale)}
            </Button>
          </>
        )
      }
    >
      {done ? (
        // 신청하면 곧 참여다 — 승인 대기가 없다 (POL-0004)
        <p className='py-4 type-body-sm text-fg'>
          {t(
            {
              ko: '스터디 신청이 완료되었습니다. 내 스터디에서 일정과 공지를 볼 수 있습니다.',
              en: 'Your application is in. You can see the schedule and notices in My study room.',
            },
            locale,
          )}
        </p>
      ) : (
        <div className='-mx-6 -my-4 h-full bg-surface-1 px-6 py-4'>
          <div className='flex flex-col gap-3'>
            {formLoading ? (
              <div className='flex flex-col items-center justify-center py-16 text-center'>
                <p className='type-body-sm text-fg-secondary'>{t({ ko: '불러오는 중…', en: 'Loading…' }, locale)}</p>
              </div>
            ) : formError ? (
              <div className='flex flex-col items-center justify-center gap-3 py-16 text-center'>
                <p className='type-body-sm text-fg-secondary'>
                  {t(
                    {
                      ko: '신청 폼을 불러오지 못했습니다. 다시 시도해 주세요.',
                      en: 'Failed to load the application form. Please try again.',
                    },
                    locale,
                  )}
                </p>
                <Button variant='secondary' onClick={() => void refetchForm()}>
                  {t({ ko: '다시 시도', en: 'Retry' }, locale)}
                </Button>
              </div>
            ) : (
              <>
                <StudyFormHeader study={study} form={form} locale={locale} />

                <section ref={discordRef} tabIndex={-1} className={`${cardClass('discord')} outline-none`}>
                  <DiscordNicknameField
                    locale={locale}
                    value={draftNick}
                    invalid={invalidKey === 'discord'}
                    refreshing={refreshingNick}
                    error={nickError}
                    onChange={(value) => {
                      nicknameRevision.current += 1;
                      setRefreshingNick(false);
                      setNickError(null);
                      clearInvalid('discord');
                      setValue('discordNickname', value, { shouldDirty: true });
                    }}
                    onRefresh={() => void refreshNickname()}
                  />
                  <FieldHint field='discord' />
                </section>

                {askDays && (
                  <section ref={daysRef} tabIndex={-1} className={`${cardClass('days')} outline-none`}>
                    <p className='type-label-lg text-neutral-800'>
                      {t({ ko: '참여 가능한 요일', en: 'Days you can join' }, locale)}
                    </p>
                    <div className='mt-2 flex flex-col gap-2'>
                      {AVAILABLE_DAYS.map((d) => (
                        <Checkbox
                          key={d.key}
                          aria-invalid={invalidKey === 'days' ? 'true' : undefined}
                          label={locale === 'ko' ? d.ko : d.en}
                          checked={days.includes(d.key)}
                          onChange={() => toggleDay(d.key)}
                        />
                      ))}
                    </div>
                    <FieldHint field='days' />
                  </section>
                )}

                {fixedSchedule && (
                  <section ref={scheduleRef} tabIndex={-1} className={`${cardClass('schedule')} outline-none`}>
                    <Checkbox
                      aria-invalid={invalidKey === 'schedule' ? 'true' : undefined}
                      label={t(
                        { ko: `${fixedSchedule} 참여 가능합니다`, en: `I can attend: ${fixedSchedule}` },
                        locale,
                      )}
                      checked={agreed}
                      onChange={(e) => {
                        setValue('agreed', e.target.checked, { shouldDirty: true });
                        clearInvalid('schedule');
                      }}
                    />
                    <FieldHint field='schedule' />
                  </section>
                )}

                {extraQuestions.map((q) => (
                  <section
                    key={q.id}
                    tabIndex={-1}
                    ref={(el) => {
                      questionRefs.current[q.id] = el;
                    }}
                    className={`${cardClass(q.id)} outline-none`}
                  >
                    <QuestionFillView
                      q={q}
                      invalid={invalidKey === q.id}
                      locale={locale}
                      value={typeof answers[q.id] === 'string' ? (answers[q.id] as string) : ''}
                      values={Array.isArray(answers[q.id]) ? (answers[q.id] as string[]) : []}
                      otherChecked={Boolean(otherSelected[q.id])}
                      otherValue={otherTexts[q.id] ?? ''}
                      onChange={(value) => {
                        clearInvalid(q.id);
                        setValue('otherSelected', { ...otherSelected, [q.id]: false }, { shouldDirty: true });
                        setValue('answers', { ...answers, [q.id]: value }, { shouldDirty: true });
                      }}
                      onToggle={(option) => {
                        clearInvalid(q.id);
                        const cur = Array.isArray(answers[q.id]) ? (answers[q.id] as string[]) : [];
                        setValue(
                          'answers',
                          {
                            ...answers,
                            [q.id]: cur.includes(option) ? cur.filter((x) => x !== option) : [...cur, option],
                          },
                          { shouldDirty: true },
                        );
                      }}
                      onOtherToggle={(checked) => {
                        clearInvalid(q.id);
                        setValue('otherSelected', { ...otherSelected, [q.id]: checked }, { shouldDirty: true });
                        if (q.type === 'radio' && checked) {
                          setValue('answers', { ...answers, [q.id]: otherTexts[q.id] ?? '' }, { shouldDirty: true });
                        }
                      }}
                      onOtherChange={(text) => {
                        clearInvalid(q.id);
                        setValue('otherTexts', { ...otherTexts, [q.id]: text }, { shouldDirty: true });
                        if (q.type === 'radio') {
                          setValue('answers', { ...answers, [q.id]: text }, { shouldDirty: true });
                        }
                      }}
                    />
                    {q.showInRoster && (
                      <p className='mt-2 type-label-sm text-fg-muted'>
                        {t(
                          {
                            ko: '이 답변은 모든 참여 크루가 출석부에서 볼 수 있어요.',
                            en: 'Every crew member in this cohort can see this answer on the attendance board.',
                          },
                          locale,
                        )}
                      </p>
                    )}
                    <FieldHint field={q.id} />
                  </section>
                ))}

                {sessionExpired && (
                  <div
                    ref={sessionNotice}
                    role='alert'
                    className='flex items-center gap-3 rounded-xl bg-error-50 px-4 py-3'
                  >
                    <p className='flex flex-1 items-center gap-1 type-body-sm text-error-700'>
                      {t({ ko: '다시 로그인해 주세요.', en: 'Please sign in again.' }, locale)}
                      <HelpPopover label={t({ ko: '로그인 안내', en: 'About signing in' }, locale)}>
                        {t(
                          {
                            ko: '로그인하면 신청 창이 다시 열리고 쓰던 답이 남아 있어요.',
                            en: 'After you sign in, the application reopens with your answers.',
                          },
                          locale,
                        )}
                      </HelpPopover>
                    </p>
                    <Button variant='secondary' onClick={login}>
                      {t({ ko: '로그인', en: 'Sign in' }, locale)}
                    </Button>
                  </div>
                )}

                {submitError && (
                  <div role='alert' className='flex items-center gap-3 rounded-xl bg-error-50 px-4 py-3'>
                    <p className='flex-1 type-body-sm text-error-700'>{submitError}</p>
                    <Button variant='secondary' onClick={submit} disabled={saving}>
                      {t({ ko: '다시 시도', en: 'Retry' }, locale)}
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
