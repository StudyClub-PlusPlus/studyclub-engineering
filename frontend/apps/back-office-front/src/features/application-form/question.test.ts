import type { ApplicationQuestionType } from '@studyclub/types';
import { describe, expect, it } from 'vitest';

import { reassignIdsOnAnswerShapeChange } from '@/features/application-form/question';

describe('reassignIdsOnAnswerShapeChange', () => {
  const saved: { id: string; type: ApplicationQuestionType }[] = [
    { id: 'reason', type: 'text' },
    { id: 'level', type: 'radio' },
  ];

  it('글과 선택형 사이로 바꾼 저장된 질문만 새 id 를 받는다', () => {
    const next = reassignIdsOnAnswerShapeChange(
      saved,
      [
        { id: 'reason', type: 'radio' },
        { id: 'level', type: 'text' },
      ],
      () => 'new-id',
    );
    expect(next.map((question) => question.id)).toEqual(['new-id', 'new-id']);
  });

  it('같은 답 모양 안에서 바꾸거나 새로 넣은 질문은 id 를 유지한다', () => {
    const next = reassignIdsOnAnswerShapeChange(
      saved,
      [
        { id: 'reason', type: 'textarea' },
        { id: 'level', type: 'checkbox' },
        { id: 'goal', type: 'select' },
      ],
      () => 'new-id',
    );
    expect(next.map((question) => question.id)).toEqual(['reason', 'level', 'goal']);
  });
});
