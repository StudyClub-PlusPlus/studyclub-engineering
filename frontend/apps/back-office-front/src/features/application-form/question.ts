import type { ApplicationQuestionType } from '@studyclub/types';

export const QUESTION_TYPES: ApplicationQuestionType[] = ['text', 'textarea', 'radio', 'checkbox', 'select', 'time'];

export const TYPE_LABEL: Record<ApplicationQuestionType, string> = {
  text: '단답형',
  textarea: '장문형',
  radio: '객관식',
  checkbox: '체크박스',
  select: '드롭다운',
  time: '시각',
};

export function needsOptions(type: ApplicationQuestionType) {
  return type === 'radio' || type === 'checkbox' || type === 'select';
}

export function allowsOther(type: ApplicationQuestionType) {
  return type === 'radio' || type === 'checkbox';
}

/** 글 답과 선택 답이 결과 화면의 한 집계에 섞이지 않게, 답 모양이 바뀐 저장된 질문은 새 질문으로 보낸다. */
export function reassignIdsOnAnswerShapeChange<Q extends { id: string; type: ApplicationQuestionType }>(
  saved: readonly Q[],
  next: Q[],
  newId: () => string = () => crypto.randomUUID(),
): Q[] {
  const savedChoice = new Map(saved.map((question) => [question.id, needsOptions(question.type)]));
  return next.map((question) => {
    const wasChoice = savedChoice.get(question.id);
    return wasChoice === undefined || wasChoice === needsOptions(question.type)
      ? question
      : { ...question, id: newId() };
  });
}
