import { WEEKDAY_KEYS, WEEKDAY_LABELS_KO } from '@studyclub/utils';

import type {
  ApplicationResult,
  ApplicationResultsResponse,
  ResultColumn,
  ResultQuestion,
} from '@/features/application-results/types';

const CHOICE_TYPES = ['RADIO', 'CHECKBOX', 'SELECT'];

export function answerValues(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value])
    .filter((answer): answer is string => typeof answer === 'string')
    .map((answer) => answer.trim())
    .filter((answer) => answer !== '');
}

export function answerText(value: string | string[] | undefined): string {
  return answerValues(value).join(', ') || '-';
}

function optionsOf(question: Pick<ResultQuestion, 'options'>): string[] {
  return [...new Set((question.options ?? []).map((option) => option.trim()))];
}

export function askedQuestion(application: ApplicationResult, questionId: string): ResultQuestion | undefined {
  return application.questions.find((question) => question.id === questionId);
}

/** 지금 질문 뒤에 신청 사본에만 남은 질문을 붙인다. 삭제된 질문은 그 질문을 받은 가장 최근 신청의 사본으로 그린다. */
export function resultColumns(data: Pick<ApplicationResultsResponse, 'questions' | 'applications'>): ResultColumn[] {
  const current = new Set(data.questions.map((question) => question.id));
  const removed = new Map<string, ResultQuestion>();
  for (const application of [...data.applications].sort((a, b) => b.id - a.id)) {
    for (const question of application.questions) {
      if (!current.has(question.id) && !removed.has(question.id)) removed.set(question.id, question);
    }
  }
  return [
    ...data.questions.map((question) => ({ ...question, removed: false })),
    ...[...removed.values()].map((question) => ({ ...question, removed: true })),
  ];
}

/** 응답자별 표에서 그 신청이 이 질문을 받지 않았을 때의 칸 글. 받았으면 null. */
export function notAskedLabel(column: ResultColumn, application: ApplicationResult, applications: ApplicationResult[]) {
  if (askedQuestion(application, column.id)) return null;
  if (!column.removed) return '질문 추가 전';
  const lastAskedId = Math.max(
    ...applications.filter((other) => askedQuestion(other, column.id)).map((other) => other.id),
  );
  return application.id > lastAskedId ? '질문 삭제 후' : '질문 추가 전';
}

/**
 * 질문별 카드의 숫자. 답 하나는 그 신청이 받은 선택지에 있었으면 카드 선택지 막대나 삭제된 선택지 막대로, 없었으면 기타 답으로 센다 —
 * 지금 선택지로 옛 답을 다시 해석하지 않는다.
 */
export function summarizeAnswers(question: ResultQuestion, applications: ApplicationResult[]) {
  const asked = applications.flatMap((application) => {
    const applied = askedQuestion(application, question.id);
    return applied ? [{ values: answerValues(application.answers[question.id]), options: optionsOf(applied) }] : [];
  });
  const answers = asked.filter(({ values }) => values.length > 0);
  const choice = CHOICE_TYPES.includes(question.type);
  const options = optionsOf(question);
  const count = (option: string) =>
    answers.filter(({ values, options: applied }) => values.includes(option) && applied.includes(option)).length;
  const tallies = options.map((option) => ({ option, count: count(option) }));
  const removedOptions = [
    ...new Set(
      answers.flatMap(({ values, options: applied }) =>
        values.filter((value) => applied.includes(value) && !options.includes(value)),
      ),
    ),
  ];
  const removedTallies = choice ? removedOptions.map((option) => ({ option, count: count(option) })) : [];
  return {
    count: answers.length,
    askedCount: asked.length,
    choice,
    tallies,
    removedTallies,
    maximum: Math.max(1, ...tallies.map(({ count }) => count), ...removedTallies.map(({ count }) => count)),
    texts: choice
      ? answers.flatMap(({ values, options: applied }) => values.filter((value) => !applied.includes(value)))
      : answers.flatMap(({ values }) => values),
  };
}

/** 요일마다 고른 신청 수 — 크루가 고른 요일 그대로 센다(시간대로 옮기지 않는다). 모르는 키는 세지 않는다. */
export function tallyDays(applications: Pick<ApplicationResult, 'availableDays'>[]) {
  return WEEKDAY_KEYS.map((day) => ({
    option: WEEKDAY_LABELS_KO[day],
    count: applications.filter((application) => application.availableDays.includes(day)).length,
  }));
}

/** 응답자별 표의 요일 칸 — 월요일부터 차례로. 없으면 `-`. */
export function daysText(days: string[]): string {
  return (
    WEEKDAY_KEYS.filter((day) => days.includes(day))
      .map((day) => WEEKDAY_LABELS_KO[day])
      .join(' · ') || '-'
  );
}
