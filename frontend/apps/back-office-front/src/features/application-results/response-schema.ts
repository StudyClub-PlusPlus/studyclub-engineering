import { z } from 'zod';

const questionSchema = z.object({
  id: z.string(),
  label: z.string(),
  type: z.string(),
  options: z.union([z.undefined(), z.null(), z.array(z.string())]).optional(),
  allowOther: z.union([z.undefined(), z.null(), z.boolean()]).optional(),
});

export const applicationResultsResponseSchema = z
  .object({
    respondentCount: z.number(),
    questions: z.array(questionSchema),
    applications: z.array(
      z.object({
        id: z.number(),
        recruitmentId: z.number(),
        discordNickname: z.union([z.null(), z.string()]),
        email: z.union([z.null(), z.string()]),
        availableDays: z.array(z.string()).nullish(),
        timeZone: z.string().nullish(),
        answers: z.record(z.string(), z.union([z.string(), z.array(z.string())])),
        questions: z.array(questionSchema).optional(),
      }),
    ),
  })
  // 신청별 사본을 싣기 전의 서버면 신청 폼이 잠겨 있었으므로 지금 질문이 그 신청이 받은 질문이다 (배포 순서)
  .transform((data) => ({
    ...data,
    applications: data.applications.map((application) => ({
      ...application,
      availableDays: application.availableDays ?? [],
      timeZone: application.timeZone ?? null,
      questions: application.questions ?? data.questions,
    })),
  }));
