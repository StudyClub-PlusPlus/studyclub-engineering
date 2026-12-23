import { z } from 'zod';

export const applicationFormResponseSchema = z.object({
  studyId: z.number(),
  title: z.string(),
  description: z.union([z.null(), z.string()]),
  // 이 값을 내려주기 전의 서버면 없다 — 그때는 늘 묻는다
  askAvailableDays: z.boolean().optional(),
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
      description: z.union([z.undefined(), z.null(), z.string()]).optional(),
      placeholder: z.union([z.undefined(), z.null(), z.string()]).optional(),
      options: z.union([z.undefined(), z.null(), z.array(z.string())]).optional(),
      allowOther: z.union([z.undefined(), z.null(), z.boolean()]).optional(),
      showInRoster: z.union([z.undefined(), z.null(), z.boolean()]).optional(),
    }),
  ),
});
