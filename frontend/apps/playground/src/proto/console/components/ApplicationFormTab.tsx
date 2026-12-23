'use client';

import { useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';

import { tx } from '@console/lib/l10n';
import {
  allowsOther,
  EDITOR_TYPES,
  editorTypeOf,
  type EditorQuestionType,
  formCardClass,
  FormHeaderCard,
  MARKDOWN_HINT,
  needsOptions,
  OptionEditor,
  QuestionFillView,
  seedOptions,
  TYPE_LABEL,
} from '@core/components/ApplicationFormUi';
import { DISCORD_NICKNAME_LABEL } from '@core/components/DiscordNicknameField';
import { DISCORD_NICKNAME_EXAMPLE } from '@core/lib/me';
import type { ApplicationQuestion, ApplicationQuestionType, Study } from '@studyclub/types';
import { Button, Checkbox, HelpPopover, Input, Select, Switch, Textarea, IconButton } from '@studyclub/ui';
import { ArrowDown, ArrowUp, GripVertical, Pencil, Plus, Trash2 } from 'lucide-react';

import { kindRules } from '@/proto/lib/study-kind';

/**
 * 신청 폼 탭 — 캡틴이 이 스터디의 신청서 질문을 직접 설계한다.
 *
 * 구글 폼처럼 **편집 카드가 작성 화면과 같은 모양**이다. 따로 미리보기를 두지 않는다.
 * 카드는 연필 아이콘(또는 카드 클릭)으로 편집 상태에 들어가고, 카드 밖 배경을 누르면 빠져나온다.
 *
 * TODO(api): 저장 대상 컬럼(STUDY_COHORT.APPLICATION_FORM)이 아직 없어 화면 상태로만 처리.
 */

/** 선택 상태를 헤더 카드까지 통합해 다루기 위한 sentinel — 헤더도 카드 하나처럼 취급한다 */
const HEADER_ID = '__form-header__';

const DISCORD_QUESTION: ApplicationQuestion = {
  id: 'discord',
  label: DISCORD_NICKNAME_LABEL,
  type: 'text',
  required: true,
  placeholder: DISCORD_NICKNAME_EXAMPLE,
  description: `예: ${DISCORD_NICKNAME_EXAMPLE}`,
};

/** 내용은 못 고치고 묻기만 끄는 기본 문항 — 스터디만. 클럽 기수는 요일을 받지 않는다 */
const AVAILABLE_DAYS_QUESTION: ApplicationQuestion = {
  id: 'availableDays',
  label: '참여 가능한 요일',
  type: 'checkbox',
  required: false,
  options: ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일'],
};

/** 저장을 막는 질문의 문제 — 실제 콘솔(application-form/schema)과 같은 문구 */
function questionIssue(q: ApplicationQuestion): string | undefined {
  if (!q.label.trim()) return '질문 제목을 입력해 주세요.';
  if (needsOptions(q.type) && !(q.options ?? []).some((option) => option.trim()))
    return '선택지를 하나 이상 넣어 주세요.';
  return undefined;
}

function newQuestion(): ApplicationQuestion {
  return { id: `q${Date.now()}`, label: '', type: 'text', required: true };
}

const CHOICE_TYPES: ApplicationQuestionType[] = ['radio', 'checkbox', 'select'];

const answerShape = (q: ApplicationQuestion) => q.format ?? (CHOICE_TYPES.includes(q.type) ? 'choice' : 'text');

/** 글 · 선택 · 시간 답이 결과 탭의 한 집계에 섞이지 않게, 답 모양이 바뀐 저장된 질문은 새 질문으로 저장한다. */
function reassignIdsOnAnswerShapeChange(saved: ApplicationQuestion[], next: ApplicationQuestion[]) {
  const savedShape = new Map(saved.map((q) => [q.id, answerShape(q)]));
  return next.map((q, i) => {
    const was = savedShape.get(q.id);
    return was === undefined || was === answerShape(q) ? q : { ...q, id: `q${Date.now()}-${i}` };
  });
}

/** 「출석부 표시」를 고를 수 있는 질문 수 — 서버와 같다 (specs/club-cohort) */
const MAX_ROSTER_QUESTIONS = 2;

/** 프로토의 클럽 mock 폼에는 출석부 표시 값이 없다 — 클럽 설정의 「명단 질문」과 제목이 같은 질문을 골라 둔 채로 연다 */
function extrasOf(study: Study, rosterLabel?: string): ApplicationQuestion[] {
  return (study.applicationForm ?? [])
    .filter((q) => q.id !== DISCORD_QUESTION.id)
    .map((q) =>
      rosterLabel && q.showInRoster === undefined ? { ...q, showInRoster: q.label.startsWith(rosterLabel) } : q,
    )
    .map((q) => (q.type === 'textarea' && q.showInRoster ? { ...q, showInRoster: false } : q));
}

export function ApplicationFormTab({
  study,
  club,
  onSave,
  onSaved,
}: {
  study: Study;
  /** 클럽 기수면 질문마다 「출석부 표시」 체크박스. 값은 클럽 설정의 명단 질문 제목 */
  club?: { rosterLabel?: string };
  onSave?: (patch: Partial<Study>) => void;
  /** 질문이 하나 이상인 폼이 저장됐다 — 공개 조건을 채운 상태다. */
  onSaved?: () => void;
}) {
  const [questions, setQuestions] = useState<ApplicationQuestion[]>(() => extrasOf(study, club?.rosterLabel));
  const defaultTitle = tx(study.title);
  const defaultDescription = tx(study.summary) ?? '';
  const [formTitle, setFormTitle] = useState(() => study.applicationFormTitle || defaultTitle);
  const [formDescription, setFormDescription] = useState(() => study.applicationFormDescription || defaultDescription);
  const [askDays, setAskDays] = useState(() => study.applicationFormAskDays !== false);
  const [addedId, setAddedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fixedSchedule = kindRules(study).meetings && study.schedule ? tx(study.schedule) : null;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [focusOption, setFocusOption] = useState<{ id: string; index: number } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});
  const savedQuestions = useRef(extrasOf(study, club?.rosterLabel));

  // 비운 채 편집을 끝낸 제목·설명은 기본값으로 되돌린다 — 다시 열었을 때 빈 칸이 아니게
  useEffect(() => {
    if (selectedId === HEADER_ID) return;
    if (!formTitle.trim()) setFormTitle(defaultTitle);
    if (!formDescription.trim()) setFormDescription(defaultDescription);
  }, [selectedId, formTitle, formDescription, defaultTitle, defaultDescription]);

  // 새 문항은 목록 끝에 붙는다 — 문항 전체와 저장 버튼까지 보이게 내리고 제목 칸에 포커스를 둔다
  useEffect(() => {
    if (!addedId) return;
    bottomRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
    cardRefs.current[addedId]?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
    setAddedId(null);
  }, [addedId]);

  // 편집 중인 카드 밖 배경을 누르면 편집 상태를 빠져나온다.
  useEffect(() => {
    if (!selectedId) return;
    function onPointerDown(ev: MouseEvent) {
      // 누르는 순간 카드를 접으면 아래 버튼이 위로 밀려 클릭이 사라진다
      if (ev.target instanceof Element && ev.target.closest('[data-keep-editing]')) return;
      const el = selectedId ? cardRefs.current[selectedId] : null;
      if (el && !el.contains(ev.target as Node)) setSelectedId(null);
    }
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [selectedId]);

  function update(id: string, patch: Partial<ApplicationQuestion>) {
    setQuestions((qs) => qs.map((q) => (q.id === id ? { ...q, ...patch } : q)));
    setIssues((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setSaved(false);
  }

  function move(index: number, to: number) {
    if (selectedId || to < 0 || to >= questions.length) return;
    setQuestions((qs) => {
      const next = [...qs];
      const [moved] = next.splice(index, 1);
      next.splice(to, 0, moved);
      return next;
    });
    setSaved(false);
  }

  /** 「출석부 표시」는 질문 2개까지 — 다 골랐으면 나머지 질문의 체크박스를 막는다 (서버 규칙과 같다) */
  const rosterFull = questions.filter((q) => q.showInRoster).length >= MAX_ROSTER_QUESTIONS;

  function remove(id: string) {
    setQuestions((qs) => qs.filter((q) => q.id !== id));
    if (selectedId === id) setSelectedId(null);
    setSaved(false);
  }

  function add() {
    const q = newQuestion();
    setQuestions((qs) => [...qs, q]);
    setSelectedId(q.id);
    setAddedId(q.id);
    setSaved(false);
  }

  function moveOption(id: string, from: number, to: number) {
    const current = [...(questions.find((item) => item.id === id)?.options ?? [])];
    if (from === to || to < 0 || to >= current.length) return;
    const [moved] = current.splice(from, 1);
    current.splice(to, 0, moved);
    setOptions(id, current);
    setFocusOption(null);
  }

  function handleDragOver(ev: DragEvent, id: string) {
    ev.preventDefault();
    if (id !== dragOverId) setDragOverId(id);
  }

  function handleDrop(id: string) {
    setQuestions((qs) => {
      if (!dragId || dragId === id) return qs;
      const from = qs.findIndex((q) => q.id === dragId);
      const to = qs.findIndex((q) => q.id === id);
      if (from < 0 || to < 0) return qs;
      const next = [...qs];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
    setSaved(false);
    setDragId(null);
    setDragOverId(null);
  }

  function handleDragEnd() {
    setDragId(null);
    setDragOverId(null);
  }

  function setOptions(id: string, options: string[]) {
    update(id, { options });
  }

  function addOption(id: string, afterIndex?: number) {
    const q = questions.find((item) => item.id === id);
    const current = q?.options ?? [];
    const insertAt = afterIndex === undefined ? current.length : afterIndex + 1;
    const next = [...current];
    next.splice(insertAt, 0, `옵션 ${current.length + 1}`);
    setOptions(id, next);
    setFocusOption({ id, index: insertAt });
  }

  function changeOption(id: string, index: number, value: string) {
    const q = questions.find((item) => item.id === id);
    const current = [...(q?.options ?? [])];
    current[index] = value;
    setOptions(id, current);
  }

  function removeOption(id: string, index: number) {
    const q = questions.find((item) => item.id === id);
    const current = q?.options ?? [];
    if (current.length <= 1) return;
    setOptions(
      id,
      current.filter((_, i) => i !== index),
    );
  }

  async function save() {
    const found = Object.fromEntries(
      questions.flatMap((q) => {
        const issue = questionIssue(q);
        return issue ? [[q.id, issue]] : [];
      }),
    );
    setIssues(found);
    const first = questions.find((q) => found[q.id]);
    if (first) {
      setSelectedId(first.id);
      requestAnimationFrame(() => {
        cardRefs.current[first.id]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        cardRefs.current[first.id]?.querySelector<HTMLInputElement>('input')?.focus();
      });
      return;
    }
    setSaving(true);
    // TODO(api): PUT /api/admin/studies/{studyId}/application-form
    await new Promise((r) => setTimeout(r, 400));
    const next = reassignIdsOnAnswerShapeChange(savedQuestions.current, questions);
    savedQuestions.current = next;
    setQuestions(next);
    onSave?.({
      applicationForm: [DISCORD_QUESTION, ...next],
      // 기본값 그대로면 저장하지 않는다 — 스터디 제목·소개를 고치면 따라간다
      applicationFormTitle: formTitle === defaultTitle ? undefined : formTitle,
      applicationFormDescription: formDescription === defaultDescription ? undefined : formDescription,
      applicationFormAskDays: askDays,
    });
    setSaving(false);
    setSaved(true);
    if (next.length > 0) onSaved?.();
  }

  return (
    <div className='flex w-full flex-col gap-3'>
      <div data-anno='form:1'>
        <FormHeaderCard
          cardRef={(el) => {
            cardRefs.current[HEADER_ID] = el;
          }}
          editable
          selected={selectedId === HEADER_ID}
          onSelect={() => setSelectedId(HEADER_ID)}
          title={formTitle}
          summary={formDescription}
          onTitleChange={(v) => {
            setFormTitle(v);
            setSaved(false);
          }}
          onSummaryChange={(v) => {
            setFormDescription(v);
            setSaved(false);
          }}
        />
      </div>

      <section data-anno='form:2' className={formCardClass()}>
        <QuestionFillView q={DISCORD_QUESTION} disabled />
      </section>
      {kindRules(study).asksDays && (
        <section data-anno='form:2-1' className={`${formCardClass()} flex items-start gap-2`}>
          <div className={`min-w-0 flex-1 ${askDays ? '' : 'opacity-50'}`}>
            <QuestionFillView q={AVAILABLE_DAYS_QUESTION} disabled />
          </div>
          <HelpPopover label='참여 가능한 요일 설명'>
            신청자 탭의 참여 가능 시간 · 반 편성안이 이 답을 써요. 끄면 신청 창에서 묻지 않아요.
          </HelpPopover>
          <Switch
            data-anno='form:2-3'
            label='묻기'
            aria-label='참여 가능한 요일 묻기'
            checked={askDays}
            onCheckedChange={(next) => {
              setAskDays(next);
              setSaved(false);
            }}
          />
        </section>
      )}
      {fixedSchedule && (
        <section data-anno='form:2-2' className={`${formCardClass()} flex items-start gap-2`}>
          <div className='min-w-0 flex-1'>
            <Checkbox label={`${fixedSchedule} 참여 가능합니다`} disabled />
          </div>
          <HelpPopover label='진행 일정 문항 설명'>
            정보 탭의 진행 일정으로 자동 추가돼요. 일정을 비우면 빠져요.
          </HelpPopover>
        </section>
      )}

      <p data-anno='form:3' className='type-body-sm text-fg-muted'>
        변경한 질문은 이후 신청부터 적용됩니다.
      </p>

      {questions.map((q, qi) => {
        const selected = selectedId === q.id;
        const dragging = dragId === q.id;
        const dragOver = !selected && dragOverId === q.id && dragId !== q.id;
        return (
          <section
            key={q.id}
            ref={(el) => {
              cardRefs.current[q.id] = el;
            }}
            data-anno='form:3-2'
            className={`${formCardClass(selected)} ${dragging ? 'opacity-40' : ''} ${dragOver ? 'border-t-2 border-t-brand' : ''}`}
            onClick={() => setSelectedId(q.id)}
            draggable={!selected}
            onDragStart={() => setDragId(q.id)}
            onDragOver={(ev) => handleDragOver(ev, q.id)}
            onDrop={() => handleDrop(q.id)}
            onDragEnd={handleDragEnd}
          >
            {selected ? (
              <div className='flex flex-col gap-3'>
                <div className='grid gap-2 sm:grid-cols-[1fr_9rem]'>
                  <Input
                    autoFocus
                    aria-label='질문 제목'
                    value={q.label}
                    onChange={(ev) => update(q.id, { label: ev.target.value })}
                    placeholder={`질문 ${questions.indexOf(q) + 1}`}
                    error={issues[q.id] === '질문 제목을 입력해 주세요.' ? issues[q.id] : undefined}
                  />
                  <Select
                    aria-label='질문 타입'
                    value={editorTypeOf(q)}
                    onChange={(ev) => {
                      const picked = ev.target.value as EditorQuestionType;
                      const type = picked === 'time' ? 'text' : picked;
                      update(q.id, {
                        type,
                        format: picked === 'time' ? 'time' : undefined,
                        options: needsOptions(type) ? seedOptions(q.options) : undefined,
                        allowOther: allowsOther(type) ? q.allowOther : undefined,
                        showInRoster: type === 'textarea' && q.showInRoster ? false : q.showInRoster,
                      });
                    }}
                  >
                    {EDITOR_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {TYPE_LABEL[t]}
                      </option>
                    ))}
                  </Select>
                </div>

                <Textarea
                  value={q.description ?? ''}
                  onChange={(ev) => update(q.id, { description: ev.target.value })}
                  label='설명'
                  help={MARKDOWN_HINT}
                  placeholder='설명 (선택)'
                  rows={3}
                />

                {needsOptions(q.type) ? (
                  <OptionEditor
                    type={q.type}
                    options={q.options ?? ['옵션 1']}
                    allowOther={Boolean(q.allowOther)}
                    focusIndex={focusOption?.id === q.id ? focusOption.index : undefined}
                    onChange={(index, value) => changeOption(q.id, index, value)}
                    onAdd={() => addOption(q.id)}
                    onAddAfter={(index) => addOption(q.id, index)}
                    onRemove={(index) => removeOption(q.id, index)}
                    onMove={(from, to) => moveOption(q.id, from, to)}
                    onToggleOther={(on) => update(q.id, { allowOther: on })}
                  />
                ) : (
                  <QuestionFillView q={q} ghost />
                )}
                {issues[q.id] === '선택지를 하나 이상 넣어 주세요.' && (
                  <p role='alert' className='type-body-sm text-error-700'>
                    {issues[q.id]}
                  </p>
                )}

                <div className='flex items-center justify-between border-t border-border pt-3'>
                  <div className='flex flex-wrap items-center gap-4'>
                    <Checkbox
                      label='필수 응답'
                      checked={q.required}
                      onChange={(ev) => update(q.id, { required: ev.target.checked })}
                    />
                    {club && (
                      <Checkbox
                        data-anno='form:3-3'
                        label='출석부 표시'
                        checked={Boolean(q.showInRoster)}
                        disabled={q.type === 'textarea' || (rosterFull && !q.showInRoster)}
                        title={
                          q.type === 'textarea'
                            ? '장문형은 출석부에 표시할 수 없습니다'
                            : rosterFull && !q.showInRoster
                              ? `출석부에는 질문 ${MAX_ROSTER_QUESTIONS}개까지 표시할 수 있습니다`
                              : undefined
                        }
                        onChange={(ev) => update(q.id, { showInRoster: ev.target.checked })}
                      />
                    )}
                  </div>
                  <Button
                    type='button'
                    variant='danger'
                    size='sm'
                    leadingIcon={<Trash2 />}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      remove(q.id);
                    }}
                  >
                    삭제
                  </Button>
                </div>
              </div>
            ) : (
              <div className='flex items-start gap-2'>
                <span className='mt-1 shrink-0 cursor-grab text-fg-muted' aria-hidden>
                  <GripVertical size={15} />
                </span>
                <div className='pointer-events-none min-w-0 flex-1'>
                  <QuestionFillView q={q} disabled />
                  {club && q.showInRoster && (
                    <p data-anno='form:3-4' className='mt-2 type-label-sm text-fg-muted'>
                      출석부에 표시
                    </p>
                  )}
                </div>
                <div data-anno='form:3-5' className='flex shrink-0 flex-col gap-1'>
                  <IconButton
                    variant='tertiary'
                    size='xs'
                    aria-label={`질문 ${qi + 1} 수정`}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setSelectedId(q.id);
                    }}
                    icon={<Pencil />}
                  />
                  <IconButton
                    variant='tertiary'
                    size='xs'
                    aria-label={`질문 ${qi + 1} 위로`}
                    disabled={Boolean(selectedId) || qi === 0}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      move(qi, qi - 1);
                    }}
                    icon={<ArrowUp />}
                  />
                  <IconButton
                    variant='tertiary'
                    size='xs'
                    aria-label={`질문 ${qi + 1} 아래로`}
                    disabled={Boolean(selectedId) || qi === questions.length - 1}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      move(qi, qi + 1);
                    }}
                    icon={<ArrowDown />}
                  />
                </div>
              </div>
            )}
          </section>
        );
      })}

      <div data-keep-editing className='flex flex-wrap items-center gap-2'>
        <Button data-anno='form:3-1' size='sm' variant='secondary' leadingIcon={<Plus size={15} />} onClick={add}>
          질문 추가
        </Button>
      </div>

      <div ref={bottomRef} data-keep-editing className='flex items-center gap-3 pt-1'>
        {saved && <span className='type-label-lg text-success-700'>저장되었습니다.</span>}
        <Button data-anno='form:4' className='ml-auto' onClick={save} loading={saving}>
          저장
        </Button>
      </div>
    </div>
  );
}
