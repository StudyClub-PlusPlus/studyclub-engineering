import type { ApplicationQuestionType } from '@studyclub/types';
import { z } from 'zod';

import { allowsOther, needsOptions } from '@/features/application-form/question';
import type { ApiQuestion, ApplicationFormResponse } from '@/features/application-form/types';

const singleLine = (value: string) => value.replace(/[\r\n\t]/g, ' ').trim();
const shortText = z.string().transform(singleLine).pipe(z.string().max(200, '200자 이내로 입력해 주세요.'));

/** 「출석부 표시」를 고를 수 있는 질문 수 — 서버와 같다 (specs/club-cohort) */
export const MAX_ROSTER_QUESTIONS = 2;

export const applicationFormSchema = z.object({
  title: shortText,
  description: z.string().max(5000, '5,000자 이내로 입력해 주세요.'),
  /** 「참여 가능한 요일」 문항을 묻는지. 없으면 묻는다 */
  askAvailableDays: z.boolean().optional(),
  questions: z
    .array(
      z
        .object({
          id: z
            .string()
            .min(1)
            .refine((id) => id !== 'discord'),
          label: shortText.pipe(z.string().min(1, '질문 제목을 입력해 주세요.')),
          type: z.enum(['text', 'textarea', 'radio', 'checkbox', 'select', 'time']),
          required: z.boolean(),
          description: z.string().max(5000).optional(),
          placeholder: shortText.optional(),
          options: z.array(shortText).optional(),
          allowOther: z.boolean().optional(),
          showInRoster: z.boolean().optional(),
        })
        .superRefine((question, ctx) => {
          if (
            needsOptions(question.type) &&
            (!question.options?.length || question.options.some((option) => !option))
          ) {
            ctx.addIssue({ code: 'custom', path: ['options'], message: '선택지를 하나 이상 넣어 주세요.' });
          }
        }),
    )
    .superRefine((questions, ctx) => {
      const ids = new Set<string>();
      questions.forEach((question, index) => {
        if (ids.has(question.id))
          ctx.addIssue({ code: 'custom', path: [index, 'id'], message: '질문 ID가 중복되었습니다.' });
        ids.add(question.id);
      });
      // 서버와 같은 규칙 — 「출석부 표시」는 질문 2개까지 (StudyApplicationFormService)
      if (questions.filter((question) => question.showInRoster).length > MAX_ROSTER_QUESTIONS)
        ctx.addIssue({
          code: 'custom',
          message: `출석부에는 질문 ${MAX_ROSTER_QUESTIONS}개까지 표시할 수 있습니다.`,
        });
    }),
});

export type ApplicationFormValues = z.infer<typeof applicationFormSchema>;

export function toFormValues(
  response: ApplicationFormResponse,
  fallback: { title: string; description: string },
): ApplicationFormValues {
  return {
    title: response.title || fallback.title,
    description: response.description ?? fallback.description,
    askAvailableDays: response.askAvailableDays ?? true,
    questions: response.questions.map((question) => ({
      ...question,
      type: question.type.toLowerCase() as ApplicationQuestionType,
      description: question.description ?? undefined,
      placeholder: question.placeholder ?? undefined,
      options: question.options ?? undefined,
      allowOther: question.allowOther ?? undefined,
      // 장문형 선택을 막기 전에 저장된 값 — 다음 저장에서 빠진다
      showInRoster: question.type === 'TEXTAREA' ? undefined : (question.showInRoster ?? undefined),
    })),
  };
}

/** 기본 문구를 그대로 둔 제목 · 설명은 비워 보낸다. 저장해 두면 스터디 제목 · 소개를 고쳐도 폼이 옛 글에 남는다. */
export function dropDefaultTexts(
  values: ApplicationFormValues,
  fallback: { title: string; description: string },
): ApplicationFormValues {
  const same = (a: string, b: string) => a.replace(/\r\n/g, '\n').trim() === b.replace(/\r\n/g, '\n').trim();
  return {
    ...values,
    title: same(values.title, fallback.title) ? '' : values.title,
    description: same(values.description, fallback.description) ? '' : values.description,
  };
}

export function toPayload(values: ApplicationFormValues) {
  const parsed = applicationFormSchema.parse(values);
  return {
    ...parsed,
    questions: parsed.questions.map((question): ApiQuestion => ({
      id: question.id,
      label: question.label,
      type: question.type.toUpperCase() as ApiQuestion['type'],
      required: question.required,
      description: question.description,
      placeholder: needsOptions(question.type) ? undefined : question.placeholder,
      options: needsOptions(question.type) ? question.options : undefined,
      allowOther: allowsOther(question.type) ? question.allowOther : undefined,
      showInRoster: question.showInRoster && question.type !== 'textarea' ? true : undefined,
    })),
  };
}
