import { z } from 'zod';

const sectionCounts = z.object({ GOOD: z.number(), IMPROVE: z.number(), FEELING: z.number() });
const rosterMember = z.object({ participantId: z.number(), displayName: z.string() });

export const apiRetroStatusSchema = z.object({
  meetings: z.array(
    z.object({
      meetingId: z.number(),
      // 백엔드보다 먼저 배포돼도 상태 응답 전체가 깨지지 않게 빠져도 받는다
      meetingEndAt: z.string().nullable().optional(),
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
      // 회고는 익명이다 — 작성자 · 작성 시각이 없다. 내 회고는 뷰어 응답의 retroId 로 안다
      retroId: z.number(),
      good: z.string(),
      improve: z.string(),
      feeling: z.string().nullable(),
      likes: sectionCounts.partial(),
    }),
  ),
  // 작성 현황 — 네비게이터 · 캡틴에게만 채운다. 누가 썼는지만, 어느 회고인지는 잇지 않는다
  written: z.array(rosterMember),
  missing: z.array(rosterMember),
});

export const apiRetroViewerSchema = z.object({
  participantId: z.number().nullable(),
  retroId: z.number().nullable(),
  liked: z.record(z.string(), z.record(z.string(), z.boolean())),
});

export const apiRetroLikeSchema = z.object({ count: z.number(), liked: z.boolean() });
