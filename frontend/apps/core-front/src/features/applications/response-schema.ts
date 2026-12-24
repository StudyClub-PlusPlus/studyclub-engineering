import { z } from 'zod';

/** null · 없음을 모두 받아 없음(undefined)으로 맞춘다. */
function optionalFromNull<T extends z.ZodType>(schema: T) {
  return schema.nullish().transform((value) => value ?? undefined);
}

export const apiMyApplicationSchema = z.object({
  applied: z.boolean(),
  applicationId: z.union([z.number(), z.null()]),
  submittedAt: z.union([z.string(), z.null()]),
  withdrawn: z.boolean().default(false),
});

export const apiStudyApplicationFormSchema = z.object({
  studyId: z.number(),
  title: z.string(),
  description: z.union([z.string(), z.null()]),
  schedule: z.union([z.string(), z.null()]),
  // 이 값을 내려주기 전의 서버면 없다 — 그때는 진행 일정이 있으면 묻는다
  scheduleConfirmRequired: optionalFromNull(z.boolean()),
  recruitDeadline: z.union([z.string(), z.null()]),
  category: z.string(),
  summary: z.string(),
  // 캡틴이 「참여 가능한 요일」 문항을 끄면 false. 이 값을 내려주기 전의 서버면 없다 — 그때는 묻는다
  askAvailableDays: z.boolean().optional(),
  detail: z.union([z.string(), z.null()]),
  questions: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      type: z.union([
        z.literal('TEXT'),
        z.literal('TEXTAREA'),
        z.literal('RADIO'),
        z.literal('CHECKBOX'),
        z.literal('SELECT'),
        z.literal('TIME'),
      ]),
      required: z.boolean(),
      // 서버는 해당 없는 칸을 null 로 보낸다(텍스트형 질문의 options · allowOther 등) — 화면은 「없음」(undefined)으로 다룬다
      placeholder: optionalFromNull(z.string()),
      description: optionalFromNull(z.string()),
      options: optionalFromNull(z.array(z.string())),
      allowOther: optionalFromNull(z.boolean()),
      // 클럽 기수 — 이 답을 출석부에서 모든 참여 크루가 본다(질문 2개까지). 신청 창이 미리 알린다
      showInRoster: optionalFromNull(z.boolean()),
    }),
  ),
  // 질문 버전을 내려주기 전의 서버면 없다 — 그때는 보내지 않는다
  questionVersion: optionalFromNull(z.string()),
});
