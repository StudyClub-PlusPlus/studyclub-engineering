'use client';

import { useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';

import { tx } from '@console/lib/l10n';
import {
  allowsOther,
  formCardClass,
  FormHeaderCard,
  MARKDOWN_HINT,
  needsOptions,
  OptionEditor,
  QUESTION_TYPES,
  QuestionFillView,
  seedOptions,
  TYPE_LABEL,
} from '@core/components/ApplicationFormUi';
import { DiscordNicknameField, DISCORD_NICKNAME_LABEL } from '@core/components/DiscordNicknameField';
import { getUser } from '@core/lib/auth';
import { DISCORD_NICKNAME_EXAMPLE, getDiscordNickname, getDisplayName } from '@core/lib/me';
import { PREVIEW_USER } from '@core/lib/preview';
import type { ApplicationQuestion, ApplicationQuestionType, Study } from '@studyclub/types';
import { Button, Checkbox, Input, Select, Textarea, IconButton } from '@studyclub/ui';
import { GripVertical, Pencil, Plus, Trash2 } from 'lucide-react';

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
};

function newQuestion(): ApplicationQuestion {
  return { id: `q${Date.now()}`, label: '', type: 'text', required: true };
}

const CHOICE_TYPES: ApplicationQuestionType[] = ['radio', 'checkbox', 'select'];

/** 글 답과 선택 답이 결과 탭의 한 집계에 섞이지 않게, 답 모양이 바뀐 저장된 질문은 새 질문으로 저장한다. */
function reassignIdsOnAnswerShapeChange(saved: ApplicationQuestion[], next: ApplicationQuestion[]) {
  const savedChoice = new Map(saved.map((q) => [q.id, CHOICE_TYPES.includes(q.type)]));
  return next.map((q, i) => {
    const wasChoice = savedChoice.get(q.id);
    return wasChoice === undefined || wasChoice === CHOICE_TYPES.includes(q.type) ? q : { ...q, id: `q${Date.now()}-${i}` };
  });
}

/** 「출석부 표시」를 고를 수 있는 질문 수 — 서버와 같다 (specs/club-cohort) */
const MAX_ROSTER_QUESTIONS = 2;

/** 프로토의 클럽 mock 폼에는 출석부 표시 값이 없다 — 클럽 설정의 「명단 질문」과 제목이 같은 질문을 골라 둔 채로 연다 */
function extrasOf(study: Study, rosterLabel?: string): ApplicationQuestion[] {
  return (study.applicationForm ?? [])
    .filter((q) => q.id !== DISCORD_QUESTION.id)
    .map((q) => (rosterLabel && q.showInRoster === undefined ? { ...q, showInRoster: q.label.startsWith(rosterLabel) } : q));
}

function readApplicantAccount() {
  const user = getUser() ?? PREVIEW_USER;
  return {
    name: getDisplayName() ?? user.nickname ?? user.email,
    email: user.email,
    discordNickname: getDiscordNickname(),
  };
}

export function ApplicationFormTab({
  study,
  club,
  onSave,
  onRegistered,
}: {
  study: Study;
  /** 클럽 기수면 질문마다 「출석부 표시」 체크박스. 값은 클럽 설정의 명단 질문 제목 */
  club?: { rosterLabel?: string };
  onSave?: (patch: Partial<Study>) => void;
  /** 질문이 없던 폼에 처음으로 질문이 저장됐다. */
  onRegistered?: () => void;
}) {
  const [questions, setQuestions] = useState<ApplicationQuestion[]>(() => extrasOf(study, club?.rosterLabel));
  const [formTitle, setFormTitle] = useState(() => study.applicationFormTitle ?? tx(study.title));
  const [formDescription, setFormDescription] = useState(
    () => study.applicationFormDescription ?? tx(study.summary) ?? '',
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [focusOption, setFocusOption] = useState<{ id: string; index: number } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [account, setAccount] = useState(() => ({
    name: PREVIEW_USER.nickname ?? '홍길동',
    email: PREVIEW_USER.email,
    discordNickname: undefined as string | undefined,
  }));
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});
  const savedQuestions = useRef(extrasOf(study, club?.rosterLabel));

  useEffect(() => {
    const live = readApplicantAccount();
    setAccount({
      name: PREVIEW_USER.nickname ?? live.name,
      email: PREVIEW_USER.email,
      discordNickname: live.discordNickname,
    });
  }, []);

  // 편집 중인 카드 밖 배경을 누르면 편집 상태를 빠져나온다.
  useEffect(() => {
    if (!selectedId) return;
    function onPointerDown(ev: MouseEvent) {
      const el = selectedId ? cardRefs.current[selectedId] : null;
      if (el && !el.contains(ev.target as Node)) setSelectedId(null);
    }
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [selectedId]);

  function update(id: string, patch: Partial<ApplicationQuestion>) {
    setQuestions((qs) => qs.map((q) => (q.id === id ? { ...q, ...patch } : q)));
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
    setSaved(false);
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
    setSaving(true);
    // TODO(api): PUT /api/admin/studies/{studyId}/application-form
    await new Promise((r) => setTimeout(r, 400));
    const next = reassignIdsOnAnswerShapeChange(savedQuestions.current, questions);
    const first = savedQuestions.current.length === 0;
    savedQuestions.current = next;
    setQuestions(next);
    onSave?.({ applicationForm: [DISCORD_QUESTION, ...next], applicationFormTitle: formTitle, applicationFormDescription: formDescription });
    setSaving(false);
    setSaved(true);
    if (first && next.length > 0) onRegistered?.();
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
          account={account}
        />
      </div>

      <section data-anno='form:2' className={formCardClass()}>
        <DiscordNicknameField value={account.discordNickname} disabled />
      </section>

      <div data-anno='form:3' className='flex items-center justify-between gap-3'>
        <p className='type-body-sm text-fg-muted'>변경한 질문은 이후 신청부터 적용됩니다.</p>
        <Button data-anno='form:3-1' size='sm' variant='secondary' leadingIcon={<Plus size={15} />} onClick={add}>
          질문 추가
        </Button>
      </div>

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
                    value={q.label}
                    onChange={(ev) => update(q.id, { label: ev.target.value })}
                    placeholder={`질문 ${questions.indexOf(q) + 1}`}
                  />
                  <Select
                    value={q.type}
                    onChange={(ev) => {
                      const type = ev.target.value as ApplicationQuestionType;
                      update(q.id, {
                        type,
                        options: needsOptions(type) ? seedOptions(q.options) : undefined,
                        allowOther: allowsOther(type) ? q.allowOther : undefined,
                      });
                    }}
                  >
                    {QUESTION_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {TYPE_LABEL[t]}
                      </option>
                    ))}
                  </Select>
                </div>

                <Textarea
                  value={q.description ?? ''}
                  onChange={(ev) => update(q.id, { description: ev.target.value })}
                  placeholder='설명 (선택)'
                  helper={MARKDOWN_HINT}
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
                    onToggleOther={(on) => update(q.id, { allowOther: on })}
                  />
                ) : (
                  <QuestionFillView q={q} ghost />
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
                        disabled={rosterFull && !q.showInRoster}
                        title={
                          rosterFull && !q.showInRoster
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
              </div>
            )}
          </section>
        );
      })}

      <div className='flex items-center gap-3 pt-1'>
        {saved && <span className='type-label-lg text-success-700'>저장되었습니다.</span>}
        <Button data-anno='form:4' className='ml-auto' onClick={save} loading={saving}>
          저장
        </Button>
      </div>
    </div>
  );
}
