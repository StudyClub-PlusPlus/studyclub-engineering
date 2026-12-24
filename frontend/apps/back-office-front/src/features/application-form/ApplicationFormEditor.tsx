'use client';

import { useEffect, useRef, useState } from 'react';

import { zodResolver } from '@hookform/resolvers/zod';
import type { ApplicationQuestion, ApplicationQuestionType } from '@studyclub/types';
import { Button, Checkbox, Input, Select, Switch, Textarea, IconButton } from '@studyclub/ui';
import { ArrowDown, ArrowUp, GripVertical, Pencil, Plus, Trash2 } from 'lucide-react';
import { useFieldArray, useForm } from 'react-hook-form';

import {
  formCardClass,
  FormHeaderCard,
  MARKDOWN_PLACEHOLDER,
  OptionEditor,
  QuestionFillView,
} from '@/features/application-form/ApplicationFormUi';
import {
  allowsOther,
  needsOptions,
  QUESTION_TYPES,
  reassignIdsOnAnswerShapeChange,
  TYPE_LABEL,
} from '@/features/application-form/question';
import {
  applicationFormSchema,
  dropDefaultTexts,
  MAX_ROSTER_QUESTIONS,
  type ApplicationFormValues,
} from '@/features/application-form/schema';

const HEADER_ID = '__form-header__';
const DISCORD_QUESTION: ApplicationQuestion = {
  id: 'discord',
  label: '[스터디클럽] 디스코드 서버 별명',
  type: 'text',
  required: true,
  description: '예) 홍길동/SWE/산호세/시스템디자인',
};
const AVAILABLE_DAYS_QUESTION: ApplicationQuestion = {
  id: 'availableDays',
  label: '참여 가능한 요일',
  type: 'checkbox',
  required: false,
  options: ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일'],
};

export function ApplicationFormEditor({
  initialValues,
  title,
  summary,
  readOnly,
  saving,
  saved,
  message,
  club = false,
  schedule,
  onSave,
  onDirtyChange,
}: {
  initialValues: ApplicationFormValues;
  title: string;
  summary: string;
  readOnly: boolean;
  saving: boolean;
  saved: boolean;
  message?: string;
  onDirtyChange?: (dirty: boolean) => void;
  /** 클럽 기수면 질문마다 「출석부 표시」 체크박스를 둔다 — 서버가 클럽 기수 출석부에만 답을 붙인다 (specs/club-cohort) */
  club?: boolean;
  /** 진행 일정 글. 클럽이 아닌 기수에 있으면 지원자 폼에 참여 확인 문항이 저절로 붙는다 (POL-0012) */
  schedule?: string | null;
  onSave: (values: ApplicationFormValues) => Promise<void>;
}) {
  const {
    control,
    watch,
    setValue,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<ApplicationFormValues>({
    defaultValues: initialValues,
    resolver: zodResolver(applicationFormSchema),
  });
  const { fields, append, remove, move } = useFieldArray({ control, name: 'questions', keyName: 'fieldKey' });
  const values = watch();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [focusOption, setFocusOption] = useState<{ id: string; index: number } | null>(null);
  const cards = useRef<Record<string, HTMLElement | null>>({});
  const savedQuestions = useRef(initialValues.questions);
  const actionsRef = useRef<HTMLDivElement>(null);
  const [addedCount, setAddedCount] = useState(0);
  const disabled = readOnly || saving;

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!selectedId || saving) return;
    const close = (event: MouseEvent) => {
      // 누르는 순간 카드가 접히면 아래 단추가 올라가 클릭이 빗나간다
      if (event.target instanceof Element && event.target.closest('button[type="submit"], [data-keep-selection]')) return;
      if (!cards.current[selectedId]?.contains(event.target as Node)) setSelectedId(null);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [selectedId, saving]);

  useEffect(() => {
    if (addedCount) actionsRef.current?.scrollIntoView?.({ block: 'end', behavior: 'smooth' });
  }, [addedCount]);

  function selectHeader() {
    if (!values.title.trim()) setValue('title', title);
    if (!values.description) setValue('description', summary);
    setSelectedId(HEADER_ID);
  }

  function update(index: number, patch: Partial<ApplicationQuestion>) {
    const question = values.questions[index];
    setValue(`questions.${index}`, { ...question, ...patch }, { shouldDirty: true });
  }

  /** 「출석부 표시」는 질문 2개까지 — 다 골랐으면 나머지 질문의 체크박스를 막는다 (서버 규칙과 같다) */
  const rosterFull = values.questions.filter((question) => question.showInRoster).length >= MAX_ROSTER_QUESTIONS;

  function reorder(from: number, to: number) {
    if (disabled || selectedId || to < 0 || to >= fields.length) return;
    move(from, to);
  }

  const submit = handleSubmit(
    async (data) => {
      if (disabled) return;
      const next = { ...data, questions: reassignIdsOnAnswerShapeChange(savedQuestions.current, data.questions) };
      await onSave(dropDefaultTexts(next, { title, description: summary }));
      savedQuestions.current = next.questions;
      reset(next);
    },
    (issues) => {
      const index = values.questions.findIndex((_, i) => issues.questions?.[i]);
      const id = index >= 0 ? values.questions[index].id : HEADER_ID;
      setSelectedId(id);
      requestAnimationFrame(() => {
        cards.current[id]?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
        cards.current[id]?.querySelector<HTMLInputElement>('input')?.focus();
      });
    },
  );

  return (
    <form
      className='flex w-full flex-col gap-3'
      onSubmit={(event) => {
        void submit(event).catch(() => {});
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !saving) setSelectedId(null);
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault();
      }}
      noValidate
      aria-label='신청 폼 설계'
      aria-busy={saving}
    >
      <fieldset disabled={disabled} className='flex min-w-0 flex-col gap-3'>
        <FormHeaderCard
          cardRef={(element) => {
            cards.current[HEADER_ID] = element;
          }}
          editable={!disabled}
          selected={!disabled && selectedId === HEADER_ID}
          onSelect={selectHeader}
          title={selectedId === HEADER_ID ? values.title : values.title.trim() || title}
          summary={selectedId === HEADER_ID ? values.description : values.description || summary}
          onTitleChange={(value) => setValue('title', value, { shouldDirty: true })}
          onSummaryChange={(value) => setValue('description', value, { shouldDirty: true })}
        />
        {(errors.title || errors.description) && (
          <p role='alert' className='type-body-sm text-error-700'>
            {errors.title?.message ?? errors.description?.message}
          </p>
        )}
        <section className={formCardClass()}>
          <QuestionFillView q={DISCORD_QUESTION} disabled />
        </section>
        {!club && (
          <section className={formCardClass()}>
            <QuestionFillView q={AVAILABLE_DAYS_QUESTION} disabled />
            <div className='mt-3 flex justify-end border-t border-border pt-3'>
              <Switch
                label='요일 묻기'
                checked={values.askAvailableDays !== false}
                onCheckedChange={(next) => setValue('askAvailableDays', next, { shouldDirty: true })}
              />
            </div>
          </section>
        )}
        {!club && schedule?.trim() && (
          <section className={formCardClass()} aria-label='진행 일정 참여 확인'>
            <Checkbox label={`${schedule} 참여 가능합니다`} disabled />
            <p className='mt-2 type-label-sm text-fg-muted'>자동 추가</p>
          </section>
        )}
        {!readOnly && <p className='type-body-sm text-fg-muted'>변경한 질문은 이후 신청부터 적용됩니다.</p>}
        {fields.map((field, index) => {
          const question = values.questions[index];
          const selected = !disabled && selectedId === question.id;
          const issue = errors.questions?.[index];
          return (
            <section
              key={field.fieldKey}
              ref={(element) => {
                cards.current[question.id] = element;
              }}
              aria-label={`질문 ${index + 1}`}
              className={`${formCardClass(selected)} ${dragId === question.id ? 'opacity-40' : ''}`}
              onClick={() => {
                if (!disabled) setSelectedId(question.id);
              }}
              draggable={!disabled && !selectedId}
              onDragStart={() => setDragId(question.id)}
              onDragOver={(event) => {
                if (!disabled && !selectedId) event.preventDefault();
              }}
              onDrop={(event) => {
                event.preventDefault();
                const from = values.questions.findIndex((item) => item.id === dragId);
                if (from >= 0) reorder(from, index);
                setDragId(null);
              }}
              onDragEnd={() => setDragId(null)}
            >
              {selected ? (
                <div className='flex flex-col gap-3'>
                  <div className='grid gap-2 sm:grid-cols-[1fr_9rem]'>
                    <Input
                      autoFocus
                      aria-label='질문 제목'
                      placeholder={`질문 ${index + 1}`}
                      maxLength={200}
                      value={question.label}
                      error={issue?.label?.message}
                      onChange={(event) => update(index, { label: event.target.value })}
                    />
                    <Select
                      aria-label='질문 타입'
                      value={question.type}
                      onChange={(event) => {
                        const type = event.target.value as ApplicationQuestionType;
                        update(index, {
                          type,
                          options: needsOptions(type)
                            ? question.options?.length
                              ? question.options
                              : ['옵션 1']
                            : undefined,
                          allowOther: allowsOther(type) ? question.allowOther : undefined,
                          placeholder: needsOptions(type) ? undefined : question.placeholder,
                          showInRoster: type === 'textarea' ? undefined : question.showInRoster,
                        });
                      }}
                    >
                      {QUESTION_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {TYPE_LABEL[type]}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <Textarea
                    aria-label='질문 설명'
                    placeholder={`설명 (선택) · ${MARKDOWN_PLACEHOLDER}`}
                    maxLength={5000}
                    rows={3}
                    value={question.description ?? ''}
                    onChange={(event) => update(index, { description: event.target.value })}
                  />
                  {needsOptions(question.type) ? (
                    <OptionEditor
                      type={question.type}
                      options={question.options ?? []}
                      allowOther={Boolean(question.allowOther)}
                      focusIndex={focusOption?.id === question.id ? focusOption.index : undefined}
                      onChange={(optionIndex, value) =>
                        update(index, {
                          options: question.options?.map((option, i) => (i === optionIndex ? value : option)),
                        })
                      }
                      onAdd={() => {
                        const options = [...(question.options ?? []), `옵션 ${(question.options?.length ?? 0) + 1}`];
                        update(index, { options });
                        setFocusOption({ id: question.id, index: options.length - 1 });
                      }}
                      onAddAfter={(optionIndex) => {
                        const options = [...(question.options ?? [])];
                        options.splice(optionIndex + 1, 0, `옵션 ${options.length + 1}`);
                        update(index, { options });
                        setFocusOption({ id: question.id, index: optionIndex + 1 });
                      }}
                      onRemove={(optionIndex) =>
                        update(index, { options: question.options?.filter((_, i) => i !== optionIndex) })
                      }
                      onMove={(from, to) => {
                        const options = [...(question.options ?? [])];
                        options.splice(to, 0, ...options.splice(from, 1));
                        update(index, { options });
                        setFocusOption(null);
                      }}
                      onToggleOther={(allowOther) => update(index, { allowOther })}
                    />
                  ) : (
                    <QuestionFillView q={question} ghost />
                  )}
                  {issue?.options && (
                    <p role='alert' className='type-body-sm text-error-700'>
                      {issue.options.message ?? issue.options.root?.message ?? '선택지를 하나 이상 넣어 주세요.'}
                    </p>
                  )}
                  <div className='flex items-center justify-between border-t border-border pt-3'>
                    <div className='flex flex-wrap items-center gap-4'>
                      <Checkbox
                        label='필수 응답'
                        checked={question.required}
                        onChange={(event) => update(index, { required: event.target.checked })}
                      />
                      {club && question.type !== 'textarea' && (
                        <Checkbox
                          label='출석부 표시'
                          checked={Boolean(question.showInRoster)}
                          disabled={rosterFull && !question.showInRoster}
                          title={
                            rosterFull && !question.showInRoster
                              ? `출석부에는 질문 ${MAX_ROSTER_QUESTIONS}개까지 표시할 수 있습니다`
                              : undefined
                          }
                          onChange={(event) => update(index, { showInRoster: event.target.checked })}
                        />
                      )}
                    </div>
                    <Button
                      type='button'
                      size='sm'
                      variant='tertiary'
                      leadingIcon={<Trash2 size={13} />}
                      onClick={(event) => {
                        event.stopPropagation();
                        remove(index);
                        setSelectedId(null);
                      }}
                    >
                      삭제
                    </Button>
                  </div>
                </div>
              ) : (
                <div className='flex items-start gap-2'>
                  {!readOnly && <GripVertical size={15} className='mt-1 shrink-0 text-fg-muted' aria-hidden />}
                  <div className='pointer-events-none min-w-0 flex-1'>
                    <QuestionFillView q={question} disabled />
                    {club && question.showInRoster && (
                      <p className='mt-2 type-label-sm text-fg-muted'>출석부에 표시</p>
                    )}
                  </div>
                  {!readOnly && (
                    <div className='flex shrink-0 flex-col gap-1'>
                      <IconButton
                        variant='tertiary'
                        size='xs'
                        aria-label={`질문 ${index + 1} 수정`}
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelectedId(question.id);
                        }}
                        icon={<Pencil />}
                      />
                      <IconButton
                        variant='tertiary'
                        size='xs'
                        aria-label={`질문 ${index + 1} 위로`}
                        disabled={disabled || Boolean(selectedId) || index === 0}
                        onClick={(event) => {
                          event.stopPropagation();
                          reorder(index, index - 1);
                        }}
                        icon={<ArrowUp />}
                      />
                      <IconButton
                        variant='tertiary'
                        size='xs'
                        aria-label={`질문 ${index + 1} 아래로`}
                        disabled={disabled || Boolean(selectedId) || index === fields.length - 1}
                        onClick={(event) => {
                          event.stopPropagation();
                          reorder(index, index + 1);
                        }}
                        icon={<ArrowDown />}
                      />
                    </div>
                  )}
                </div>
              )}
            </section>
          );
        })}
        {!readOnly && (
          <div data-keep-selection>
            <Button
              type='button'
              size='sm'
              variant='secondary'
              leadingIcon={<Plus size={15} />}
              onClick={() => {
                const id = crypto.randomUUID();
                append({ id, label: '', type: 'text', required: true });
                setSelectedId(id);
                setAddedCount((count) => count + 1);
              }}
            >
              질문 추가
            </Button>
          </div>
        )}
      </fieldset>
      <div ref={actionsRef} className='flex items-center gap-3 pt-1'>
        {message && (
          <p role='alert' className='type-body-sm text-error-700'>
            {message}
          </p>
        )}
        {saved && !isDirty && (
          <p role='status' className='type-label-lg text-success-700'>
            저장되었습니다.
          </p>
        )}
        {!readOnly && (
          <Button type='submit' className='ml-auto' loading={saving}>
            {message ? '다시 시도' : '저장'}
          </Button>
        )}
      </div>
    </form>
  );
}
