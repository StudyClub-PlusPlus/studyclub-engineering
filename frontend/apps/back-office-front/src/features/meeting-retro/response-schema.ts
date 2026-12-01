import { z } from 'zod';

const sectionCounts = z.object({ GOOD: z.number(), IMPROVE: z.number(), FEELING: z.number() });
const rosterMember = z.object({ participantId: z.number(), displayName: z.string() });

export const apiRetroStatusSchema = z.object({
  meetings: z.array(
    z.object({
      meetingId: z.number(),
      meetingEndAt: z.string().nullable(),
      retroDeadline: z.string().nullable(),
      retroOpen: z.boolean().nullable(),
      retroMine: z.boolean().nullable(),
    }),
  ),
});

export const apiRetroListSchema = z.object({
  meetingId: z.number(),
  deadline: z.string(),
  open: z.boolean(),
  targets: z.number().nullable(),
  retros: z.array(
    z.object({
      // 회고는 익명이다 — 작성자 · 작성 시각이 없다
      retroId: z.number(),
      good: z.string(),
      improve: z.string(),
      feeling: z.string().nullable(),
      likes: sectionCounts.partial(),
    }),
  ),
  // 작성 현황 — 누가 썼는지만, 어느 회고인지는 잇지 않는다
  written: z.array(rosterMember),
  missing: z.array(rosterMember),
});
