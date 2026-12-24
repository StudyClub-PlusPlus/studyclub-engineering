import { formattedInstantSchema, studyTimeFields } from '@studyclub/utils';
import { z } from 'zod';

export const apiStudySchema = z.object({
  studyId: z.number(),
  programId: z.number().optional(),
  title: z.string(),
  oneLineSummary: z.string(),
  category: z.string(),
  studyKind: z.union([z.literal('STUDY'), z.literal('CLUB')]),
  thumbnailUrl: z.union([z.string(), z.null()]),
  schedule: z.union([z.string(), z.null()]),
  ...studyTimeFields,
  canApply: z.boolean(),
  status: z.enum(['DRAFT', 'OPEN', 'ONGOING', 'ENDED', 'CLOSED']),
  phase: z.union([z.literal('RECRUITING'), z.literal('UPCOMING'), z.literal('ONGOING'), z.literal('CLOSED')]),
  recruitStatus: z.union([z.literal('RECRUITING'), z.literal('RECRUIT_CLOSED'), z.null()]),
  capacity: z.union([z.number(), z.null()]),
  currentApplicants: z.number(),
  recruitDeadlineAt: z.union([z.string(), z.null()]),
  startAt: z.union([z.string(), z.null()]),
  endAt: z.union([z.string(), z.null()]),
  closingSoon: z.boolean(),
  kickoffAtFormatted: formattedInstantSchema.nullish(),
});

export const apiStudyDetailSchema = z.object({
  id: z.number(),
  programId: z.number(),
  title: z.string(),
  oneLineSummary: z.string(),
  description: z.union([z.string(), z.null()]),
  category: z.string(),
  studyKind: z.union([z.literal('STUDY'), z.literal('CLUB')]),
  thumbnailUrl: z.union([z.string(), z.null()]),
  status: z.union([
    z.literal('DRAFT'),
    z.literal('OPEN'),
    z.literal('ONGOING'),
    z.literal('ENDED'),
    z.literal('CLOSED'),
  ]),
  recruitStatus: z.union([z.literal('RECRUITING'), z.literal('RECRUIT_CLOSED'), z.null()]),
  /** 목록과 같은 단계. 작성 중이면 null. 이 값을 모르는 옛 서버를 위해 비어 있어도 받는다 */
  phase: z
    .union([z.literal('RECRUITING'), z.literal('UPCOMING'), z.literal('ONGOING'), z.literal('CLOSED')])
    .nullish(),
  curriculum: z.union([z.string(), z.null()]),
  capacity: z.union([z.number(), z.null()]),
  /** 정원에 세는 현재 인원. 옛 서버를 위해 비어 있어도 받는다 */
  currentApplicants: z.number().optional(),
  recruitDeadlineAt: z.union([z.string(), z.null()]),
  schedule: z.union([z.string(), z.null()]),
  ...studyTimeFields,
  canApply: z.boolean(),
  startAt: z.union([z.string(), z.null()]),
  cohortMonth: z.string().nullish(),
  endAt: z.union([z.string(), z.null()]),
  discordChannelUrl: z.union([z.string(), z.null()]),
  driveUrl: z.union([z.string(), z.null()]),
  programTitle: z.string(),
  discordLinked: z.boolean(),
  /** 킥오프 일시 — STUDY 이고 킥오프 회차가 있을 때만. CLUB 이면 null */
  kickoffAt: z.union([z.string(), z.null()]),
  kickoffAtFormatted: formattedInstantSchema.nullable(),
  /** 담당 캡틴의 닉네임만. 담당이 없으면 null. 옛 서버를 위해 비어 있어도 받는다 */
  captainNickname: z.string().nullish(),
  /** 공고를 본 사람 수. 옛 서버를 위해 비어 있어도 받는다 */
  viewCount: z.number().optional(),
});

export const apiStudyViewSchema = z.object({ viewCount: z.number() });

export const apiStudyPageSchema = z.object({
  items: z.array(apiStudySchema),
  total: z.number(),
  offset: z.number(),
  limit: z.number(),
});
