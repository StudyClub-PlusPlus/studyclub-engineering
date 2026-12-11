'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import { zodResolver } from '@hookform/resolvers/zod';
import type { ApiStudyApplicationForm } from '@studyclub/mock/msw';
import { type ApplicationQuestionType, type MemberRegion } from '@studyclub/types';
import type { Locale, Study } from '@studyclub/types';
import { Button, ButtonLink, Checkbox, Modal } from '@studyclub/ui';
import { categoriesOf } from '@studyclub/utils';
import { CalendarClock, ChevronDown } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import type { z } from 'zod';

import { FormHeaderCard, QuestionFillView, formCardClass } from '@/features/applications/ApplicationFormUi';
import { DiscordNicknameField } from '@/features/applications/DiscordNicknameField';
import { keepUnchangedQuestions, sameQuestions } from '@/features/applications/form-changes';
import { useStudyApplicationForm, useSubmitApplication } from '@/features/applications/queries';
import { AVAILABLE_DAYS, makeApplySchema, normalizeSingleLine } from '@/features/applications/schema';
import { addApplication, getApplication } from '@/features/applications/storage';
import { getUser, setUser } from '@/features/auth/auth';
import { formatEventInstant } from '@/features/events/format';
import { DiscordPopupError, linkDiscord, requestDiscordCode, syncDiscordNickname } from '@/features/profile/discord';
import { getDiscordNickname, getRegion } from '@/features/profile/local-state';
import { profileKeys } from '@/features/profile/queries';
import { fetchAccount } from '@/features/profile/repository';
import { useDisplayTimeZone } from '@/features/profile/use-display-timezone';
import { track } from '@/lib/analytics';
import { ApiError } from '@/lib/http';
import { m, t } from '@/lib/i18n';
import { getQueryClient } from '@/lib/query-client';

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
      />
      <section className={`${formCardClass()} mt-3`}>
        {cats.length > 0 && <p className='type-label-sm uppercase text-fg-muted'>{cats.join(' · ')}</p>}
        <dl className={`${cats.length > 0 ? 'mt-3' : ''} flex flex-col gap-2 type-body-sm`}>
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
        {/* 소개는 상세에서 이미 읽고 왔다 — 접어 두고 필요할 때만 편다 (ST-008) */}
        {form?.detail && (
          <details className='group mt-4 border-t border-border pt-4'>
            <summary className='flex cursor-pointer list-none items-center justify-between type-label-lg text-fg'>
              {m('common.about_study', locale)}
              <ChevronDown size={16} aria-hidden className='text-fg-muted transition-transform group-open:rotate-180' />
            </summary>
            <p className='mt-2 whitespace-pre-line type-body-sm text-fg-secondary'>{form.detail}</p>
          </details>
        )}
      </section>
    </div>
  );
}

/**
 * 새로고침 실패 문구. 새로고침은 디스코드 연동을 다시 하므로, 브라우저 디스코드에 다른 계정으로 로그인돼 있으면 서버가 409 로 막는다
 * (참여 중 계정 바꾸기 금지 POL-0007 · 다른 회원에 연동된 계정). 그때는 어느 계정으로 로그인해야 하는지 알려 준다.
 */
async function nicknameRefreshError(e: unknown, accountId: number): Promise<{ ko: string; en: string }> {
  if (e instanceof DiscordPopupError) {
    return {
      ko: '디스코드 창이 차단되었습니다. 브라우저에서 팝업을 허용한 뒤 다시 시도해 주세요.',
      en: 'The Discord window was blocked. Allow pop-ups in your browser and try again.',
    };
  }
  if (e instanceof ApiError && e.status === 409) {
    let handle: string | null = null;
    try {
      handle = (await getQueryClient().fetchQuery({ queryKey: profileKeys.account(accountId), queryFn: fetchAccount }))
        .discordHandle ?? null;
    } catch {
      // 이름을 못 읽어도 안내는 한다
    }
    const who = handle ? `@${handle}` : '연동한 계정';
    return {
      ko: `디스코드 창에 로그인된 계정이 연동한 계정(${who})과 다릅니다. 디스코드에서 ${who} 으로 로그인한 뒤 다시 눌러 주세요. 지금 값으로도 신청할 수 있습니다.`,
      en: `The Discord account you are signed in with is not the one you connected (${who}). Sign in to Discord as ${who} and try again. You can still apply with the current value.`,
    };
  }
  return {
    ko: '별명을 불러오지 못했습니다. 다시 시도해 주세요. 지금 값으로도 신청할 수 있습니다.',
    en: 'Could not load your nickname. Please try again. You can still apply with the current value.',
  };
}

export function ApplyDialog({
  study,
  locale,
  open,
  onClose,
  onSubmitted,
  onDeadline,
  onRequireDiscord,
  onWithdrawn,
}: {
  study: Study;
  locale: Locale;
  open: boolean;
  onClose: () => void;
  onSubmitted: () => void;
  onDeadline?: (label: string) => void;
  onRequireDiscord?: () => void;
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

  const fixedSchedule = form?.schedule ?? null;
  const extraQuestions = useMemo(
    () =>
      (form?.questions ?? []).map((q) => ({
        ...q,
        type: q.type.toLowerCase() as ApplicationQuestionType,
      })),
    [form?.questions],
  );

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
  // 오류는 한꺼번에 보인다 — 하나 고치고 다시 눌러야 다음 오류가 보이면 몇 번이고 되돌아간다 (ST-008)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  // 화면을 옮길 첫 오류 칸
  const [invalidKey, setInvalidKey] = useState<string | null>(null);
  const draftKey = `sc_apply_draft:${study.id}`;
  // 닫는 중에 비운 값이 임시 저장을 덮지 않게 한다
  const closing = useRef(false);
  const [attention, setAttention] = useState(0);
  const [refreshingNick, setRefreshingNick] = useState(false);
  const [nickError, setNickError] = useState<string | null>(null);
  const shownQuestions = useRef<ApiStudyApplicationForm['questions'] | null>(null);

  const dialogOpenTracked = useRef(false);

  useEffect(() => {
    if (open && form && !dialogOpenTracked.current) {
      dialogOpenTracked.current = true;
      track({
        name: 'Study Apply Dialog Opened',
        props: { study_id: String(study.study_id), has_fixed_schedule: !!form.schedule, my_region: myRegion },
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
    return fieldErrors[key]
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

  function clearInvalid(key: string) {
    setFieldErrors((cur) => {
      if (!(key in cur)) return cur;
      const next = { ...cur };
      delete next[key];
      return next;
    });
  }

  function FieldHint({ field }: { field: string }) {
    if (!fieldErrors[field]) return null;
    return (
      <p role='alert' className='mt-2 type-label-sm text-error-700'>
        {fieldErrors[field]}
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
      const control = el.querySelector<HTMLElement>(
        'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled])',
      );
      (control ?? el).focus({ preventScroll: true });
    }, 280);
    return () => window.clearTimeout(id);
  }, [invalidKey, attention, open]);

  useEffect(() => {
    if (!open) return;
    // 같은 탭에서 다시 열면 쓰던 답을 되살린다 — 스터디마다 · 이 탭에서만. 제출하면 지운다 (POL-0008 예외)
    closing.current = false;
    const saved = readApplyDraft<FormValues>(draftKey);
    reset(
      saved ?? {
        agreed: false,
        days: [],
        discordNickname: getDiscordNickname() ?? '',
        answers: {},
        otherSelected: {},
        otherTexts: {},
      },
    );
    setNickError(null);
    // 세션의 별명은 로그인 때 값이다 — 서버에 저장된 최신 별명으로 바꿔 둔다 (임시 저장한 별명이 있으면 그 값을 둔다)
    const user = getUser();
    if (user && !saved?.discordNickname) {
      void syncDiscordNickname(user.id).then((nick) => {
        if (nick) setValue('discordNickname', nick);
      });
    }
    setFieldErrors({});
    setInvalidKey(null);
    setAttention(0);
    setSubmitError(null);
    setDone(false);
    shownQuestions.current = null;
  }, [open, reset, setValue, draftKey]);

  // 쓰는 동안 탭 저장소에 남긴다 — 닫아도 같은 탭에서 다시 열면 이어 쓴다
  useEffect(() => {
    if (!open || done || closing.current) return;
    writeApplyDraft(draftKey, values);
  }, [open, done, draftKey, values]);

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
    closing.current = true;
    reset({ agreed: false, days: [], discordNickname: '', answers: {}, otherSelected: {}, otherTexts: {} });
    setFieldErrors({});
    setInvalidKey(null);
    setAttention(0);
    setSubmitError(null);
    if (done) onSubmitted();
    setDone(false);
    onClose();
  }

  /** 새로고침 — 디스코드 연동을 한 번 더 해서 서버가 별명을 다시 받게 한다. 팝업은 클릭과 같은 틱에 연다 */
  async function refreshNickname() {
    const user = getUser();
    if (!user || refreshingNick) return;
    const code = requestDiscordCode();
    setRefreshingNick(true);
    setNickError(null);
    try {
      await linkDiscord(user.id, code, 'apply_nickname_refresh');
      const nick = await syncDiscordNickname(user.id);
      if (nick) {
        clearInvalid('discord');
        setValue('discordNickname', nick, { shouldDirty: true });
      }
    } catch (e) {
      if (e instanceof DiscordPopupError && e.reason === 'cancelled') return;
      setNickError(t(await nicknameRefreshError(e, user.id), locale));
    } finally {
      setRefreshingNick(false);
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
    setFieldErrors({});
    setInvalidKey(null);
    setSubmitError(null);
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
        availableDays: days,
        answers: finalAnswers,
      };
      if (fixedSchedule) reqBody.scheduleAgreed = agreed;
      if (form?.questionVersion) reqBody.questionVersion = form.questionVersion;

      await submitMutation.mutateAsync(reqBody);

      const user = getUser();
      if (user) setUser({ ...user, discordNickname: normalizedNick });

      addApplication({
        studyId: study.id,
        appliedAt: new Date().toISOString().slice(0, 10),
        status: 'pending',
        region: myRegion,
        cells: days,
      });
      clearApplyDraft(draftKey);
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
          close(true);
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
            clearApplyDraft(draftKey);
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
    // 스키마 오류는 화면 카드 순서를 따른다(추가 질문 포함). 모두 보이고 첫 칸으로 옮긴다
    const found: Record<string, string> = {};
    for (const [key, issue] of Object.entries(errors)) {
      if (issue && 'message' in issue && typeof issue.message === 'string') found[key] = issue.message;
    }
    const first = Object.keys(found)[0];
    setFieldErrors(found);
    if (!first) return;
    setInvalidKey(first);
    setAttention((n) => n + 1);
  });

  return (
    <Modal
      open={open}
      onClose={saving ? () => {} : () => close()}
      size='lg'
      title={t({ ko: '스터디 신청', en: 'Apply to study' }, locale)}
      footer={
        done ? (
          <>
            <Button variant='secondary' onClick={() => close()}>
              {t({ ko: '닫기', en: 'Close' }, locale)}
            </Button>
            {/* 새 창으로 연다 — 보던 스터디 상세를 잃지 않게. 기본 탭(참여중)에는 시작 전 새 스터디가 없어 「전체」로 */}
            <ButtonLink href={`/${locale}/my/joined?status=all`} external onClick={() => close()}>
              {t({ ko: '내 스터디룸 보러 가기', en: 'Go to My study room' }, locale)}
            </ButtonLink>
          </>
        ) : (
          <>
            <Button variant='secondary' onClick={() => close()} disabled={saving}>
              {t({ ko: '취소', en: 'Cancel' }, locale)}
            </Button>
            {Object.keys(fieldErrors).length > 0 && (
              <p role='status' className='mr-auto type-label-sm text-error-700'>
                {t(
                  {
                    ko: `${Object.keys(fieldErrors).length}개 항목을 확인해 주세요`,
                    en: `Check ${Object.keys(fieldErrors).length} field(s)`,
                  },
                  locale,
                )}
              </p>
            )}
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
              ko: '스터디 신청이 완료되었습니다. 내 스터디룸으로 이동할까요?',
              en: 'Your application is in. Go to My study room?',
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
                    invalid={Boolean(fieldErrors.discord)}
                    refreshing={refreshingNick}
                    error={nickError}
                    onRefresh={() => void refreshNickname()}
                  />
                  <FieldHint field='discord' />
                </section>

                <section ref={daysRef} tabIndex={-1} className={`${cardClass('days')} outline-none`}>
                  <p className='type-label-lg text-neutral-800'>
                    {t({ ko: '참여 가능한 요일', en: 'Days you can join' }, locale)}
                    <span className='ml-0.5 text-error-600'>*</span>
                  </p>
                  <div className='mt-2 flex flex-col gap-2'>
                    {AVAILABLE_DAYS.map((d) => (
                      <Checkbox
                        key={d.key}
                        aria-invalid={fieldErrors.days ? 'true' : undefined}
                        label={locale === 'ko' ? d.ko : d.en}
                        checked={days.includes(d.key)}
                        onChange={() => toggleDay(d.key)}
                      />
                    ))}
                  </div>
                  <FieldHint field='days' />
                </section>

                {fixedSchedule && (
                  <section ref={scheduleRef} tabIndex={-1} className={`${cardClass('schedule')} outline-none`}>
                    <Checkbox
                      aria-invalid={fieldErrors.schedule ? 'true' : undefined}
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
                      invalid={Boolean(fieldErrors[q.id])}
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

/** 신청 폼 임시 저장 — 스터디마다 · 이 탭에서만(sessionStorage). 탭을 닫거나 제출하면 사라진다 (POL-0008 예외). */
function readApplyDraft<T>(key: string): T | null {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeApplyDraft(key: string, draft: unknown) {
  try {
    sessionStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // 저장 실패(프라이빗 모드 등)는 신청을 막지 않는다
  }
}

function clearApplyDraft(key: string) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // 무시
  }
}
