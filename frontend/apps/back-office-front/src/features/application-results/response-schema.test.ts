import { describe, expect, it } from 'vitest';

import { applicationResultsResponseSchema } from '@/features/application-results/response-schema';

describe('신청 결과 응답', () => {
  const question = { id: 'reason', label: '지원 사유', type: 'TEXT' };
  const application = { id: 1, recruitmentId: 7, discordNickname: null, email: null, answers: {} };

  it('신청별 질문 사본이 없는 옛 응답은 지금 질문을 그 신청이 받은 질문으로 둔다', () => {
    const parsed = applicationResultsResponseSchema.parse({
      respondentCount: 1,
      questions: [question],
      applications: [application],
    });
    expect(parsed.applications[0]!.questions).toEqual([question]);
  });

  it('신청별 질문 사본이 있으면 그대로 쓴다', () => {
    const applied = { id: 'old', label: '옛 질문', type: 'TEXT' };
    const parsed = applicationResultsResponseSchema.parse({
      respondentCount: 1,
      questions: [question],
      applications: [{ ...application, questions: [applied] }],
    });
    expect(parsed.applications[0]!.questions).toEqual([applied]);
  });
});
