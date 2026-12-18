import { describe, expect, it } from 'vitest';

import {
  answerText,
  answerValues,
  daysText,
  notAskedLabel,
  resultColumns,
  summarizeAnswers,
  tallyDays,
} from '@/features/application-results/answers';
import type { ApplicationResult, ResultQuestion } from '@/features/application-results/types';

const question: ResultQuestion = { id: 'q', label: '질문', type: 'CHECKBOX', options: ['A', 'B'], allowOther: true };
function applications(
  values: (string | string[] | undefined)[],
  asked: ResultQuestion[] = [question],
): ApplicationResult[] {
  return values.map((value, id): ApplicationResult => ({
    id,
    recruitmentId: 1,
    discordNickname: null,
    email: null,
    availableDays: [],
    timeZone: null,
    answers: value === undefined ? {} : { q: value },
    questions: asked,
  }));
}

describe('신청 답변 집계', () => {
  it('문자열이 아닌 값은 제외하고 중복 보기는 한 번만 집계한다', () => {
    expect(answerValues(['A', null, 1, {}, '  ', '첫 줄\n둘째 줄'])).toEqual(['A', '첫 줄\n둘째 줄']);
    expect(answerValues(null)).toEqual([]);
    expect(answerValues(1)).toEqual([]);
    const duplicated = { ...question, options: ['A', 'A'] };
    expect(summarizeAnswers(duplicated, applications(['A'], [duplicated])).tallies).toEqual([
      { option: 'A', count: 1 },
    ]);
  });
  it('공백과 미응답은 제외하고 복수 선택은 선택지별로 한 사람씩 센다', () => {
    const summary = summarizeAnswers(
      question,
      applications([['A', 'A', 'B'], ['A', '기타 내용'], '', '  ', [], undefined]),
    );
    expect(summary.count).toBe(2);
    expect(summary.tallies).toEqual([
      { option: 'A', count: 2 },
      { option: 'B', count: 1 },
    ]);
    expect(summary.texts).toEqual(['기타 내용']);
  });
  it.each(['RADIO', 'SELECT'] as const)('%s 단일 선택도 기타 답과 구분한다', (type) => {
    const asked = { ...question, type };
    const summary = summarizeAnswers(asked, applications(['A', '직접 입력'], [asked]));
    expect(summary.count).toBe(2);
    expect(summary.tallies[0].count).toBe(1);
    expect(summary.texts).toEqual(['직접 입력']);
  });
  it('앞뒤 공백이 달라도 같은 보기로 센다', () => {
    const asked = { ...question, options: ['A', ' B '] };
    const summary = summarizeAnswers(asked, applications([['A '], ' B', '  A'], [asked]));
    expect(summary.tallies).toEqual([
      { option: 'A', count: 2 },
      { option: 'B', count: 1 },
    ]);
    expect(summary.texts).toEqual([]);
  });
  it('긴 답변의 줄바꿈과 동일한 답변을 낸 사람 수를 보존한다', () => {
    const answer = '첫 줄\n둘째 줄';
    const textarea = { ...question, type: 'TEXTAREA' };
    expect(summarizeAnswers(textarea, applications([answer, answer], [textarea])).texts).toEqual([answer, answer]);
    expect(answerText(answer)).toBe(answer);
    expect(answerText([])).toBe('-');
  });
});

describe('폼을 고치기 전·후의 신청', () => {
  const before: ResultQuestion = { id: 'q', label: '질문', type: 'RADIO', options: ['A', 'B'], allowOther: true };
  const after: ResultQuestion = { ...before, options: ['A', 'C'] };
  const goal: ResultQuestion = { id: 'goal', label: '목표', type: 'TEXT' };
  const removed: ResultQuestion = { id: 'old', label: '지운 질문', type: 'TEXT' };
  function application(id: number, answers: Record<string, string>, asked: ResultQuestion[]): ApplicationResult {
    return {
      id,
      recruitmentId: 1,
      discordNickname: null,
      email: null,
      availableDays: [],
      timeZone: null,
      answers,
      questions: asked,
    };
  }

  it('지운 선택지를 고른 답은 기타가 아니라 삭제된 선택지로 센다', () => {
    const summary = summarizeAnswers(after, [
      application(1, { q: 'B' }, [before]),
      application(2, { q: '직접 입력' }, [before]),
      application(3, { q: 'C' }, [after]),
    ]);
    expect(summary.tallies).toEqual([
      { option: 'A', count: 0 },
      { option: 'C', count: 1 },
    ]);
    expect(summary.removedTallies).toEqual([{ option: 'B', count: 1 }]);
    expect(summary.texts).toEqual(['직접 입력']);
  });

  it('기타로 쓴 답이 나중에 선택지가 되어도 그 신청에서는 기타 답이다', () => {
    const summary = summarizeAnswers(after, [application(1, { q: 'C' }, [before])]);
    expect(summary.tallies).toEqual([
      { option: 'A', count: 0 },
      { option: 'C', count: 0 },
    ]);
    expect(summary.texts).toEqual(['C']);
  });

  it('질문을 받은 신청만 응답 대상으로 센다', () => {
    const summary = summarizeAnswers(goal, [
      application(1, {}, [before]),
      application(2, { goal: '취업' }, [before, goal]),
    ]);
    expect(summary.askedCount).toBe(1);
    expect(summary.count).toBe(1);
  });

  it('사본에만 남은 질문은 지금 질문 뒤에 삭제된 질문으로 붙고, 받지 않은 칸은 언제 냈는지로 이름 붙인다', () => {
    const applications = [
      application(1, {}, [before]),
      application(2, { old: '옛 답' }, [before, removed]),
      application(3, { goal: '새 답' }, [after, goal]),
    ];
    const columns = resultColumns({ questions: [after, goal], applications });
    expect(columns.map(({ id, removed: isRemoved }) => [id, isRemoved])).toEqual([
      ['q', false],
      ['goal', false],
      ['old', true],
    ]);
    const [, goalColumn, removedColumn] = columns;
    expect(notAskedLabel(goalColumn!, applications[1]!, applications)).toBe('질문 추가 전');
    expect(notAskedLabel(removedColumn!, applications[0]!, applications)).toBe('질문 추가 전');
    expect(notAskedLabel(removedColumn!, applications[2]!, applications)).toBe('질문 삭제 후');
    expect(notAskedLabel(removedColumn!, applications[1]!, applications)).toBeNull();
  });
});

describe('참여 가능한 요일', () => {
  it('요일마다 고른 신청 수를 월요일부터 세고 모르는 키는 세지 않는다', () => {
    const tallies = tallyDays([
      { availableDays: ['mon', 'wed'] },
      { availableDays: ['wed', 'holiday'] },
      { availableDays: [] },
    ]);
    expect(tallies.map(({ option }) => option)).toEqual(['월', '화', '수', '목', '금', '토', '일']);
    expect(tallies.map(({ count }) => count)).toEqual([1, 0, 2, 0, 0, 0, 0]);
  });

  it('응답자별 칸은 월요일부터 잇고 없으면 -', () => {
    expect(daysText(['sun', 'mon', 'wed'])).toBe('월 · 수 · 일');
    expect(daysText([])).toBe('-');
  });
});
