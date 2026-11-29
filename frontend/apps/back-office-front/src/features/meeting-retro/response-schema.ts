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

export const apiAdminRetrosSchema = z.object({
  summary: z.object({
    rows: z.number(),
    written: z.number(),
    closedRows: z.number(),
    closedWritten: z.number(),
    good: z.number(),
    improve: z.number(),
    feeling: z.number(),
  }),
  total: z.number(),
  items: z.array(
    // 회고는 익명이다 — 참여자 이름이 없다
    z.object({
      retroId: z.number(),
      studyId: z.number(),
      studyTitle: z.string(),
      groupName: z.string(),
      meetingId: z.number(),
      meetingNo: z.number(),
      meetingStartAt: z.string(),
      closed: z.boolean(),
      retro: z.object({
        good: z.string(),
        improve: z.string(),
        feeling: z.string().nullable(),
        likes: sectionCounts.partial(),
        writtenAt: z.string(),
      }),
    }),
  ),
});

/** 회고 모아보기의 스터디 고르기 — 진행 중인 스터디 목록에서 이름만 쓴다. */
export const apiRetroStudyOptionsSchema = z.object({
  items: z.array(z.object({ studyId: z.number(), title: z.string() })),
});
