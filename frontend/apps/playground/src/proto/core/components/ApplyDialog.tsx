'use client';



import { useEffect, useRef, useState } from 'react';

import { clubOfStudy } from '@console/lib/clubs';
import { formCardClass, FormHeaderCard, QuestionFillView } from '@core/components/ApplicationFormUi';
import { DiscordNicknameField } from '@core/components/DiscordNicknameField';
import {
  AVAILABLE_DAYS,
  daysIssue,
  extraAnswerIssue,
  nicknameIssue,
} from '@core/lib/apply-validation';
import type { Locale, Study } from '@core/lib/content';
import { m, t } from '@core/lib/i18n';
import { addApplication, getApplication, getDiscordNickname, getRegion, setDiscordNickname } from '@core/lib/me';
import { recruitmentZoneLabel } from '@core/lib/recruitment-timezones';
import { useDisplayTimeZone } from '@core/lib/use-display-timezone';
import { type MemberRegion } from '@studyclub/types';
import { Button, Checkbox, cx, Modal } from '@studyclub/ui';
import { categoriesOf } from '@studyclub/utils';
import { CalendarClock } from 'lucide-react';

import { recruitmentDeadlineLabel, recruitState } from '@/proto/lib/recruitment-deadline';
import { kindRules } from '@/proto/lib/study-kind';

/**
 * 스터디 신청 폼 — 프로토타입.
 *
 * 이름·이메일은 폼에 두지 않는다 — 계정에서 읽기만 한다.
 * 디스코드 **계정 연동**은 이 화면 앞에서 확인한다. 서버 별명이 있으면 기본값으로 채우고
 * 지원자가 고칠 수 있다. 고친 값은 계정에 다시 저장한다.
 *
 * 참여 가능한 요일은 스터디 신청 폼에서 받는다. 확정된 진행 일정이 있으면 그 시간에
 * 참여 가능한지 확인도 받는다. 클럽은 모임 시각이 없어 둘 다 묻지 않는다 (POL-0012).
 *
 * 이미 제출한 신청서는 고치지 않는다. 같은 스터디에 다시 저장하지 않는다.
 *
 * TODO(api): 신청자 지역·디스코드 별명은 로그인 회원 정보에서 읽는다.
 */

/**
 * 백오피스 신청 폼 헤더(제목·설명) + 등록 폼에 있는 스터디 항목.
 * 이름·이메일은 지원자 화면에 두지 않는다.
 */
function StudyFormHeader({ study, locale }: { study: Study; locale: Locale }) {
  const zone = useDisplayTimeZone();
  // 설명은 목록·상세에서 이미 읽고 들어온 내용이다. 접었을 때는 **첫 문단**만 둔다 —
  // 빈 줄에서 끊으면 문장이 끝난 자리에서 멈춰, 「모두 보기」가 그 줄 오른쪽에 앉는다.
  // 첫 문단이 길면 세 줄에서 자른다. 문구는 공지 이력(NoticeHistory)과 같게 맞춘다.
  const [openDescription, setOpenDescription] = useState(false);
  const description = study.description ? t(study.description, locale) : '';
  const firstBlock = description.split(/\n\s*\n/)[0]?.trimEnd() ?? '';
  const long = firstBlock !== description.trimEnd() || firstBlock.length > 120;
  const shownDescription = openDescription || !long ? description : firstBlock;
  const cats = categoriesOf(study);
  const deadline = recruitmentDeadlineLabel(study, zone);
  const schedule = study.schedule ? t(study.schedule, locale) : t({ ko: '일정 미정', en: 'Schedule TBD' }, locale);
  const deadlineLabel = deadline
    ? t({ ko: `${deadline}까지 모집`, en: `Apply by ${deadline}` }, locale)
    : '';

  return (
    <div data-anno='apply:1'>
      <FormHeaderCard
        title={study.applicationFormTitle ?? t(study.title, locale)}
        summary={study.applicationFormDescription ?? t(study.summary, locale)}
      />
      <section className={`${formCardClass()} mt-3`}>
        {cats.length > 0 && (
          <p className='type-label-sm uppercase text-fg-muted'>{cats.join(' · ')}</p>
        )}
        <dl className={`${cats.length > 0 ? 'mt-3' : ''} flex flex-col gap-2 type-body-sm`}>
          <div className='flex items-start gap-2'>
            <dt className='shrink-0 font-semibold text-fg'>{locale === 'ko' ? '모집 시간대' : 'Recruitment time zones'}</dt>
            <dd className='text-fg-secondary'>{recruitmentZoneLabel(study, locale)}</dd>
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
        {description && (
          <div className='mt-4 border-t border-border pt-4'>
            <p className='type-label-lg text-fg'>{m('common.about_study', locale)}</p>
            {/* 접었을 때 「모두 보기」가 잘린 줄의 오른쪽 끝에 앉는다 — 줄을 따로 차지하지 않는다.
                clamp 안에 넣으면 글과 함께 잘려서, 겹쳐 두고 왼쪽은 배경색으로 가린다 */}
            <div className='relative mt-2'>
              <p
                className={cx(
                  'whitespace-pre-line type-body-sm text-fg-secondary',
                  long && !openDescription && 'line-clamp-3',
                )}
              >
                {shownDescription}
              </p>
              {long && (
                <button
                  type='button' // ui-native: 글 흐름에 앉는 말. 버튼 상자가 생기면 문장이 끊긴다
                  aria-expanded={openDescription}
                  onClick={() => setOpenDescription((o) => !o)}
                  className={cx(
                    'type-label-sm text-brand-600 underline-offset-2 hover:underline',
                    openDescription
                      ? 'mt-1'
                      : 'absolute bottom-0 right-0 bg-surface pl-6 [box-shadow:-1.5rem_0_0_0_var(--color-surface)]',
                  )}
                >
                  {openDescription
                    ? t({ ko: '접기', en: 'Show less' }, locale)
                    : t({ ko: '모두 보기', en: 'Show all' }, locale)}
                </button>
              )}
            </div>
          </div>
        )}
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
}: {
  study: Study;
  locale: Locale;
  open: boolean;
  onClose: () => void;
  onSubmitted: () => void;
  onDeadline?: (label: string) => void;
}) {
  // 클럽은 요일 · 일정 확인을 묻지 않는다 — 진행 방식 글(「매일 아침 인증」)은 모임 시각이 아니다
  const asksDays = kindRules(study).asksDays;
  const fixedSchedule = asksDays && study.schedule ? t(study.schedule, locale) : null;
  // 클럽 기수 — 「출석부 표시」를 고른 질문. 프로토 mock 폼에는 그 값이 없어 클럽 설정의 명단 질문 제목으로 찾는다
  const rosterLabel = clubOfStudy(study)?.rosterQuestion?.label;
  const [myRegion, setMyRegion] = useState<MemberRegion>('KR');
  // 지역은 브라우저에 저장돼 있어 서버 렌더 시점에는 알 수 없다. 마운트 후 읽는다.
  useEffect(() => setMyRegion(getRegion()), [open]);

  const [agreed, setAgreed] = useState(false);
  const [days, setDays] = useState<string[]>([]);
  const [draftNick, setDraftNick] = useState('');
  // 오류는 한꺼번에 보인다 — 하나 고치고 신청을 다시 눌러야 다음 오류가 보이면 몇 번이고 되돌아간다
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [answers, setAnswers] = useState<Record<string, string | string[]>>({});
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const extraQuestions = (study.applicationForm ?? []).filter((q) => q.id !== 'discord');
  // 화면을 옮길 첫 오류 칸
  const [invalidKey, setInvalidKey] = useState<string | null>(null);
  const [attention, setAttention] = useState(0);
  const draftKey = `sc_apply_draft:${study.id}`;

  // 미입력 항목이 있으면 신청을 누른 자리에서 그 항목으로 화면을 옮긴다.
  const discordRef = useRef<HTMLElement>(null);
  const scheduleRef = useRef<HTMLElement>(null);
  const daysRef = useRef<HTMLElement>(null);
  const questionRefs = useRef<Record<string, HTMLElement | null>>({});

  function cardClass(key: string) {
    return errors[key]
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
    setErrors((cur) => {
      if (!(key in cur)) return cur;
      const next = { ...cur };
      delete next[key];
      return next;
    });
  }

  function FieldHint({ field }: { field: string }) {
    if (!errors[field]) return null;
    return (
      <p data-anno='apply:7' role='alert' className='mt-2 type-label-sm text-error-700'>
        {errors[field]}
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
    // 같은 탭에서 다시 열면 쓰던 내용을 되살린다 (POL-0008 예외 — 신청 폼 임시 저장)
    const saved = readDraft(draftKey);
    setAgreed(saved?.agreed ?? false);
    setDays(saved?.days ?? []);
    setDraftNick(saved?.nick ?? getDiscordNickname() ?? '');
    setAnswers(saved?.answers ?? {});
    setErrors({});
    setInvalidKey(null);
    setAttention(0);
    setSaving(false);
    setSubmitError(null);
  }, [open, draftKey]);

  // 쓰는 동안 탭 저장소에 남긴다 — 창을 닫아도 같은 탭에서 다시 열면 이어 쓴다. 제출하면 지운다
  useEffect(() => {
    if (!open) return;
    writeDraft(draftKey, { agreed, days, nick: draftNick, answers });
  }, [open, draftKey, agreed, days, draftNick, answers]);

  function close() {
    setAgreed(false);
    setDays([]);
    setDraftNick('');
    setAnswers({});
    setErrors({});
    setInvalidKey(null);
    setAttention(0);
    setSubmitError(null);
    onClose();
  }

  function toggleDay(key: string) {
    clearInvalid('days');
    setDays((d) => (d.includes(key) ? d.filter((x) => x !== key) : [...d, key]));
  }

  async function submit() {
    if (getApplication(study.id)) {
      onSubmitted();
      return;
    }
    if (recruitState(study) === 'closed') {
      close();
      onDeadline?.(t({ ko: '모집 마감', en: 'Recruiting closed' }, locale));
      return;
    }
    const found: Record<string, string> = {};
    const nick = nicknameIssue(draftNick);
    if (nick === 'empty')
      found.discord = t({ ko: '디스코드 서버 별명을 입력해 주세요.', en: 'Enter your Discord server nickname.' }, locale);
    else if (nick === 'max') found.discord = t({ ko: '100자 이내로 입력해 주세요.', en: 'Enter 100 characters or fewer.' }, locale);
    const dayProblem = asksDays ? daysIssue(days) : undefined;
    if (dayProblem === 'empty' || dayProblem === 'max')
      found.days = t({ ko: '참여 가능한 요일을 하나 이상 선택해 주세요.', en: 'Select at least one day you can join.' }, locale);
    else if (dayProblem === 'enum') found.days = t({ ko: '참여 가능한 요일을 다시 선택해 주세요.', en: 'Select a valid weekday.' }, locale);
    if (fixedSchedule && !agreed)
      found.schedule = t({ ko: '일정 참여 가능 여부를 확인해 주세요.', en: 'Please confirm you can attend.' }, locale);
    for (const q of extraQuestions) {
      const issue = extraAnswerIssue(q, answers[q.id]);
      if (!issue) continue;
      const cap = q.type === 'textarea' ? '2,000' : '200';
      found[q.id] =
        issue === 'empty'
          ? t({ ko: '필수 질문에 답해 주세요.', en: 'Please answer required questions.' }, locale)
          : issue === 'max'
            ? t({ ko: `${cap}자 이내로 입력해 주세요.`, en: `Enter ${cap.replace(',', '')} characters or fewer.` }, locale)
            : issue === 'enum'
              ? t({ ko: '선택지를 다시 골라 주세요.', en: 'Choose from the given options.' }, locale)
              : issue === 'other-empty'
                ? t({ ko: '기타 내용을 입력해 주세요.', en: 'Enter the other option.' }, locale)
                : t({ ko: '100자 이내로 입력해 주세요.', en: 'Enter 100 characters or fewer.' }, locale);
    }
    // 화면 순서대로 — 첫 오류 칸으로 옮긴다
    const order = ['discord', 'days', 'schedule', ...extraQuestions.map((q) => q.id)];
    const first = order.find((key) => found[key]);
    setErrors(found);
    if (first) {
      setInvalidKey(first);
      setAttention((n) => n + 1);
      return;
    }
    setInvalidKey(null);
    setSubmitError(null);
    setSaving(true);
    setDiscordNickname(draftNick);
    try {
      const reqBody: Record<string, unknown> = {
        discordNickname: draftNick.trim(),
        ...(asksDays && { availableDays: days }),
        answers,
      };
      if (fixedSchedule) reqBody.scheduleAgreed = agreed;

      const res = await fetch(`/api/studies/${study.study_id}/applications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reqBody),
      });

      if (res.status === 201) {
        addApplication({
          studyId: study.id,
          appliedAt: new Date().toISOString().slice(0, 10),
          status: 'accepted',
          region: myRegion,
          cells: days,
        });
        clearDraft(draftKey);
        setSaving(false);
        onSubmitted();
        return;
      }

      const data = await res.json().catch(() => null) as { errorMessage?: string } | null;

      if (res.status === 409 && data?.errorMessage?.includes('이미 신청')) {
        addApplication({
          studyId: study.id,
          appliedAt: new Date().toISOString().slice(0, 10),
          status: 'accepted',
          region: myRegion,
          cells: days,
        });
        clearDraft(draftKey);
        setSaving(false);
        onSubmitted();
        return;
      }

      if (res.status === 409) {
        const label = data?.errorMessage?.includes('정원')
          ? t({ ko: '정원 마감', en: 'Full' }, locale)
          : t({ ko: '모집 마감', en: 'Recruiting closed' }, locale);
        setSaving(false);
        close();
        onDeadline?.(label);
        return;
      }

      setSaving(false);
      setSubmitError(
        data?.errorMessage ??
          t({ ko: '신청하지 못했습니다. 다시 시도해 주세요.', en: 'Application failed. Please try again.' }, locale),
      );
    } catch {
      setSaving(false);
      setSubmitError(t({ ko: '신청하지 못했습니다. 다시 시도해 주세요.', en: 'Application failed. Please try again.' }, locale));
    }
  }

  return (
    <Modal
      open={open}
      onClose={saving ? () => {} : close}
      size='lg'
      title={t({ ko: '스터디 신청', en: 'Apply to study' }, locale)}
      footer={
        <>
          <Button data-anno='apply:8' variant='secondary' onClick={close} disabled={saving}>
            {t({ ko: '취소', en: 'Cancel' }, locale)}
          </Button>
          {Object.keys(errors).length > 0 && (
            <p data-anno='apply:7-1' role='status' className='mr-auto type-label-sm text-error-700'>
              {t({ ko: `${Object.keys(errors).length}개 항목을 확인해 주세요`, en: `Check ${Object.keys(errors).length} field(s)` }, locale)}
            </p>
          )}
          <Button data-anno='apply:9' onClick={submit} loading={saving}>
            {t({ ko: '신청', en: 'Apply' }, locale)}
          </Button>
        </>
      }
    >
      <div className='-mx-6 -my-4 h-full bg-surface-1 px-6 py-4'>
        <div className='flex flex-col gap-3'>
          <StudyFormHeader study={study} locale={locale} />

          <section data-anno='apply:2' ref={discordRef} tabIndex={-1} className={`${cardClass('discord')} outline-none`}>
            <DiscordNicknameField
              value={draftNick}
              onChange={(v) => {
                clearInvalid('discord');
                setDraftNick(v);
              }}
            />
            <FieldHint field='discord' />
          </section>

          {asksDays && (
          <section data-anno='apply:4' ref={daysRef} tabIndex={-1} className={`${cardClass('days')} outline-none`}>
            <p className='type-label-lg text-neutral-800'>
              {t({ ko: '참여 가능한 요일', en: 'Days you can join' }, locale)}
              <span className='ml-0.5 text-error-600'>*</span>
            </p>
            <div className='mt-2 flex flex-col gap-2'>
              {AVAILABLE_DAYS.map((d) => (
                <Checkbox
                  key={d.key}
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
            <section data-anno='apply:3' ref={scheduleRef} tabIndex={-1} className={`${cardClass('schedule')} outline-none`}>
              <Checkbox
                label={t({ ko: `${fixedSchedule} 참여 가능합니다`, en: `I can attend: ${fixedSchedule}` }, locale)}
                checked={agreed}
                onChange={(e) => {
                  setAgreed(e.target.checked);
                  clearInvalid('schedule');
                }}
              />
              <FieldHint field='schedule' />
            </section>
          )}

          {extraQuestions.map((q) => (
            <section
              key={q.id}
              data-anno='apply:5'
              tabIndex={-1}
              ref={(el) => {
                questionRefs.current[q.id] = el;
              }}
              className={`${cardClass(q.id)} outline-none`}
            >
              <QuestionFillView
                q={q}
                value={typeof answers[q.id] === 'string' ? (answers[q.id] as string) : ''}
                values={Array.isArray(answers[q.id]) ? (answers[q.id] as string[]) : []}
                onChange={(value) => {
                  clearInvalid(q.id);
                  setAnswers((prev) => ({ ...prev, [q.id]: value }));
                }}
                onToggle={(option) => {
                  clearInvalid(q.id);
                  setAnswers((prev) => {
                    const cur = Array.isArray(prev[q.id]) ? (prev[q.id] as string[]) : [];
                    return {
                      ...prev,
                      [q.id]: cur.includes(option) ? cur.filter((x) => x !== option) : [...cur, option],
                    };
                  });
                }}
              />
              {(q.showInRoster ?? (!!rosterLabel && q.label.startsWith(rosterLabel))) && (
                <p data-anno='apply:5-1' className='mt-2 type-label-sm text-fg-muted'>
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
        </div>
      </div>
    </Modal>
  );
}

/** 신청 폼 임시 저장 — 스터디마다 · 이 탭에서만(sessionStorage). 탭을 닫거나 제출하면 사라진다. */
type ApplyDraft = { agreed: boolean; days: string[]; nick: string; answers: Record<string, string | string[]> };

function readDraft(key: string): ApplyDraft | null {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as ApplyDraft) : null;
  } catch {
    return null;
  }
}

function writeDraft(key: string, draft: ApplyDraft) {
  try {
    sessionStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // 저장 실패(프라이빗 모드 등)는 신청을 막지 않는다
  }
}

function clearDraft(key: string) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // 무시
  }
}
